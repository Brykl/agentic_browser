package pages

import (
	"fmt"
	"strings"

	"github.com/spf13/cobra"

	"github.com/Brykl/agentic_browser/cli/internal/client"
	"github.com/Brykl/agentic_browser/cli/internal/config"
	"github.com/Brykl/agentic_browser/cli/internal/output"
)

func newSelectCmd(opts *config.Options) *cobra.Command {
	var (
		browserID string
		ref       string
		values    []string
		snap      snapshotFlags
	)

	cmd := &cobra.Command{
		Use:   "select [page-id]",
		Short: "Select option(s) in a native <select> element by value or label",
		Args:  cobra.MaximumNArgs(1),
		RunE: func(cmd *cobra.Command, args []string) error {
			ref = strings.TrimSpace(ref)
			if ref == "" {
				return fmt.Errorf("--ref is required")
			}
			if len(values) == 0 {
				return fmt.Errorf("at least one --value is required")
			}

			snapshotMode, err := snap.mode()
			if err != nil {
				return err
			}

			resolvedBrowserID, resolvedPageID, err := opts.ResolveTarget(cmd.Context(), browserID, args)
			if err != nil {
				return err
			}

			res, err := opts.NewClient().SelectPage(cmd.Context(), resolvedPageID, client.SelectPageRequest{
				BrowserID: resolvedBrowserID,
				Ref:       ref,
				Values:    values,
				Snapshot:  snapshotMode,
			})
			if err != nil {
				return err
			}

			out := cmd.OutOrStdout()
			if opts.JSON {
				return output.PrintJSON(out, res)
			}

			if _, err := fmt.Fprintf(out, "Selected %v on ref [%s]\n", res.Values, res.Ref); err != nil {
				return err
			}
			return printActionMeta(out, res.PageActionMeta)
		},
	}

	cmd.Flags().StringVar(&browserID, "browser-id", "", "Browser session ID (defaults to active browser)")
	cmd.Flags().StringVar(&ref, "ref", "", "Snapshot ref ID of the <select> element")
	cmd.Flags().StringArrayVar(&values, "value", nil, "Option value or label to select (repeatable)")
	snap.bind(cmd)

	return cmd
}
