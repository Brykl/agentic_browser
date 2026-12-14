package client

import (
	"context"
	"encoding/json"
	"net/http"
	"net/url"
	"regexp"
	"strings"
)

var createdPageIDPattern = regexp.MustCompile(`id:"([^"]+)"`)

func browserQuery(browserID string) url.Values {
	q := url.Values{}
	q.Set("browserId", browserID)
	return q
}

// ListPages calls GET /api/v1/browsers/pages?browserId=<id>.
func (c *Client) ListPages(ctx context.Context, browserID string) (*ListPagesResponse, error) {
	var res ListPagesResponse
	if err := c.doJSON(ctx, http.MethodGet, "/browsers/pages", browserQuery(browserID), nil, &res); err != nil {
		return nil, err
	}
	return &res, nil
}

// CreatePage calls POST /api/v1/browsers/pages.
func (c *Client) CreatePage(ctx context.Context, req CreatePageRequest) (*CreatePageResponse, error) {
	raw, err := c.doRaw(ctx, http.MethodPost, "/browsers/pages", nil, req)
	if err != nil {
		return nil, err
	}

	res := &CreatePageResponse{
		BrowserID: req.BrowserID,
	}

	// Support JSON response if the server returns it, otherwise parse plain text.
	if err := json.Unmarshal(raw, res); err == nil && res.PageID != "" {
		return res, nil
	}

	msg := strings.TrimSpace(string(raw))
	res.Message = msg
	if matches := createdPageIDPattern.FindStringSubmatch(msg); len(matches) == 2 {
		res.PageID = matches[1]
	}
	return res, nil
}

// GetPage calls GET /api/v1/browsers/pages/:id?browserId=<id>.
func (c *Client) GetPage(ctx context.Context, browserID, pageID string) (*PageDetail, error) {
	var res PageDetail
	path := "/browsers/pages/" + url.PathEscape(pageID)
	if err := c.doJSON(ctx, http.MethodGet, path, browserQuery(browserID), nil, &res); err != nil {
		return nil, err
	}
	return &res, nil
}

// UpdatePage calls PATCH /api/v1/browsers/pages/:id.
func (c *Client) UpdatePage(ctx context.Context, pageID string, req UpdatePageRequest) (*PageDetail, error) {
	var res PageDetail
	path := "/browsers/pages/" + url.PathEscape(pageID)
	if err := c.doJSON(ctx, http.MethodPatch, path, nil, req, &res); err != nil {
		return nil, err
	}
	return &res, nil
}

// DeletePage calls DELETE /api/v1/browsers/pages/:id?browserId=<id>.
func (c *Client) DeletePage(ctx context.Context, browserID, pageID string) (*DeletePageResponse, error) {
	var res DeletePageResponse
	path := "/browsers/pages/" + url.PathEscape(pageID)
	if err := c.doJSON(ctx, http.MethodDelete, path, browserQuery(browserID), nil, &res); err != nil {
		return nil, err
	}
	return &res, nil
}

// SnapshotPage calls GET /api/v1/browsers/pages/:id/snapshot?browserId=<id>[&full=true].
func (c *Client) SnapshotPage(ctx context.Context, browserID, pageID string, full bool) (*PageSnapshotResponse, error) {
	var res PageSnapshotResponse
	path := "/browsers/pages/" + url.PathEscape(pageID) + "/snapshot"
	q := browserQuery(browserID)
	if full {
		q.Set("full", "true")
	}
	if err := c.doJSON(ctx, http.MethodGet, path, q, nil, &res); err != nil {
		return nil, err
	}
	return &res, nil
}

// ClickPage calls POST /api/v1/browsers/pages/:id/click.
func (c *Client) ClickPage(ctx context.Context, pageID string, req ClickPageRequest) (*ClickPageResponse, error) {
	var res ClickPageResponse
	path := "/browsers/pages/" + url.PathEscape(pageID) + "/click"
	if err := c.doJSON(ctx, http.MethodPost, path, nil, req, &res); err != nil {
		return nil, err
	}
	return &res, nil
}

// FillPage calls POST /api/v1/browsers/pages/:id/fill for a single field.
func (c *Client) FillPage(ctx context.Context, pageID string, req FillPageRequest) (*FillPageResponse, error) {
	var res FillPageResponse
	path := "/browsers/pages/" + url.PathEscape(pageID) + "/fill"
	if err := c.doJSON(ctx, http.MethodPost, path, nil, req, &res); err != nil {
		return nil, err
	}
	return &res, nil
}

