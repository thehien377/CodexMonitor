# Codex Plan Limits

See how much of your Codex plan is left in the bottom-left corner of VS Code. For example, `Codex 5h 82% · 7d 64% left` means 82% remains in the 5-hour window and 64% remains in the weekly window.

- Hover to see local reset times, your ChatGPT plan, and any additional limits Codex reports.
- Click the status bar item or run **Codex Monitor: Refresh Plan Limits** to refresh on demand. Limits refresh automatically every two minutes.

## Setup

Install the VSIX using **Extensions: Install from VSIX…** in the Command Palette. Sign in to Codex with the ChatGPT account you want to monitor.

Codex Monitor uses the official VS Code extension's bundled Codex executable when available and checks `PATH` otherwise. If VS Code cannot find Codex, set **Codex Monitor: Executable Path** in User Settings to the absolute path of the executable (`codex.exe` on Windows).

The status bar reads your account limits through the [Codex app-server API](https://learn.chatgpt.com/docs/app-server#6-rate-limits-chatgpt).
