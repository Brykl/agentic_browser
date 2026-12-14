package pages

import (
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/spf13/cobra"

	"github.com/Brykl/agentic_browser/cli/internal/client"
	"github.com/Brykl/agentic_browser/cli/internal/config"
	"github.com/Brykl/agentic_browser/cli/internal/output"
)

const (
	defaultHandoffTimeout = 5 * time.Minute
	minHandoffTimeout     = 1 * time.Second
	maxHandoffTimeout     = 30 * time.Minute
)

func parseHandoffTimeout(raw string) (time.Duration, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return defaultHandoffTimeout, nil
	}
	if ms, err := strconv.Atoi(trimmed); err == nil {
		d := time.Duration(ms) * time.Millisecond
		if d < minHandoffTimeout || d > maxHandoffTimeout {
			return 0, fmt.Errorf("--timeout must be between 1s and 30m")
		}
		return d, nil
	}
	d, err := time.ParseDuration(trimmed)
	if err != nil {
		return 0, fmt.Errorf("invalid --timeout %q (use duration like 5m, 30s, or milliseconds like 60000)", raw)
	}
	if d < minHandoffTimeout || d > maxHandoffTimeout {
		return 0, fmt.Errorf("--timeout must be between 1s and 30m")
	}
	return d, nil
}

func newHandoffCmd(opts *config.Options) *cobra.Command {
	var (
		browserID  string
		reason     string
		message    string
		ref        string
		captcha    bool
		timeoutRaw string
		snap       snapshotFlags
	)

	cmd := &cobra.Command{
		Use:   "handoff [page-id]",
		Short: "Pause and hand off control to a human in the live UI (e.g. to solve a captcha)",
		Args:  cobra.MaximumNArgs(1),
		RunE: func(cmd *cobra.Command, args []string) error {
			reason = strings.TrimSpace(reason)
			message = strings.TrimSpace(message)
			ref = strings.TrimSpace(ref)

			if ref != "" && captcha {
				return fmt.Errorf("flags --ref and --captcha are mutually exclusive")
			}
			handoffTimeout, err := parseHandoffTimeout(timeoutRaw)
			if err != nil {
				return err
			}
			snapshotMode, err := snap.mode()
			if err != nil {
				return err
			}

			resolvedBrowserID, resolvedPageID, err := opts.ResolveTarget(cmd.Context(), browserID, args)
			if err != nil {
				return err
			}

			httpTimeout := opts.Timeout
			if needed := handoffTimeout + 10*time.Second; needed > httpTimeout {
				httpTimeout = needed
			}
			apiClient := client.New(opts.BaseURL, client.WithTimeout(httpTimeout))

			res, err := apiClient.HandoffPage(cmd.Context(), resolvedPageID, client.HandoffPageRequest{
				BrowserID: resolvedBrowserID,
				Reason:    reason,
				Message:   message,
				Ref:       ref,
				Captcha:   captcha,
				Timeout:   int(handoffTimeout / time.Millisecond),
				Snapshot:  snapshotMode,
			})
			if err != nil {
				return err
			}

			out := cmd.OutOrStdout()
			if opts.JSON {
				return output.PrintJSON(out, res)
			}

			if _, err := fmt.Fprintf(out, "Handoff %s after %dms on page %s\n", res.Outcome, res.ElapsedMs, res.PageID); err != nil {
				return err
			}
			if res.Note != "" {
				if _, err := fmt.Fprintf(out, "Note: %s\n", res.Note); err != nil {
					return err
				}
			}
			if res.ScreenshotPath != "" {
				if _, err := fmt.Fprintf(out, "Screenshot: %s\n", res.ScreenshotPath); err != nil {
					return err
				}
			}
			return printActionMeta(out, res.PageActionMeta)
		},
	}

	cmd.Flags().StringVar(&browserID, "browser-id", "", "Browser session ID (defaults to active browser)")
	cmd.Flags().StringVar(&reason, "reason", "captcha", "Short reason displayed in the live UI banner")
	cmd.Flags().StringVar(&message, "message", "", "Optional instructions displayed to the human")
	cmd.Flags().StringVar(&ref, "ref", "", "Optional snapshot element ref to highlight and screenshot")
	cmd.Flags().BoolVar(&captcha, "captcha", false, "Automatically locate, highlight, and screenshot a visible captcha")
	cmd.Flags().StringVar(&timeoutRaw, "timeout", "5m", "Maximum wait duration (1s to 30m, e.g. 5m, 90s)")
	snap.bind(cmd)

	cmd.AddCommand(newHandoffResolveCmd(opts))

	return cmd
}

func newHandoffResolveCmd(opts *config.Options) *cobra.Command {
	var (
		browserID string
		cancel    bool
		note      string
	)

	cmd := &cobra.Command{
		Use:   "resolve [page-id]",
		Short: "Resolve or cancel a pending human handoff on a page",
		Args:  cobra.MaximumNArgs(1),
		RunE: func(cmd *cobra.Command, args []string) error {
			resolvedBrowserID, resolvedPageID, err := opts.ResolveTarget(cmd.Context(), browserID, args)
			if err != nil {
				return err
			}

			outcome := "resolved"
			if cancel {
				outcome = "cancelled"
			}

			res, err := opts.NewClient().ResolvePageHandoff(cmd.Context(), resolvedPageID, client.ResolveHandoffRequest{
				BrowserID: resolvedBrowserID,
				Outcome:   outcome,
				Note:      strings.TrimSpace(note),
			})
			if err != nil {
				return err
			}

			out := cmd.OutOrStdout()
			if opts.JSON {
				return output.PrintJSON(out, res)
			}

			_, err = fmt.Fprintf(out, "Handoff %s on page %s\n", res.Outcome, res.PageID)
			return err
		},
	}

	cmd.Flags().StringVar(&browserID, "browser-id", "", "Browser session ID (defaults to active browser)")
	cmd.Flags().BoolVar(&cancel, "cancel", false, "Mark the handoff as cancelled instead of resolved")
	cmd.Flags().StringVar(&note, "note", "", "Optional note returned to the waiting agent")

	return cmd
}
