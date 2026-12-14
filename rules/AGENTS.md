When the user asks to launch, inspect, or automate pages in the virtual / agentic browser (`agentic_browser`, `agb`, `ab.exe`, or `http://localhost:3777`), read and follow the `agentic-browser` skill (`skills/agentic-browser/SKILL.md`).

- For installed Google Chrome with the dedicated Windows profile, use `scripts/Start-AgentChrome.ps1` and use its returned base URL for CLI commands and Live View. For virtual browsers, check `http://127.0.0.1:3777/api/v1/health` before starting `dist/index.js` as a background daemon (`IsDaemon: true`).
- Use the `ab` (`ab.exe` / `agb`) CLI (added to User `PATH` by `scripts/install-plugin.ps1`) for browser/page operations (`browsers`, `pages`, `snapshot`, `screenshot`, `click`, `fill`, `scroll`) instead of raw `curl` calls to `/api/v1/...`.
- Provide the live UI URL for the active server to the user after starting it.
