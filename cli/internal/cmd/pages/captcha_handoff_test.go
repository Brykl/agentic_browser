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

func TestScreenshotRefAndClipCmd(t *testing.T) {
	var gotReq client.ScreenshotPageRequest
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPost && r.URL.Path == "/api/v1/browsers/pages/p1/screenshot" {
			if err := json.NewDecoder(r.Body).Decode(&gotReq); err != nil {
				t.Fatalf("decode screenshot body: %v", err)
			}
			_ = json.NewEncoder(w).Encode(client.ScreenshotPageResponse{
				BrowserID: gotReq.BrowserID,
				PageID:    "p1",
				Ref:       gotReq.Ref,
				Path:      "C:/tmp/screenshot-0001.png",
				Clip:      &client.Box{X: 100, Y: 150, Width: 300, Height: 400},
			})
			return
		}
		w.WriteHeader(http.StatusNotFound)
	}))
	defer srv.Close()

	opts := &config.Options{BaseURL: srv.URL, Timeout: 5 * time.Second}

	// Rejects --ref and --clip together
	cmdBoth := newScreenshotCmd(opts)
	cmdBoth.SetArgs([]string{"p1", "--browser-id", "b1", "--ref", "e5", "--clip", "10,20,100,100"})
	if err := cmdBoth.Execute(); err == nil {
		t.Fatalf("expected error when both --ref and --clip are provided")
	}

	var out bytes.Buffer
	cmd := newScreenshotCmd(opts)
	cmd.SetOut(&out)
	cmd.SetArgs([]string{"p1", "--browser-id", "b1", "--ref", "e42", "--padding", "8"})
	if err := cmd.Execute(); err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if gotReq.Ref != "e42" || gotReq.Padding == nil || *gotReq.Padding != 8 {
		t.Fatalf("unexpected screenshot request: %+v", gotReq)
	}
	if !strings.Contains(out.String(), "screenshot-0001.png") || !strings.Contains(out.String(), "Clip: x=100, y=150, width=300, height=400") {
		t.Fatalf("unexpected output: %s", out.String())
	}
}

func TestClickAtAndOffsetCmd(t *testing.T) {
	var gotReq client.ClickPageRequest
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPost && r.URL.Path == "/api/v1/browsers/pages/p1/click" {
			if err := json.NewDecoder(r.Body).Decode(&gotReq); err != nil {
				t.Fatalf("decode click body: %v", err)
			}
			_ = json.NewEncoder(w).Encode(client.ClickPageResponse{
				BrowserID: gotReq.BrowserID,
				PageID:    "p1",
				Clicked:   true,
				X:         *gotReq.X,
				Y:         *gotReq.Y,
			})
			return
		}
		w.WriteHeader(http.StatusNotFound)
	}))
	defer srv.Close()

	opts := &config.Options{BaseURL: srv.URL, Timeout: 5 * time.Second}

	// Rejects both --ref and --at
	cmdBoth := newClickCmd(opts)
	cmdBoth.SetArgs([]string{"p1", "--browser-id", "b1", "--ref", "e1", "--at", "10,20"})
	if err := cmdBoth.Execute(); err == nil {
		t.Fatalf("expected error when both --ref and --at are provided")
	}

	var out bytes.Buffer
	cmd := newClickCmd(opts)
	cmd.SetOut(&out)
	cmd.SetArgs([]string{"p1", "--browser-id", "b1", "--at", "65,90", "--offset", "100,150"})
	if err := cmd.Execute(); err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if gotReq.X == nil || *gotReq.X != 165 || gotReq.Y == nil || *gotReq.Y != 240 {
		t.Fatalf("expected translated point (165, 240), got (%v, %v)", gotReq.X, gotReq.Y)
	}
	if !strings.Contains(out.String(), "Clicked at (165.0, 240.0)") {
		t.Fatalf("unexpected output: %s", out.String())
	}
}

