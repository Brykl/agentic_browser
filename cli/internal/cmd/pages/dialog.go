package pages

import (
	"fmt"
	"strings"

	"github.com/spf13/cobra"

	"github.com/Brykl/agentic_browser/cli/internal/client"
	"github.com/Brykl/agentic_browser/cli/internal/config"
	"github.com/Brykl/agentic_browser/cli/internal/output"
)

func newDialogCmd(opts *config.Options) *cobra.Command {
	var (
		browserID  string
		action     string
		promptText string
	)

	cmd := &cobra.Command{
		Use:   "dialog [page-id]",
		Short: "Configure auto-handling policy for alert/confirm/prompt dialogs",
		Args:  cobra.MaximumNArgs(1),
		RunE: func(cmd *cobra.Command, args []string) error {
			action = strings.TrimSpace(action)
			if action != "accept" && action != "dismiss" {
				return fmt.Errorf("--action must be accept or dismiss")
			}

			resolvedBrowserID, resolvedPageID, err := opts.ResolveTarget(cmd.Context(), browserID, args)
			if err != nil {
				return err
			}

			res, err := opts.NewClient().SetDialogPolicy(cmd.Context(), resolvedPageID, client.DialogPolicyRequest{
				BrowserID:  resolvedBrowserID,
				Action:     action,
				PromptText: promptText,
			})
			if err != nil {
				return err
			}

			out := cmd.OutOrStdout()
			if opts.JSON {
				return output.PrintJSON(out, res)
			}

			_, err = fmt.Fprintf(out, "Dialog policy set to %s on page %s\n", res.Action, res.PageID)
			return err
		},
	}

	cmd.Flags().StringVar(&browserID, "browser-id", "", "Browser session ID (defaults to active browser)")
	cmd.Flags().StringVar(&action, "action", "", "Dialog action: accept or dismiss")
	cmd.Flags().StringVar(&promptText, "text", "", "Optional response text for prompt() dialogs when accepting")

	return cmd
}
