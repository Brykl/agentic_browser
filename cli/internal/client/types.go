package client

// BrowserInfo represents a browser session returned by GET /api/v1/browsers.
type BrowserInfo struct {
	ID       string   `json:"id"`
	Engine   string   `json:"engine,omitempty"`
	Humanize bool     `json:"humanize"`
	OwnerID  string   `json:"ownerId"`
	LastUsed int64    `json:"lastUsed"`
	PageIDs  []string `json:"pageIds"`
}

// ListBrowsersResponse is the response from GET /api/v1/browsers.
type ListBrowsersResponse struct {
	Browsers []BrowserInfo `json:"browsers"`
}

// CreateBrowserRequest is the payload for POST /api/v1/browsers.
type CreateBrowserRequest struct {
	OwnerID  string `json:"ownerId"`
	Headless *bool  `json:"headless,omitempty"`
	Engine   string `json:"engine,omitempty"`
	Humanize *bool  `json:"humanize,omitempty"`
}

// CreateBrowserResponse is the response from POST /api/v1/browsers.
type CreateBrowserResponse struct {
	BrowserID string `json:"browserId"`
}

// DeleteBrowserResponse is the response from DELETE /api/v1/browsers/:id.
type DeleteBrowserResponse struct {
	BrowserID string `json:"browserId"`
	Deleted   bool   `json:"deleted"`
}

// PageSummary represents a page item in GET /api/v1/browsers/pages.
type PageSummary struct {
	PageID     string `json:"pageId"`
	URL        string `json:"url"`
	NeedsHuman bool   `json:"needsHuman,omitempty"`
}

// Box represents a rectangle in viewport CSS px.
type Box struct {
	X      float64 `json:"x"`
	Y      float64 `json:"y"`
	Width  float64 `json:"width"`
	Height float64 `json:"height"`
}

// ListPagesResponse is the response from GET /api/v1/browsers/pages.
type ListPagesResponse struct {
	BrowserID string        `json:"browserId"`
	Pages     []PageSummary `json:"pages"`
}

// DialogInfo describes a browser dialog that was handled during an action.
type DialogInfo struct {
	Type         string `json:"type"`
	Message      string `json:"message"`
	DefaultValue string `json:"defaultValue,omitempty"`
	Action       string `json:"action"`
	Timestamp    int64  `json:"timestamp"`
}

// PageActionMeta holds page state metadata and optional snapshot returned after page actions.
type PageActionMeta struct {
	URL           string       `json:"url,omitempty"`
	Title         string       `json:"title,omitempty"`
	Navigated     bool         `json:"navigated,omitempty"`
	Snapshot      string       `json:"snapshot,omitempty"`
	SnapshotMode  string       `json:"snapshotMode,omitempty"`
	OpenedPageIDs []string     `json:"openedPageIds,omitempty"`
	Dialogs       []DialogInfo `json:"dialogs,omitempty"`
}

// CreatePageRequest is the payload for POST /api/v1/browsers/pages.
type CreatePageRequest struct {
	BrowserID string `json:"browserId"`
	PageURL   string `json:"pageUrl,omitempty"`
	Snapshot  string `json:"snapshot,omitempty"`
}

// CreatePageResponse is the parsed response from POST /api/v1/browsers/pages.
type CreatePageResponse struct {
	BrowserID string `json:"browserId"`
	PageID    string `json:"pageId,omitempty"`
	Message   string `json:"message,omitempty"`
	PageActionMeta
}

// PageDetail is the response from GET and PATCH /api/v1/browsers/pages/:id.
type PageDetail struct {
	BrowserID    string `json:"browserId"`
	PageID       string `json:"pageId"`
	URL          string `json:"url"`
	Title        string `json:"title"`
	Navigated    bool   `json:"navigated,omitempty"`
	Snapshot     string `json:"snapshot,omitempty"`
	SnapshotMode string `json:"snapshotMode,omitempty"`
}

// UpdatePageRequest is the payload for PATCH /api/v1/browsers/pages/:id.
type UpdatePageRequest struct {
	BrowserID string `json:"browserId"`
	PageURL   string `json:"pageUrl"`
	Snapshot  string `json:"snapshot,omitempty"`
}

// DeletePageResponse is the response from DELETE /api/v1/browsers/pages/:id.
type DeletePageResponse struct {
	BrowserID string `json:"browserId"`
	PageID    string `json:"pageId"`
	Deleted   bool   `json:"deleted"`
}

// PageSnapshotResponse is the response from GET /api/v1/browsers/pages/:id/snapshot.
type PageSnapshotResponse struct {
	BrowserID string `json:"browserId"`
	PageID    string `json:"pageId"`
	Snapshot  string `json:"snapshot"`
}

