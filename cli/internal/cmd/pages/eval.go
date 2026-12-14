package pages

import (
	"encoding/json"
	"fmt"
	"strings"

	"github.com/spf13/cobra"

	"github.com/Brykl/agentic_browser/cli/internal/client"
	"github.com/Brykl/agentic_browser/cli/internal/config"
	"github.com/Brykl/agentic_browser/cli/internal/output"
)

func newEvalCmd(opts *config.Options) *cobra.Command {
	var (
		browserID string
		expr      string
	)

	cmd := &cobra.Command{
		Use:   "eval [page-id]",
		Short: "Evaluate JavaScript in the page context",
		Args:  cobra.MaximumNArgs(1),
		RunE: func(cmd *cobra.Command, args []string) error {
			expr = strings.TrimSpace(expr)
			if expr == "" {
				return fmt.Errorf("--expr is required")
			}

			resolvedBrowserID, resolvedPageID, err := opts.ResolveTarget(cmd.Context(), browserID, args)
			if err != nil {
				return err
			}

			res, err := opts.NewClient().EvalPage(cmd.Context(), resolvedPageID, client.EvalPageRequest{
				BrowserID:  resolvedBrowserID,
				Expression: expr,
			})
			if err != nil {
				return err
			}

			out := cmd.OutOrStdout()
			if opts.JSON {
				return output.PrintJSON(out, res)
			}

			encoded, err := json.MarshalIndent(res.Result, "", "  ")
			if err != nil {
				_, err = fmt.Fprintln(out, res.Result)
				return err
			}
			_, err = fmt.Fprintln(out, string(encoded))
			return err
		},
	}

	cmd.Flags().StringVar(&browserID, "browser-id", "", "Browser session ID (defaults to active browser)")
	cmd.Flags().StringVar(&expr, "expr", "", "JavaScript expression or function body to evaluate")

	return cmd
}
