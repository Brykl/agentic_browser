package pages

import (
	"github.com/spf13/cobra"

	"github.com/Brykl/agentic_browser/cli/internal/config"
)

// NewCmd returns the `pages` command group.
func NewCmd(opts *config.Options) *cobra.Command {
	cmd := &cobra.Command{
		Use:     "pages",
		Aliases: []string{"page"},
		Short:   "Manage browser pages and interact with them",
	}

	cmd.AddCommand(
		newListCmd(opts),
		newCreateCmd(opts),
		newGetCmd(opts),
		newUpdateCmd(opts),
		newDeleteCmd(opts),
		newReloadCmd(opts),
		newBackCmd(opts),
		newForwardCmd(opts),
		newSnapshotCmd(opts),
		newScreenshotCmd(opts),
		newCaptchaCmd(opts),
		newHandoffCmd(opts),
		newClickCmd(opts),
		newFillCmd(opts),
		newPressCmd(opts),
		newSelectCmd(opts),
		newUploadCmd(opts),
		newHoverCmd(opts),
		newEvalCmd(opts),
		newDialogCmd(opts),
		newWaitCmd(opts),
		newScrollCmd(opts),
		newScrollInfoCmd(opts),
	)

	return cmd
}