// ClickPageRequest is the payload for POST /api/v1/browsers/pages/:id/click.
type ClickPageRequest struct {
	BrowserID  string   `json:"browserId"`
	Ref        string   `json:"ref,omitempty"`
	X          *float64 `json:"x,omitempty"`
	Y          *float64 `json:"y,omitempty"`
	Button     string   `json:"button,omitempty"`
	ClickCount int      `json:"clickCount,omitempty"`
	Snapshot   string   `json:"snapshot,omitempty"`
}

// ClickPageResponse is the response from POST /api/v1/browsers/pages/:id/click.
type ClickPageResponse struct {
	BrowserID string  `json:"browserId"`
	PageID    string  `json:"pageId"`
	Clicked   bool    `json:"clicked"`
	Ref       string  `json:"ref,omitempty"`
	X         float64 `json:"x"`
	Y         float64 `json:"y"`
	PageActionMeta
}

// FillPageRequest is the payload for POST /api/v1/browsers/pages/:id/fill (single field).
type FillPageRequest struct {
	BrowserID string `json:"browserId"`
	Ref       string `json:"ref"`
	Value     string `json:"value"`
	Append    bool   `json:"append,omitempty"`
	Submit    bool   `json:"submit,omitempty"`
	Snapshot  string `json:"snapshot,omitempty"`
}

// FillPageResponse is the response from POST /api/v1/browsers/pages/:id/fill (single field).
type FillPageResponse struct {
	BrowserID string `json:"browserId"`
	PageID    string `json:"pageId"`
	Filled    bool   `json:"filled"`
	Ref       string `json:"ref"`
	Value     string `json:"value"`
	PageActionMeta
}

// FillField represents a single ref/value pair in a batch fill request.
type FillField struct {
	Ref   string `json:"ref"`
	Value string `json:"value"`
}

// FillFieldResult represents a single field outcome in a batch fill response.
type FillFieldResult struct {
	Filled bool   `json:"filled"`
	Ref    string `json:"ref"`
	Value  string `json:"value"`
}

// FillFieldsRequest is the payload for POST /api/v1/browsers/pages/:id/fill (batch mode).
type FillFieldsRequest struct {
	BrowserID string      `json:"browserId"`
	Fields    []FillField `json:"fields"`
	Snapshot  string      `json:"snapshot,omitempty"`
}

// FillFieldsResponse is the response from POST /api/v1/browsers/pages/:id/fill (batch mode).
type FillFieldsResponse struct {
	BrowserID string            `json:"browserId"`
	PageID    string            `json:"pageId"`
	Filled    bool              `json:"filled"`
	Results   []FillFieldResult `json:"results"`
	PageActionMeta
}

// ReloadPageRequest is the payload for POST /api/v1/browsers/pages/:id/reload.
type ReloadPageRequest struct {
	BrowserID string `json:"browserId"`
	Snapshot  string `json:"snapshot,omitempty"`
}

// ReloadPageResponse is the response from POST /api/v1/browsers/pages/:id/reload.
type ReloadPageResponse struct {
	BrowserID string `json:"browserId"`
	PageID    string `json:"pageId"`
	Reloaded  bool   `json:"reloaded"`
	PageActionMeta
}

// PageScrollInfoResponse is the response from GET /api/v1/browsers/pages/:id/scroll.
type PageScrollInfoResponse struct {
	BrowserID string  `json:"browserId"`
	PageID    string  `json:"pageId"`
	X         float64 `json:"x"`
	Y         float64 `json:"y"`
	MaxX      float64 `json:"maxX"`
	MaxY      float64 `json:"maxY"`
}

// ScrollPageRequest is the payload for POST /api/v1/browsers/pages/:id/scroll.
type ScrollPageRequest struct {
	BrowserID string  `json:"browserId"`
	Left      float64 `json:"left,omitempty"`
	Top       float64 `json:"top,omitempty"`
	Ref       string  `json:"ref,omitempty"`
	Snapshot  string  `json:"snapshot,omitempty"`
}

// ScrollPageResponse is the response from POST /api/v1/browsers/pages/:id/scroll.
type ScrollPageResponse struct {
	BrowserID string  `json:"browserId"`
	PageID    string  `json:"pageId"`
	X         float64 `json:"x"`
	Y         float64 `json:"y"`
	PageActionMeta
}

