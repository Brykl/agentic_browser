package pages

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/Brykl/agentic_browser/cli/internal/client"
	"github.com/Brykl/agentic_browser/cli/internal/config"
)

func TestNewPageActionCommands(t *testing.T) {
	var lastPath string
	var lastBody map[string]any

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		lastPath = r.URL.Path
		if err := json.NewDecoder(r.Body).Decode(&lastBody); err != nil {
			t.Fatalf("decode body for %s: %v", r.URL.Path, err)
		}
		switch r.URL.Path {
		case "/api/v1/browsers/pages/p1/press":
			_ = json.NewEncoder(w).Encode(client.PressPageResponse{
				BrowserID: "b1", PageID: "p1", Pressed: true, Key: "Enter",
			})
		case "/api/v1/browsers/pages/p1/select":
			_ = json.NewEncoder(w).Encode(client.SelectPageResponse{
				BrowserID: "b1", PageID: "p1", Selected: true, Ref: "e5", Values: []string{"us"},
			})
		case "/api/v1/browsers/pages/p1/upload":
			_ = json.NewEncoder(w).Encode(client.UploadPageResponse{
				BrowserID: "b1", PageID: "p1", Uploaded: true, Ref: "e9", Files: []string{"doc.pdf"},
			})
		case "/api/v1/browsers/pages/p1/hover":
			_ = json.NewEncoder(w).Encode(client.HoverPageResponse{
				BrowserID: "b1", PageID: "p1", Hovered: true, Ref: "e3", X: 40, Y: 50,
			})
		case "/api/v1/browsers/pages/p1/back":
			_ = json.NewEncoder(w).Encode(client.BackPageResponse{
				BrowserID: "b1", PageID: "p1", WentBack: true,
				PageActionMeta: client.PageActionMeta{URL: "https://example.com/a", Navigated: true},
			})
		case "/api/v1/browsers/pages/p1/forward":
			_ = json.NewEncoder(w).Encode(client.ForwardPageResponse{
				BrowserID: "b1", PageID: "p1", WentForward: true,
				PageActionMeta: client.PageActionMeta{URL: "https://example.com/b", Navigated: true},
			})
		case "/api/v1/browsers/pages/p1/eval":
			_ = json.NewEncoder(w).Encode(client.EvalPageResponse{
				BrowserID: "b1", PageID: "p1", Result: "Example Title",
			})
		case "/api/v1/browsers/pages/p1/dialog":
			_ = json.NewEncoder(w).Encode(client.DialogPolicyResponse{
				BrowserID: "b1", PageID: "p1", Action: "accept", PromptText: "yes",
			})
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer srv.Close()

	opts := &config.Options{BaseURL: srv.URL, Timeout: 5 * time.Second}

	cases := []struct {
		name     string
		cmd      func() *bytes.Buffer
		wantPath string
		wantOut  string
	}{
		{
			name: "press",
			cmd: func() *bytes.Buffer {
				var out bytes.Buffer
				c := newPressCmd(opts)
				c.SetOut(&out)
				c.SetArgs([]string{"p1", "--browser-id", "b1", "--key", "Enter"})
				if err := c.Execute(); err != nil {
					t.Fatalf("press failed: %v", err)
				}
				return &out
			},
			wantPath: "/api/v1/browsers/pages/p1/press",
			wantOut:  `Pressed key "Enter"`,
		},
		{
			name: "select",
			cmd: func() *bytes.Buffer {
				var out bytes.Buffer
				c := newSelectCmd(opts)
				c.SetOut(&out)
				c.SetArgs([]string{"p1", "--browser-id", "b1", "--ref", "e5", "--value", "us"})
				if err := c.Execute(); err != nil {
					t.Fatalf("select failed: %v", err)
				}
				return &out
			},
			wantPath: "/api/v1/browsers/pages/p1/select",
			wantOut:  "Selected [us] on ref [e5]",
		},
		{
			name: "upload",
			cmd: func() *bytes.Buffer {
				var out bytes.Buffer
				c := newUploadCmd(opts)
				c.SetOut(&out)
				c.SetArgs([]string{"p1", "--browser-id", "b1", "--ref", "e9", "--file", "doc.pdf"})
				if err := c.Execute(); err != nil {
					t.Fatalf("upload failed: %v", err)
				}
				return &out
			},
			wantPath: "/api/v1/browsers/pages/p1/upload",
			wantOut:  "Uploaded 1 file(s) to ref [e9]",
		},
		{
			name: "hover",
			cmd: func() *bytes.Buffer {
				var out bytes.Buffer
				c := newHoverCmd(opts)
				c.SetOut(&out)
				c.SetArgs([]string{"p1", "--browser-id", "b1", "--ref", "e3"})
				if err := c.Execute(); err != nil {
					t.Fatalf("hover failed: %v", err)
				}
				return &out
			},
			wantPath: "/api/v1/browsers/pages/p1/hover",
			wantOut:  "Hovered ref [e3]",
		},
		{
			name: "back",
			cmd: func() *bytes.Buffer {
				var out bytes.Buffer
				c := newBackCmd(opts)
				c.SetOut(&out)
				c.SetArgs([]string{"p1", "--browser-id", "b1"})
				if err := c.Execute(); err != nil {
					t.Fatalf("back failed: %v", err)
				}
				return &out
			},
			wantPath: "/api/v1/browsers/pages/p1/back",
			wantOut:  "Back: true",
		},
		{
			name: "forward",
			cmd: func() *bytes.Buffer {
				var out bytes.Buffer
				c := newForwardCmd(opts)
				c.SetOut(&out)
				c.SetArgs([]string{"p1", "--browser-id", "b1"})
				if err := c.Execute(); err != nil {
					t.Fatalf("forward failed: %v", err)
				}
				return &out
			},
			wantPath: "/api/v1/browsers/pages/p1/forward",
			wantOut:  "Forward: true",
		},
		{
			name: "eval",
			cmd: func() *bytes.Buffer {
				var out bytes.Buffer
				c := newEvalCmd(opts)
				c.SetOut(&out)
				c.SetArgs([]string{"p1", "--browser-id", "b1", "--expr", "document.title"})
				if err := c.Execute(); err != nil {
					t.Fatalf("eval failed: %v", err)
				}
				return &out
			},
			wantPath: "/api/v1/browsers/pages/p1/eval",
			wantOut:  `"Example Title"`,
		},
		{
			name: "dialog",
			cmd: func() *bytes.Buffer {
				var out bytes.Buffer
				c := newDialogCmd(opts)
				c.SetOut(&out)
				c.SetArgs([]string{"p1", "--browser-id", "b1", "--action", "accept", "--text", "yes"})
				if err := c.Execute(); err != nil {
					t.Fatalf("dialog failed: %v", err)
				}
				return &out
			},
			wantPath: "/api/v1/browsers/pages/p1/dialog",
			wantOut:  "Dialog policy set to accept on page p1",
		},
	}

	for _, tc := range cases {
		out := tc.cmd()
		if lastPath != tc.wantPath {
			t.Fatalf("%s: expected path %s, got %s", tc.name, tc.wantPath, lastPath)
		}
		if !strings.Contains(out.String(), tc.wantOut) {
			t.Fatalf("%s: expected output containing %q, got %q", tc.name, tc.wantOut, out.String())
		}
	}
}