// FillPageFields calls POST /api/v1/browsers/pages/:id/fill for multiple fields in one request.
func (c *Client) FillPageFields(ctx context.Context, pageID string, req FillFieldsRequest) (*FillFieldsResponse, error) {
	var res FillFieldsResponse
	path := "/browsers/pages/" + url.PathEscape(pageID) + "/fill"
	if err := c.doJSON(ctx, http.MethodPost, path, nil, req, &res); err != nil {
		return nil, err
	}
	return &res, nil
}

// ReloadPage calls POST /api/v1/browsers/pages/:id/reload.
func (c *Client) ReloadPage(ctx context.Context, pageID string, req ReloadPageRequest) (*ReloadPageResponse, error) {
	var res ReloadPageResponse
	path := "/browsers/pages/" + url.PathEscape(pageID) + "/reload"
	if err := c.doJSON(ctx, http.MethodPost, path, nil, req, &res); err != nil {
		return nil, err
	}
	return &res, nil
}

// GetPageScroll calls GET /api/v1/browsers/pages/:id/scroll?browserId=<id>.
func (c *Client) GetPageScroll(ctx context.Context, browserID, pageID string) (*PageScrollInfoResponse, error) {
	var res PageScrollInfoResponse
	path := "/browsers/pages/" + url.PathEscape(pageID) + "/scroll"
	if err := c.doJSON(ctx, http.MethodGet, path, browserQuery(browserID), nil, &res); err != nil {
		return nil, err
	}
	return &res, nil
}

// ScrollPage calls POST /api/v1/browsers/pages/:id/scroll.
func (c *Client) ScrollPage(ctx context.Context, pageID string, req ScrollPageRequest) (*ScrollPageResponse, error) {
	var res ScrollPageResponse
	path := "/browsers/pages/" + url.PathEscape(pageID) + "/scroll"
	if err := c.doJSON(ctx, http.MethodPost, path, nil, req, &res); err != nil {
		return nil, err
	}
	return &res, nil
}

// ScreenshotPage calls POST /api/v1/browsers/pages/:id/screenshot.
func (c *Client) ScreenshotPage(ctx context.Context, pageID string, req ScreenshotPageRequest) (*ScreenshotPageResponse, error) {
	var res ScreenshotPageResponse
	path := "/browsers/pages/" + url.PathEscape(pageID) + "/screenshot"
	if err := c.doJSON(ctx, http.MethodPost, path, nil, req, &res); err != nil {
		return nil, err
	}
	return &res, nil
}

// CaptchaPage calls POST /api/v1/browsers/pages/:id/captcha.
func (c *Client) CaptchaPage(ctx context.Context, pageID string, req CaptchaPageRequest) (*CaptchaPageResponse, error) {
	var res CaptchaPageResponse
	path := "/browsers/pages/" + url.PathEscape(pageID) + "/captcha"
	if err := c.doJSON(ctx, http.MethodPost, path, nil, req, &res); err != nil {
		return nil, err
	}
	return &res, nil
}

// GetPageHandoff calls GET /api/v1/browsers/pages/:id/handoff?browserId=<id>.
func (c *Client) GetPageHandoff(ctx context.Context, browserID, pageID string) (*GetHandoffResponse, error) {
	var res GetHandoffResponse
	path := "/browsers/pages/" + url.PathEscape(pageID) + "/handoff"
	if err := c.doJSON(ctx, http.MethodGet, path, browserQuery(browserID), nil, &res); err != nil {
		return nil, err
	}
	return &res, nil
}

// HandoffPage calls POST /api/v1/browsers/pages/:id/handoff.
func (c *Client) HandoffPage(ctx context.Context, pageID string, req HandoffPageRequest) (*HandoffPageResponse, error) {
	var res HandoffPageResponse
	path := "/browsers/pages/" + url.PathEscape(pageID) + "/handoff"
	if err := c.doJSON(ctx, http.MethodPost, path, nil, req, &res); err != nil {
		return nil, err
	}
	return &res, nil
}

// ResolvePageHandoff calls POST /api/v1/browsers/pages/:id/handoff/resolve.
func (c *Client) ResolvePageHandoff(ctx context.Context, pageID string, req ResolveHandoffRequest) (*ResolveHandoffResponse, error) {
	var res ResolveHandoffResponse
	path := "/browsers/pages/" + url.PathEscape(pageID) + "/handoff/resolve"
	if err := c.doJSON(ctx, http.MethodPost, path, nil, req, &res); err != nil {
		return nil, err
	}
	return &res, nil
}

