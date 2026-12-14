package pages

import (
	"fmt"
	"strings"

	"github.com/spf13/cobra"

	"github.com/Brykl/agentic_browser/cli/internal/client"
	"github.com/Brykl/agentic_browser/cli/internal/config"
	"github.com/Brykl/agentic_browser/cli/internal/output"
)

func newUploadCmd(opts *config.Options) *cobra.Command {
	var (
		browserID string
		ref       string
		files     []string
		snap      snapshotFlags
	)

	cmd := &cobra.Command{
		Use:   "upload [page-id]",
		Short: "Attach local file(s) to a file input element by snapshot ref",
		Args:  cobra.MaximumNArgs(1),
		RunE: func(cmd *cobra.Command, args []string) error {
			ref = strings.TrimSpace(ref)
			if ref == "" {
				return fmt.Errorf("--ref is required")
			}
			if len(files) == 0 {
				return fmt.Errorf("at least one --file is required")
			}

			snapshotMode, err := snap.mode()
			if err != nil {
				return err
			}

			resolvedBrowserID, resolvedPageID, err := opts.ResolveTarget(cmd.Context(), browserID, args)
			if err != nil {
				return err
			}

			res, err := opts.NewClient().UploadPage(cmd.Context(), resolvedPageID, client.UploadPageRequest{
				BrowserID: resolvedBrowserID,
				Ref:       ref,
				Files:     files,
				Snapshot:  snapshotMode,
			})
			if err != nil {
				return err
			}

			out := cmd.OutOrStdout()
			if opts.JSON {
				return output.PrintJSON(out, res)
			}

			if _, err := fmt.Fprintf(out, "Uploaded %d file(s) to ref [%s]\n", len(res.Files), res.Ref); err != nil {
				return err
			}
			return printActionMeta(out, res.PageActionMeta)
		},
	}

	cmd.Flags().StringVar(&browserID, "browser-id", "", "Browser session ID (defaults to active browser)")
	cmd.Flags().StringVar(&ref, "ref", "", "Snapshot ref ID of the file input element")
	cmd.Flags().StringArrayVar(&files, "file", nil, "Local file path to upload (repeatable)")
	snap.bind(cmd)

	return cmd
}
