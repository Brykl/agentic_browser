# Agentic Browser (`agent-browser-plugin`)

Multi-engine virtual browser (**Camoufox** anti-detect Firefox + **Puppeteer** Chromium) with a live Web UI, REST/WebSocket/MCP API, and a Go CLI (`ab.exe` / `agb`), packaged as a plugin for **Google Antigravity**.

## Architecture

- **API + Static UI (`api/`)**: Fastify server (`http://127.0.0.1:3777`) managing Camoufox and Puppeteer sessions via a pluggable `BrowserEngine` architecture, compact & full accessibility snapshots (`[ref=eN]`), numbered PNG screenshots (`screenshots/`), page actions, push-based binary JPEG screencast + interactive input WebSocket (`/api/v1/ws`), and serving the built React UI (`ui/dist/`).
- **Web UI (`ui/`)**: React + Vite interactive live browser viewer (tab switcher, URL bar, binary `createImageBitmap` frame stream, live mouse/wheel/keyboard/paste input including non-US layouts, and automatic viewport resize).
- **CLI (`cli/`, prebuilt at `bin/ab.exe`)**: Go binary (`windows/amd64` prebuilt in git) for controlling browsers and pages (`browsers`, `pages`, `snapshot`, `screenshot`, `click`, `fill`, `wait`, `scroll`). Persistent CLI state (`state.json`, `use`, `status`) is currently disabled; read/action commands automatically query `GET /api/v1/browsers` to select the sole active (or default) browser and page unless `--browser-id` / `<page-id>` or `AGB_BROWSER_ID` / `AGB_PAGE_ID` is provided, while destructive `delete` commands always require an explicit ID (or env var).
- **Antigravity Plugin (`plugin.json`, `skills/`, `rules/`)**: Teaches Antigravity agents how to start the API/UI server and control the virtual browser via the CLI.

---

## Installation & Adding to Antigravity

### Prerequisites (Windows)

- **Git**
- **Node.js** `>= 24`
- **pnpm** `12.18.0` (e.g. via `corepack enable`)
- **Google Antigravity** (`agy` CLI available in `PATH`)
- *(Only if modifying `cli/`)* **Go** `1.27.1+` — not required on a new PC because `bin/ab.exe` is tracked in git.

### Quick Setup after `git clone`

```powershell
git clone https://github.com/Brykl/agentic_browser.git
cd agentic_browser
pnpm install
pnpm run install:plugin
```

That's it:
- `pnpm install` installs Node dependencies. To use the `puppeteer` engine with its managed browser, run `pnpm exec puppeteer browsers install chrome` once.
- `pnpm run install:plugin` runs [scripts/install-plugin.ps1](scripts/install-plugin.ps1), which builds the API (`dist/`) and UI (`ui/dist/`), copies `plugin.json`, `assets/`, `bin/ab.exe`, `rules/`, `skills/`, `dist/`, and `ui/dist/` into `%USERPROFILE%\.gemini\config\plugins\agent-browser-plugin\`, links `node_modules` via a directory junction (so keep the cloned `agentic_browser` folder on disk), and adds `<TargetDir>\bin` to the Windows User `PATH` (idempotently) as well as the current PowerShell session so `ab` (`ab.exe`) can be run from any directory.

### Install into OpenAI Codex

```powershell
pnpm run install:plugin:codex
```

Stages the plugin in `%USERPROFILE%\.codex\local-marketplace`, registers it as the `agentic-browser-local` marketplace, and installs `agent-browser-plugin@agentic-browser-local` via `codex plugin add`. Restart Codex afterwards. Re-run it to update.

## Use installed Google Chrome on Windows

With Google Chrome already installed, run these commands from the repository or the installed plugin directory.

```powershell
# One-time setup. Sign in to the sites you need, then close the setup window.
.\scripts\New-AgentChromeProfile.ps1

