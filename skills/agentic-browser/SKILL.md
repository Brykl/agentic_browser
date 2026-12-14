---
name: agentic-browser
description: Control browser sessions with the `ab.exe` (`agb`) CLI and live browser UI. Supports virtual browsers and installed Google Chrome with a dedicated persistent profile. Use to open or test pages, inspect accessibility snapshots, take screenshots, or interact with pages.
---

# Agentic Browser (API + UI + CLI)

Control virtual browser sessions (**Camoufox** anti-detect Firefox and **Puppeteer** Chromium) with a live web UI (`http://localhost:3777`) using the bundled Go CLI.

## Locating Plugin Files

Relative to this `SKILL.md` (`skills/agentic-browser/SKILL.md`), the plugin root is `../..`:
- Server entrypoint: `<plugin_root>/dist/index.js`
- Built UI assets: `<plugin_root>/ui/dist/` (served automatically by the server)
- CLI binary: `ab` (`<plugin_root>/bin/ab.exe` on Windows — added to the Windows User `PATH` by `scripts/install-plugin.ps1`)

On Windows PowerShell, prefer invoking `ab` directly from `PATH`. If `ab` is not yet resolved in an older shell session, fall back to the explicit binary path:
- Installed plugin path: `C:\Users\<user>\.gemini\config\plugins\agent-browser-plugin\` (`<plugin_root>\dist\index.js` and `<plugin_root>\bin\ab.exe`)
- Fallback inside source repo: `./dist/index.js` and `./bin/ab.exe`

## Step 1: Ensure API + UI Server Is Running

### Installed Google Chrome on Windows

When the user asks for real Chrome or the dedicated Chrome profile, run `scripts/Start-AgentChrome.ps1` from the plugin root. If a fresh profile is needed, run `scripts/New-AgentChromeProfile.ps1 -NoOpen` first. For manual sign-in setup, run `scripts/New-AgentChromeProfile.ps1` and let the user sign in and close the setup window.

```powershell
$env:AGENTIC_BROWSER_URL = & '<plugin_root>\scripts\Start-AgentChrome.ps1'
ab pages list --json
```

Set `AGENTIC_BROWSER_URL=http://127.0.0.1:3778` in each new shell used for `ab` calls. The launcher prints the base URL and starts or reuses the single Chrome session and its dedicated profile. Use that session for page operations. Share its live UI at `http://127.0.0.1:3778` when the user needs to watch or interact.

### Virtual browsers

Check health first before starting a duplicate process:

```powershell
curl.exe -sS http://127.0.0.1:3777/api/v1/health
```

Check that both `ok` and `ready` are `true`.

If the server is not running:
1. Start `node "<plugin_root>\dist\index.js"` with `run_command` and `IsDaemon: true` (never block on a foreground server).
   - Optional env vars: `PORT` (default `3777`), `HOST` (default `127.0.0.1`), `BROWSER_ENGINE=camoufox|puppeteer` (default `camoufox`), `AGENTIC_BROWSER_HEADLESS=true|false`, `AGENTIC_BROWSER_HUMANIZE=true|false` (default `false`), `AGENTIC_BROWSER_DEFAULT_URL`.
2. Re-check `http://127.0.0.1:3777/api/v1/health` until it returns `{"ok":true}`.
3. Share the live UI URL `http://localhost:3777` with the user so they can watch and interact with the live browser canvas (mouse, wheel, keyboard, paste, tab switching, and automatic viewport resize).

If `dist/index.js` is missing in the source repo, build it first (`pnpm run build`); if `bin/ab.exe` is missing, build it with `go build -o ./bin/ab.exe ./cli`.

## Step 2: Select Browser and Page Target

The server automatically creates a default browser and page on startup.

Persistent CLI state (`state.json`, `use`, `status`) is disabled. For `ab` read/action commands (`pages list`, `pages create`, `pages update`, `pages snapshot`, `pages click`, `pages fill`, `pages wait`, `pages screenshot`, `pages captcha`, `pages handoff`, `pages scroll`, `pages reload`), the CLI **automatically queries `GET /api/v1/browsers`** and selects the sole active (or default) browser and page when IDs are not passed explicitly. You can jump straight to Step 3 when working with the default session/tab.

When working with multiple sessions/tabs, pass `--browser-id <id>` and `[page-id]` explicitly (or set `AGB_BROWSER_ID` / `AGB_PAGE_ID`). Note: destructive `browsers delete` and `pages delete` never auto-select and always require an explicit ID (or env var):

```powershell
# List browsers (use --json for structured parsing)
ab browsers list --json

# Create or delete a browser session (optionally choosing engine/humanize)
ab browsers create --owner-id agent
ab browsers create --owner-id agent --engine camoufox --humanize
ab browsers create --owner-id agent --engine puppeteer --humanize=false
ab browsers delete <browser-id>

# List pages in a browser, or open a new page
ab pages list --json
ab pages list --browser-id <browser-id> --json
ab pages create --url "https://example.com"
```