// WaitPage calls POST /api/v1/browsers/pages/:id/wait.
func (c *Client) WaitPage(ctx context.Context, pageID string, req WaitPageRequest) (*WaitPageResponse, error) {
	var res WaitPageResponse
	path := "/browsers/pages/" + url.PathEscape(pageID) + "/wait"
	if err := c.doJSON(ctx, http.MethodPost, path, nil, req, &res); err != nil {
		return nil, err
	}
	return &res, nil
}

// PressPage calls POST /api/v1/browsers/pages/:id/press.
func (c *Client) PressPage(ctx context.Context, pageID string, req PressPageRequest) (*PressPageResponse, error) {
	var res PressPageResponse
	path := "/browsers/pages/" + url.PathEscape(pageID) + "/press"
	if err := c.doJSON(ctx, http.MethodPost, path, nil, req, &res); err != nil {
		return nil, err
	}
	return &res, nil
}

// SelectPage calls POST /api/v1/browsers/pages/:id/select.
func (c *Client) SelectPage(ctx context.Context, pageID string, req SelectPageRequest) (*SelectPageResponse, error) {
	var res SelectPageResponse
	path := "/browsers/pages/" + url.PathEscape(pageID) + "/select"
	if err := c.doJSON(ctx, http.MethodPost, path, nil, req, &res); err != nil {
		return nil, err
	}
	return &res, nil
}

// UploadPage calls POST /api/v1/browsers/pages/:id/upload.
func (c *Client) UploadPage(ctx context.Context, pageID string, req UploadPageRequest) (*UploadPageResponse, error) {
	var res UploadPageResponse
	path := "/browsers/pages/" + url.PathEscape(pageID) + "/upload"
	if err := c.doJSON(ctx, http.MethodPost, path, nil, req, &res); err != nil {
		return nil, err
	}
	return &res, nil
}

// HoverPage calls POST /api/v1/browsers/pages/:id/hover.
func (c *Client) HoverPage(ctx context.Context, pageID string, req HoverPageRequest) (*HoverPageResponse, error) {
	var res HoverPageResponse
	path := "/browsers/pages/" + url.PathEscape(pageID) + "/hover"
	if err := c.doJSON(ctx, http.MethodPost, path, nil, req, &res); err != nil {
		return nil, err
	}
	return &res, nil
}

// BackPage calls POST /api/v1/browsers/pages/:id/back.
func (c *Client) BackPage(ctx context.Context, pageID string, req HistoryNavRequest) (*BackPageResponse, error) {
	var res BackPageResponse
	path := "/browsers/pages/" + url.PathEscape(pageID) + "/back"
	if err := c.doJSON(ctx, http.MethodPost, path, nil, req, &res); err != nil {
		return nil, err
	}
	return &res, nil
}

// ForwardPage calls POST /api/v1/browsers/pages/:id/forward.
func (c *Client) ForwardPage(ctx context.Context, pageID string, req HistoryNavRequest) (*ForwardPageResponse, error) {
	var res ForwardPageResponse
	path := "/browsers/pages/" + url.PathEscape(pageID) + "/forward"
	if err := c.doJSON(ctx, http.MethodPost, path, nil, req, &res); err != nil {
		return nil, err
	}
	return &res, nil
}

// EvalPage calls POST /api/v1/browsers/pages/:id/eval.
func (c *Client) EvalPage(ctx context.Context, pageID string, req EvalPageRequest) (*EvalPageResponse, error) {
	var res EvalPageResponse
	path := "/browsers/pages/" + url.PathEscape(pageID) + "/eval"
	if err := c.doJSON(ctx, http.MethodPost, path, nil, req, &res); err != nil {
		return nil, err
	}
	return &res, nil
}

// SetDialogPolicy calls POST /api/v1/browsers/pages/:id/dialog.
func (c *Client) SetDialogPolicy(ctx context.Context, pageID string, req DialogPolicyRequest) (*DialogPolicyResponse, error) {
	var res DialogPolicyResponse
	path := "/browsers/pages/" + url.PathEscape(pageID) + "/dialog"
	if err := c.doJSON(ctx, http.MethodPost, path, nil, req, &res); err != nil {
		return nil, err
	}
	return &res, nil
}
