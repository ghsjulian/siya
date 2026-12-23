# Siya Electron desktop folder

This folder contains only the Electron-side desktop code.

- `main.cjs`: starts the window and connects the preload bridge.
- `preload.cjs`: exposes the safe `window.siyaDesktop.runTask()` API.
- `desktop/tasks.cjs`: runs the allowlisted Linux tasks.

React cannot use Node.js directly. It sends a typed task through preload; the main process checks the sender and validates names/URLs before touching the operating system.

No general terminal-command execution is exposed to Gemini or the React page.