func TestCaptchaAndHandoffCmds(t *testing.T) {
	var gotHandoff client.HandoffPageRequest
	var gotResolve client.ResolveHandoffRequest

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case r.Method == http.MethodPost && r.URL.Path == "/api/v1/browsers/pages/p1/captcha":
			_ = json.NewEncoder(w).Encode(client.CaptchaPageResponse{
				BrowserID: "b1",
				PageID:    "p1",
				Detected:  true,
				Kind:      "recaptcha-challenge",
				Title:     "recaptcha challenge",
				Path:      "C:/tmp/screenshot-0002.png",
				Clip:      &client.Box{X: 120, Y: 80, Width: 400, Height: 580},
			})
		case r.Method == http.MethodPost && r.URL.Path == "/api/v1/browsers/pages/p1/handoff":
			if err := json.NewDecoder(r.Body).Decode(&gotHandoff); err != nil {
				t.Fatalf("decode handoff: %v", err)
			}
			_ = json.NewEncoder(w).Encode(client.HandoffPageResponse{
				BrowserID:      gotHandoff.BrowserID,
				PageID:         "p1",
				Resolved:       true,
				Outcome:        "resolved",
				ElapsedMs:      3200,
				Note:           "All tiles clicked",
				ScreenshotPath: "C:/tmp/screenshot-0003.png",
			})
		case r.Method == http.MethodPost && r.URL.Path == "/api/v1/browsers/pages/p1/handoff/resolve":
			if err := json.NewDecoder(r.Body).Decode(&gotResolve); err != nil {
				t.Fatalf("decode resolve: %v", err)
			}
			_ = json.NewEncoder(w).Encode(client.ResolveHandoffResponse{
				BrowserID: gotResolve.BrowserID,
				PageID:    "p1",
				Resolved:  gotResolve.Outcome == "resolved",
				Outcome:   gotResolve.Outcome,
				Note:      gotResolve.Note,
			})
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer srv.Close()

	opts := &config.Options{BaseURL: srv.URL, Timeout: 5 * time.Second}

	var capOut bytes.Buffer
	capCmd := newCaptchaCmd(opts)
	capCmd.SetOut(&capOut)
	capCmd.SetArgs([]string{"p1", "--browser-id", "b1"})
	if err := capCmd.Execute(); err != nil {
		t.Fatalf("captcha cmd failed: %v", err)
	}
	if !strings.Contains(capOut.String(), "recaptcha-challenge") || !strings.Contains(capOut.String(), "screenshot-0002.png") {
		t.Fatalf("unexpected captcha output: %s", capOut.String())
	}

	var handoffOut bytes.Buffer
	handoffCmd := newHandoffCmd(opts)
	handoffCmd.SetOut(&handoffOut)
	handoffCmd.SetArgs([]string{"p1", "--browser-id", "b1", "--captcha", "--message", "Select traffic lights", "--timeout", "2m", "--diff"})
	if err := handoffCmd.Execute(); err != nil {
		t.Fatalf("handoff cmd failed: %v", err)
	}
	if !gotHandoff.Captcha || gotHandoff.Timeout != 120000 || gotHandoff.Snapshot != "diff" {
		t.Fatalf("unexpected handoff payload: %+v", gotHandoff)
	}
	if !strings.Contains(handoffOut.String(), "Handoff resolved after 3200ms") || !strings.Contains(handoffOut.String(), "All tiles clicked") {
		t.Fatalf("unexpected handoff output: %s", handoffOut.String())
	}

	var resolveOut bytes.Buffer
	resolveCmd := newHandoffCmd(opts)
	resolveCmd.SetOut(&resolveOut)
	resolveCmd.SetArgs([]string{"resolve", "p1", "--browser-id", "b1", "--note", "Done"})
	if err := resolveCmd.Execute(); err != nil {
		t.Fatalf("handoff resolve cmd failed: %v", err)
	}
	if gotResolve.Outcome != "resolved" || gotResolve.Note != "Done" {
		t.Fatalf("unexpected resolve payload: %+v", gotResolve)
	}
}
