package pages

import (
	"fmt"
	"strconv"
	"strings"

	"github.com/spf13/cobra"

	"github.com/Brykl/agentic_browser/cli/internal/client"
	"github.com/Brykl/agentic_browser/cli/internal/config"
	"github.com/Brykl/agentic_browser/cli/internal/output"
)

func parsePointFlag(name, raw string) (float64, float64, error) {
	parts := strings.Split(strings.TrimSpace(raw), ",")
	if len(parts) != 2 {
		return 0, 0, fmt.Errorf("invalid %s %q: expected x,y", name, raw)
	}
	x, err := strconv.ParseFloat(strings.TrimSpace(parts[0]), 64)
	if err != nil {
		return 0, 0, fmt.Errorf("invalid %s %q: %w", name, raw, err)
	}
	y, err := strconv.ParseFloat(strings.TrimSpace(parts[1]), 64)
	if err != nil {
		return 0, 0, fmt.Errorf("invalid %s %q: %w", name, raw, err)
	}
	if x < 0 || y < 0 {
		return 0, 0, fmt.Errorf("invalid %s %q: coordinates must be >= 0", name, raw)
	}
	return x, y, nil
}

func newClickCmd(opts *config.Options) *cobra.Command {
	var (
		browserID string
		ref       string
		atRaw     string
		offsetRaw string
		button    string
		double    bool
		snap      snapshotFlags
	)

	cmd := &cobra.Command{
		Use:   "click [page-id]",
		Short: "Click an element by snapshot ref or at viewport CSS px coordinates",
		Args:  cobra.MaximumNArgs(1),
		RunE: func(cmd *cobra.Command, args []string) error {
			ref = strings.TrimSpace(ref)
			atRaw = strings.TrimSpace(atRaw)
			offsetRaw = strings.TrimSpace(offsetRaw)
			button = strings.TrimSpace(button)

			if (ref == "" && atRaw == "") || (ref != "" && atRaw != "") {
				return fmt.Errorf("provide either --ref or --at x,y")
			}
			if offsetRaw != "" && atRaw == "" {
				return fmt.Errorf("--offset requires --at x,y")
			}
			if button != "" && button != "left" && button != "right" && button != "middle" {
				return fmt.Errorf("invalid --button %q: must be left, right, or middle", button)
			}

			clickCount := 0
			if double {
				clickCount = 2
			}

			var reqX, reqY *float64
			if atRaw != "" {
				x, y, err := parsePointFlag("--at", atRaw)
				if err != nil {
					return err
				}
				if offsetRaw != "" {
					ox, oy, err := parsePointFlag("--offset", offsetRaw)
					if err != nil {
						return err
					}
					x += ox
					y += oy
				}
				reqX = &x
				reqY = &y
			}

			snapshotMode, err := snap.mode()
			if err != nil {
				return err
			}

			resolvedBrowserID, resolvedPageID, err := opts.ResolveTarget(cmd.Context(), browserID, args)
			if err != nil {
				return err
			}

			res, err := opts.NewClient().ClickPage(cmd.Context(), resolvedPageID, client.ClickPageRequest{
				BrowserID:  resolvedBrowserID,
				Ref:        ref,
				X:          reqX,
				Y:          reqY,
				Button:     button,
				ClickCount: clickCount,
				Snapshot:   snapshotMode,
			})
			if err != nil {
				return err
			}

			out := cmd.OutOrStdout()
			if opts.JSON {
				return output.PrintJSON(out, res)
			}

			if res.Ref != "" {
				if _, err := fmt.Fprintf(out, "Clicked ref [%s] at (%.1f, %.1f)\n", res.Ref, res.X, res.Y); err != nil {
					return err
				}
			} else {
				if _, err := fmt.Fprintf(out, "Clicked at (%.1f, %.1f)\n", res.X, res.Y); err != nil {
					return err
				}
			}
			return printActionMeta(out, res.PageActionMeta)
		},
	}

	cmd.Flags().StringVar(&browserID, "browser-id", "", "Browser session ID (defaults to active browser)")
	cmd.Flags().StringVar(&ref, "ref", "", "Element ref ID from snapshot (e.g. e5)")
	cmd.Flags().StringVar(&atRaw, "at", "", "Click at viewport CSS px coordinates x,y (or image coordinates when paired with --offset)")
	cmd.Flags().StringVar(&offsetRaw, "offset", "", "Optional clip origin x,y added to --at (e.g. from screenshot/captcha Clip)")
	cmd.Flags().StringVar(&button, "button", "", "Mouse button: left, right, or middle")
	cmd.Flags().BoolVar(&double, "double", false, "Double-click the element")
	snap.bind(cmd)

	return cmd
}
