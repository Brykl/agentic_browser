package pages

import (
	"fmt"

	"github.com/spf13/cobra"

	"github.com/Brykl/agentic_browser/cli/internal/client"
	"github.com/Brykl/agentic_browser/cli/internal/config"
	"github.com/Brykl/agentic_browser/cli/internal/output"
)

func newCaptchaCmd(opts *config.Options) *cobra.Command {
	var (
		browserID string
		padding   int
	)

	cmd := &cobra.Command{
		Use:   "captcha [page-id]",
		Short: "Detect a visible captcha widget and save a cropped screenshot of it",
		Args:  cobra.MaximumNArgs(1),
		RunE: func(cmd *cobra.Command, args []string) error {
			if padding < 0 || padding > 500 {
				return fmt.Errorf("--padding must be between 0 and 500")
			}

			resolvedBrowserID, resolvedPageID, err := opts.ResolveTarget(cmd.Context(), browserID, args)
			if err != nil {
				return err
			}

			req := client.CaptchaPageRequest{
				BrowserID: resolvedBrowserID,
			}
			if cmd.Flags().Changed("padding") {
				p := padding
				req.Padding = &p
			}

			res, err := opts.NewClient().CaptchaPage(cmd.Context(), resolvedPageID, req)
			if err != nil {
				return err
			}

			out := cmd.OutOrStdout()
			if opts.JSON {
				return output.PrintJSON(out, res)
			}

			if !res.Detected {
				_, err = fmt.Fprintf(out, "No visible captcha detected on page %s\n", res.PageID)
				return err
			}

			titleSuffix := ""
			if res.Title != "" {
				titleSuffix = fmt.Sprintf(" (%s)", res.Title)
			}
			if _, err := fmt.Fprintf(out, "Captcha detected: %s%s\n", res.Kind, titleSuffix); err != nil {
				return err
			}
			if _, err := fmt.Fprintf(out, "Screenshot: %s\n", res.Path); err != nil {
				return err
			}
			if res.Clip != nil {
				_, err = fmt.Fprintf(
					out,
					"Clip: x=%.0f, y=%.0f, width=%.0f, height=%.0f (viewport CSS px)\n",
					res.Clip.X,
					res.Clip.Y,
					res.Clip.Width,
					res.Clip.Height,
				)
				return err
			}
			return nil
		},
	}

	cmd.Flags().StringVar(&browserID, "browser-id", "", "Browser session ID (defaults to active browser)")
	cmd.Flags().IntVar(&padding, "padding", 0, "Extra margin around the captcha in CSS px (0-500)")

	return cmd
}