You can also override defaults via `AGB_BROWSER_ID`, `AGB_PAGE_ID`, and `AGENTIC_BROWSER_URL` (defaults to `http://localhost:3777`).

## Step 3: Inspect and Interact via CLI

All page actions (`click`, `fill`, `wait`, `update`, `reload`, `scroll`, `create`) immediately return the resulting `url`, `title`, and `navigated` status. After `click`, the driver briefly checks whether navigation started (~250ms) and waits for `domcontentloaded` before returning. Pass `--snapshot` (compact), `--diff` (line-level diff against the previous snapshot, automatically falling back to compact on navigation or large changes), or `--full-snapshot` to get the updated accessibility tree in the same call instead of running separate `get` and `snapshot` commands:

```powershell
# 1. Capture compact accessibility tree with [ref=eN] IDs (or --full for the raw uncompacted tree)
ab pages snapshot
ab pages snapshot --full

# Save a numbered PNG screenshot to screenshots/ (full viewport, full scrollable page, single element ref, or explicit clip)
ab pages screenshot
ab pages screenshot --full-page
ab pages screenshot --ref e42 --padding 8
ab pages screenshot --clip 100,150,300,400

# Detect a visible captcha (reCAPTCHA / hCaptcha / Turnstile) and save a cropped screenshot of just the widget
ab pages captcha
ab pages captcha --padding 8

# 2. Act using ref IDs from the latest snapshot (or viewport/clip coordinates via --at / --offset)
ab pages click --ref e5 --snapshot
ab pages click --ref e5 --double --diff
ab pages click --ref e5 --button right --diff
ab pages click --at 420,380 --diff
ab pages click --at 65,90 --offset 120,80 --diff
ab pages hover --ref e5 --diff
ab pages fill --ref e8 --value "search query" --submit --diff
ab pages fill --ref e8 --value " more text" --append
# Fill multiple form fields in a single request (prefer this over repeated fill calls)
ab pages fill -f e8="user@example.com" -f e9="secret" --diff
ab pages fill --fields-json '[{"ref":"e8","value":"line1\nline2"}]'
ab pages press --key Enter --diff
ab pages press --key "Control+Enter" --diff
ab pages select --ref e12 --value "us" --diff
ab pages upload --ref e15 --file "./report.pdf" --diff
ab pages scroll --top 500 --diff
ab pages scroll --ref e20 --top 400 --diff
ab pages scroll-info
ab pages dialog --action accept --text "confirmed"
ab pages eval --expr "document.title"

# 3. Wait for async navigation, redirects, load state, visible text, or disappearing text
ab pages wait --url "/dashboard" --timeout 15s --snapshot
ab pages wait --text "Order confirmed" --load networkidle --diff
ab pages wait --text-gone "Loading..." --diff
ab pages wait --load domcontentloaded

# 4. Navigate, reload, or move in history (with immediate snapshot)
ab pages update --url "https://example.com/next" --snapshot
ab pages back --snapshot
ab pages forward --snapshot
ab pages reload --snapshot

# 5. Human-in-the-loop handoff (e.g. when blocked by a CAPTCHA or 2FA prompt)
ab pages handoff --captcha --reason "captcha" --message "Please solve the captcha in the live UI" --timeout 5m --diff
ab pages handoff --ref e42 --reason "verification" --diff
```

## Handling CAPTCHAs & Human Handoff

Never attempt to solve or bypass CAPTCHAs automatically. When a page displays a CAPTCHA (reCAPTCHA, hCaptcha, Cloudflare Turnstile) or human-verification step:
1. Run `ab pages captcha` (or `ab pages screenshot --ref <ref>`) to save a cropped screenshot of just the challenge widget.
2. Share the cropped screenshot and the live UI URL (`http://localhost:3777`) with the user.
3. Run `ab pages handoff --captcha --reason "captcha" --diff` to highlight the widget in the Live Web UI, display the handoff banner (**Done** / **Cancel** + optional note), and wait until the user completes it and clicks **Done**.

**Important rules:**
- Element `[ref]` mappings are cleared on page navigation (`framenavigated`). Prefer passing `--snapshot` or `--diff` directly on `click`, `fill`, `wait`, `update`, `reload`, `scroll`, or `create` to avoid separate `pages get` + `pages snapshot` round-trips.
- For SPA transitions, redirects, or async loading spinners after a click, use `ab pages wait` (`--url` supports substring, `*` glob, or `/regex/`; `--text` waits for visible text; `--load` accepts `domcontentloaded`, `load`, or `networkidle`) instead of polling `pages snapshot` in a loop.
- When filling multi-field forms, pass multiple `-f ref=value` flags (or `--fields-json`) to `ab pages fill` so all fields are filled in one API call.
- Prefer `--json` when you need IDs or structured output.
- Clean up extra tabs or browsers when done with `ab pages delete <page-id>` or `ab browsers delete <browser-id>`.