# Start or reuse the server and target it with ab in this PowerShell session.
$env:AGENTIC_BROWSER_URL = & .\scripts\Start-AgentChrome.ps1
ab pages create --url 'https://example.com' --snapshot
```

From source, run `pnpm install` and `pnpm run build` first. `New-AgentChromeProfile.ps1 -NoOpen` prepares the profile without opening the setup window. For a nonstandard Chrome installation, pass `-ChromePath` to the setup script.

The Chrome server uses `http://127.0.0.1:3778` and opens a visible window with the persistent profile at `%LOCALAPPDATA%\AgenticBrowser\Chrome\agent`. It accepts one Chrome session and launches it over a private DevTools pipe, so Chrome does not ask you to approve attachment to your existing browser. You can set site permissions in the dedicated profile. Use `ab pages` or connect to the server's MCP endpoint at `/api/v1/mcp`. The profile boundary applies to the plugin's browser session. An agent with shell access runs with the permissions of its Windows account.

## Verify in Antigravity

```powershell
agy plugin validate "$env:USERPROFILE\.gemini\config\plugins\agent-browser-plugin" --strict
agy plugin list
```

Discovered plugins are enabled by default. If it shows as disabled, enable it via CLI (`agy plugin enable agent-browser-plugin`) or in the Antigravity UI (**Customizations > Plugins > Browser for agent**).

Once enabled, the `agentic-browser` skill and `rules/AGENTS.md` are active automatically. You can ask the AI:
- *"Start the virtual browser UI & API and open https://example.com"*
- *"Take an accessibility snapshot of the active virtual browser page"*

---

## Local Testing & Development

```powershell
# Start the unified API + UI server directly (http://localhost:3777)
pnpm run start

# Test the prebuilt CLI in another terminal (`ab` is on User PATH after `pnpm run install:plugin`, or use `.\bin\ab.exe` from the repo)
ab browsers list --json
ab pages create --url "https://example.com" --snapshot
ab pages fill -f e8="user@example.com" -f e9="secret" --diff
ab pages click --ref e10 --snapshot
ab pages wait --url "/dashboard" --text "Welcome" --timeout 15s --diff
ab pages screenshot
ab pages screenshot --ref e10 --padding 8
ab pages captcha
ab pages handoff --captcha --reason "captcha" --diff
ab pages click --at 420,380 --diff
```

### Updating after code changes

- After editing `api/`, `ui/`, `skills/`, or `rules/`:
  ```powershell
  pnpm run install:plugin
  ```
- After editing Go code in `cli/`, rebuild `bin/ab.exe` before committing and syncing:
  ```powershell
  go build -o ./bin/ab.exe ./cli   # or: task cli:build
  pnpm run install:plugin
  ```

---

## Environment Variables

| Variable | Default | Description |
| :--- | :--- | :--- |
| `PORT` | `3777` (`3778` in Chrome mode) | HTTP/WS port for the Fastify API + UI server |
| `HOST` | `127.0.0.1` | Bind address for the server |
| `BROWSER_ENGINE` | `camoufox` | Default engine (`camoufox`, `puppeteer`, or `chrome`). In `chrome` mode the server only registers the dedicated Chrome instance. |
| `AGENTIC_BROWSER_HEADLESS` | `true` | Set to `false` or `0` to launch visible Chrome windows |
| `AGENTIC_BROWSER_DEFAULT_URL` | *(blank)* | Optional initial URL opened in the default page on server startup |
| `AGENTIC_BROWSER_UI_DIR` | *(auto)* | Override path to built `ui/dist` static files |
| `AGENTIC_BROWSER_URL` | `http://localhost:3777` | API base URL used by `ab.exe` (recommended over `--url` when running `pages create`/`update`/`wait`) |
| `AGB_BROWSER_ID` | *(auto-selected)* | Default browser ID for CLI commands (overridden by `--browser-id`) |
| `AGB_PAGE_ID` | *(auto-selected)* | Default page ID for CLI commands (overridden by `<page-id>`) |