// ScreenshotPageRequest is the payload for POST /api/v1/browsers/pages/:id/screenshot.
type ScreenshotPageRequest struct {
	BrowserID string `json:"browserId"`
	Ref       string `json:"ref,omitempty"`
	Clip      *Box   `json:"clip,omitempty"`
	Padding   *int   `json:"padding,omitempty"`
	FullPage  bool   `json:"fullPage,omitempty"`
}

// ScreenshotPageResponse is the response from POST /api/v1/browsers/pages/:id/screenshot.
type ScreenshotPageResponse struct {
	BrowserID string `json:"browserId"`
	PageID    string `json:"pageId"`
	Ref       string `json:"ref,omitempty"`
	Path      string `json:"path"`
	Clip      *Box   `json:"clip,omitempty"`
}

// CaptchaPageRequest is the payload for POST /api/v1/browsers/pages/:id/captcha.
type CaptchaPageRequest struct {
	BrowserID string `json:"browserId"`
	Padding   *int   `json:"padding,omitempty"`
}

// CaptchaPageResponse is the response from POST /api/v1/browsers/pages/:id/captcha.
type CaptchaPageResponse struct {
	BrowserID string `json:"browserId"`
	PageID    string `json:"pageId"`
	Detected  bool   `json:"detected"`
	Kind      string `json:"kind,omitempty"`
	Box       *Box   `json:"box,omitempty"`
	Clip      *Box   `json:"clip,omitempty"`
	Path      string `json:"path,omitempty"`
	Src       string `json:"src,omitempty"`
	Title     string `json:"title,omitempty"`
}

// HandoffInfo describes an active human handoff on a page.
type HandoffInfo struct {
	BrowserID      string `json:"browserId"`
	PageID         string `json:"pageId"`
	Reason         string `json:"reason"`
	Message        string `json:"message,omitempty"`
	Box            *Box   `json:"box,omitempty"`
	ScreenshotPath string `json:"screenshotPath,omitempty"`
	CreatedAt      int64  `json:"createdAt"`
	TimeoutMs      int    `json:"timeoutMs"`
}

// GetHandoffResponse is the response from GET /api/v1/browsers/pages/:id/handoff.
type GetHandoffResponse struct {
	BrowserID string       `json:"browserId"`
	PageID    string       `json:"pageId"`
	Handoff   *HandoffInfo `json:"handoff"`
}

// HandoffPageRequest is the payload for POST /api/v1/browsers/pages/:id/handoff.
type HandoffPageRequest struct {
	BrowserID string `json:"browserId"`
	Reason    string `json:"reason,omitempty"`
	Message   string `json:"message,omitempty"`
	Ref       string `json:"ref,omitempty"`
	Captcha   bool   `json:"captcha,omitempty"`
	Timeout   int    `json:"timeout,omitempty"`
	Snapshot  string `json:"snapshot,omitempty"`
}

// HandoffPageResponse is the response from POST /api/v1/browsers/pages/:id/handoff.
type HandoffPageResponse struct {
	BrowserID      string `json:"browserId"`
	PageID         string `json:"pageId"`
	Resolved       bool   `json:"resolved"`
	Outcome        string `json:"outcome"`
	ElapsedMs      int64  `json:"elapsedMs"`
	Note           string `json:"note,omitempty"`
	ScreenshotPath string `json:"screenshotPath,omitempty"`
	PageActionMeta
}

// ResolveHandoffRequest is the payload for POST /api/v1/browsers/pages/:id/handoff/resolve.
type ResolveHandoffRequest struct {
	BrowserID string `json:"browserId"`
	Outcome   string `json:"outcome,omitempty"`
	Note      string `json:"note,omitempty"`
}

// ResolveHandoffResponse is the response from POST /api/v1/browsers/pages/:id/handoff/resolve.
type ResolveHandoffResponse struct {
	BrowserID string `json:"browserId"`
	PageID    string `json:"pageId"`
	Resolved  bool   `json:"resolved"`
	Outcome   string `json:"outcome"`
	Note      string `json:"note,omitempty"`
}

// WaitPageRequest is the payload for POST /api/v1/browsers/pages/:id/wait.
type WaitPageRequest struct {
	BrowserID string `json:"browserId"`
	URL       string `json:"url,omitempty"`
	Text      string `json:"text,omitempty"`
	TextGone  string `json:"textGone,omitempty"`
	Load      string `json:"load,omitempty"`
	Timeout   int    `json:"timeout,omitempty"`
	Snapshot  string `json:"snapshot,omitempty"`
}

// WaitPageResponse is the response from POST /api/v1/browsers/pages/:id/wait.
type WaitPageResponse struct {
	BrowserID string `json:"browserId"`
	PageID    string `json:"pageId"`
	Waited    bool   `json:"waited"`
	ElapsedMs int64  `json:"elapsedMs"`
	PageActionMeta
}

