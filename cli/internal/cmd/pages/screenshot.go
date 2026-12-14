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

func parseClipFlag(raw string) (*client.Box, error) {
	parts := strings.Split(strings.TrimSpace(raw), ",")
	if len(parts) != 4 {
		return nil, fmt.Errorf("invalid --clip %q: expected x,y,width,height", raw)
	}
	vals := make([]float64, 4)
	for i, p := range parts {
		v, err := strconv.ParseFloat(strings.TrimSpace(p), 64)
		if err != nil {
			return nil, fmt.Errorf("invalid --clip %q: %w", raw, err)
		}
		vals[i] = v
	}
	if vals[0] < 0 || vals[1] < 0 || vals[2] <= 0 || vals[3] <= 0 {
		return nil, fmt.Errorf("invalid --clip %q: x,y must be >= 0 and width,height must be > 0", raw)
	}
	return &client.Box{
		X:      vals[0],
		Y:      vals[1],
		Width:  vals[2],
		Height: vals[3],
	}, nil
}

func newScreenshotCmd(opts *config.Options) *cobra.Command {
	var (
		browserID string
		ref       string
		clipRaw   string
		padding   int
		fullPage  bool
	)

	cmd := &cobra.Command{
		Use:     "screenshot [page-id]",
		Aliases: []string{"shot"},
		Short:   "Save a numbered PNG screenshot of a page, full scrollable page, element ref, or viewport region",
		Args:    cobra.MaximumNArgs(1),
		RunE: func(cmd *cobra.Command, args []string) error {
			ref = strings.TrimSpace(ref)
			clipRaw = strings.TrimSpace(clipRaw)

			if ref != "" && clipRaw != "" {
				return fmt.Errorf("flags --ref and --clip are mutually exclusive")
			}
			if fullPage && (ref != "" || clipRaw != "") {
				return fmt.Errorf("flag --full-page cannot be combined with --ref or --clip")
			}
			if padding < 0 || padding > 500 {
				return fmt.Errorf("--padding must be between 0 and 500")
			}

			var clip *client.Box
			if clipRaw != "" {
				var err error
				clip, err = parseClipFlag(clipRaw)
				if err != nil {
					return err
				}
			}

			resolvedBrowserID, resolvedPageID, err := opts.ResolveTarget(cmd.Context(), browserID, args)
			if err != nil {
				return err
			}

			req := client.ScreenshotPageRequest{
				BrowserID: resolvedBrowserID,
				Ref:       ref,
				Clip:      clip,
				FullPage:  fullPage,
			}
			if cmd.Flags().Changed("padding") {
				p := padding
				req.Padding = &p
			}

			res, err := opts.NewClient().ScreenshotPage(cmd.Context(), resolvedPageID, req)
			if err != nil {
				return err
			}

			out := cmd.OutOrStdout()
			if opts.JSON {
				return output.PrintJSON(out, res)
			}

			if _, err := fmt.Fprintln(out, res.Path); err != nil {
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
	cmd.Flags().StringVar(&ref, "ref", "", "Snapshot element ref ID to capture (e.g. e42)")
	cmd.Flags().StringVar(&clipRaw, "clip", "", "Explicit viewport region x,y,width,height in CSS px")
	cmd.Flags().IntVar(&padding, "padding", 0, "Extra margin around --ref or --clip in CSS px (0-500)")
	cmd.Flags().BoolVar(&fullPage, "full-page", false, "Capture the entire scrollable page")

	return cmd
}
