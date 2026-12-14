package pages

import (
	"fmt"
	"strings"

	"github.com/spf13/cobra"

	"github.com/Brykl/agentic_browser/cli/internal/client"
	"github.com/Brykl/agentic_browser/cli/internal/config"
	"github.com/Brykl/agentic_browser/cli/internal/output"
)

func newPressCmd(opts *config.Options) *cobra.Command {
	var (
		browserID string
		key       string
		snap      snapshotFlags
	)

	cmd := &cobra.Command{
		Use:   "press [page-id]",
		Short: "Press a keyboard key or shortcut combination on a page",
		Args:  cobra.MaximumNArgs(1),
		RunE: func(cmd *cobra.Command, args []string) error {
			key = strings.TrimSpace(key)
			if key == "" {
				return fmt.Errorf("--key is required")
			}

			snapshotMode, err := snap.mode()
			if err != nil {
				return err
			}

			resolvedBrowserID, resolvedPageID, err := opts.ResolveTarget(cmd.Context(), browserID, args)
			if err != nil {
				return err
			}

			res, err := opts.NewClient().PressPage(cmd.Context(), resolvedPageID, client.PressPageRequest{
				BrowserID: resolvedBrowserID,
				Key:       key,
				Snapshot:  snapshotMode,
			})
			if err != nil {
				return err
			}

			out := cmd.OutOrStdout()
			if opts.JSON {
				return output.PrintJSON(out, res)
			}

			if _, err := fmt.Fprintf(out, "Pressed key %q\n", res.Key); err != nil {
				return err
			}
			return printActionMeta(out, res.PageActionMeta)
		},
	}

	cmd.Flags().StringVar(&browserID, "browser-id", "", "Browser session ID (defaults to active browser)")
	cmd.Flags().StringVar(&key, "key", "", "Key or shortcut combination (e.g. Enter, Escape, Tab, Control+Enter)")
	snap.bind(cmd)

	return cmd
}