// PressPageRequest is the payload for POST /api/v1/browsers/pages/:id/press.
type PressPageRequest struct {
	BrowserID string `json:"browserId"`
	Key       string `json:"key"`
	Snapshot  string `json:"snapshot,omitempty"`
}

// PressPageResponse is the response from POST /api/v1/browsers/pages/:id/press.
type PressPageResponse struct {
	BrowserID string `json:"browserId"`
	PageID    string `json:"pageId"`
	Pressed   bool   `json:"pressed"`
	Key       string `json:"key"`
	PageActionMeta
}

// SelectPageRequest is the payload for POST /api/v1/browsers/pages/:id/select.
type SelectPageRequest struct {
	BrowserID string   `json:"browserId"`
	Ref       string   `json:"ref"`
	Values    []string `json:"values"`
	Snapshot  string   `json:"snapshot,omitempty"`
}

// SelectPageResponse is the response from POST /api/v1/browsers/pages/:id/select.
type SelectPageResponse struct {
	BrowserID string   `json:"browserId"`
	PageID    string   `json:"pageId"`
	Selected  bool     `json:"selected"`
	Ref       string   `json:"ref"`
	Values    []string `json:"values"`
	PageActionMeta
}

// UploadPageRequest is the payload for POST /api/v1/browsers/pages/:id/upload.
type UploadPageRequest struct {
	BrowserID string   `json:"browserId"`
	Ref       string   `json:"ref"`
	Files     []string `json:"files"`
	Snapshot  string   `json:"snapshot,omitempty"`
}

// UploadPageResponse is the response from POST /api/v1/browsers/pages/:id/upload.
type UploadPageResponse struct {
	BrowserID string   `json:"browserId"`
	PageID    string   `json:"pageId"`
	Uploaded  bool     `json:"uploaded"`
	Ref       string   `json:"ref"`
	Files     []string `json:"files"`
	PageActionMeta
}

// HoverPageRequest is the payload for POST /api/v1/browsers/pages/:id/hover.
type HoverPageRequest struct {
	BrowserID string `json:"browserId"`
	Ref       string `json:"ref"`
	Snapshot  string `json:"snapshot,omitempty"`
}

// HoverPageResponse is the response from POST /api/v1/browsers/pages/:id/hover.
type HoverPageResponse struct {
	BrowserID string  `json:"browserId"`
	PageID    string  `json:"pageId"`
	Hovered   bool    `json:"hovered"`
	Ref       string  `json:"ref"`
	X         float64 `json:"x,omitempty"`
	Y         float64 `json:"y,omitempty"`
	PageActionMeta
}

// HistoryNavRequest is the payload for POST /api/v1/browsers/pages/:id/back and /forward.
type HistoryNavRequest struct {
	BrowserID string `json:"browserId"`
	Snapshot  string `json:"snapshot,omitempty"`
}

// BackPageResponse is the response from POST /api/v1/browsers/pages/:id/back.
type BackPageResponse struct {
	BrowserID string `json:"browserId"`
	PageID    string `json:"pageId"`
	WentBack  bool   `json:"wentBack"`
	PageActionMeta
}

// ForwardPageResponse is the response from POST /api/v1/browsers/pages/:id/forward.
type ForwardPageResponse struct {
	BrowserID   string `json:"browserId"`
	PageID      string `json:"pageId"`
	WentForward bool   `json:"wentForward"`
	PageActionMeta
}

// EvalPageRequest is the payload for POST /api/v1/browsers/pages/:id/eval.
type EvalPageRequest struct {
	BrowserID  string `json:"browserId"`
	Expression string `json:"expression"`
}

// EvalPageResponse is the response from POST /api/v1/browsers/pages/:id/eval.
type EvalPageResponse struct {
	BrowserID string `json:"browserId"`
	PageID    string `json:"pageId"`
	Result    any    `json:"result"`
}

// DialogPolicyRequest is the payload for POST /api/v1/browsers/pages/:id/dialog.
type DialogPolicyRequest struct {
	BrowserID  string `json:"browserId"`
	Action     string `json:"action"`
	PromptText string `json:"promptText,omitempty"`
}

// DialogPolicyResponse is the response from POST /api/v1/browsers/pages/:id/dialog.
type DialogPolicyResponse struct {
	BrowserID  string `json:"browserId"`
	PageID     string `json:"pageId"`
	Action     string `json:"action"`
	PromptText string `json:"promptText,omitempty"`
}
