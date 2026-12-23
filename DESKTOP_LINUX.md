# Siya Desktop for Linux

Siya uses Electron to package the existing React + Vite interface as a Linux desktop application. The Node.js voice-processing backend is NOT bundled: it remains a separate service and the desktop client connects to it over WebSocket.

## Requirements

- Linux x64 (Ubuntu/Debian recommended for the current .deb target)
- Node.js 22.12 or newer
- npm
- Internet access for the first dependency install and Electron download

## Install dependencies

From the repository root:

    cd app
    npm install

The first npm run build:linux also runs npm install automatically, so this step is optional.

## Run the desktop app in development

From the repository root:

    npm run dev:electron

This starts Vite on 127.0.0.1:5000 and opens the Electron window. Keep the voice backend running separately.

## Configure the backend URL

For local development, the existing default is:

    ws://localhost:3000/ws/assistant

Before making a production desktop build, copy app/.env.production.example to app/.env.production and set:

- VITE_SOCKET_URL to your deployed secure WebSocket endpoint, for example wss://api.example.com/ws/assistant.
- VITE_ASSISTANT_TOKEN to the token expected by the current backend.

Vite embeds these values into the frontend at build time. Do not commit .env.production.

Security note: a shared token embedded in a desktop application is extractable. The current token mechanism is suitable only as a transitional setup; production should move to per-user authentication or short-lived session tokens.

## Build the Debian package

From the repository root:

    npm run build:linux

The command installs the app dependencies, runs the TypeScript/Vite production build, then packages the Linux x64 Debian installer with electron-builder.

Output:

    app/release/Siya-1.0.0-amd64.deb

Install it:

    sudo apt install ./app/release/Siya-1.0.0-amd64.deb

Launch Siya from the application menu, or run:

    siya

## Notes

- The .deb contains the Electron runtime and built React frontend, not the backend server or Gemini/Cartesia credentials.
- The backend must be reachable at the configured WebSocket URL when Siya starts.
- Build on Linux for the .deb target. The current command creates an x64 package; ARM64 can be built with cd app && npm run build:linux:arm64.
- Microphone permission is granted only to the packaged Siya renderer (and the local Vite origin during development). Linux desktop privacy settings may still affect microphone access.

## Desktop actions

Siya Desktop includes a small, allowlisted Linux action set:

- Open Desktop, Downloads, Documents, or Home in the default file manager.
- Create a `.txt` file on Desktop and open it with the default text editor.
- Create a new Desktop folder and open it.
- Open an HTTP/HTTPS website in the default browser.
- Launch an installed calculator (GNOME Calculator, KCalc, Galculator, or xcalc).

Say or type commands such as:

- "Open my Desktop folder"
- "Create hello.txt file and write Hello World"
- "Create a folder named Projects"
- "Open calculator"
- "Open example.com"

Only recognized phrases are run as desktop actions. Other requests continue to Gemini normally. File/folder names are validated, existing files are never overwritten, and arbitrary terminal commands are not accepted. The app displays the OS error if an action fails.

## Simple Electron structure

- `app/electron/main.cjs`: creates the app window and registers desktop actions.
- `app/electron/preload.cjs`: exposes one small, safe API to React.
- `app/electron/desktop/tasks.cjs`: performs the five allowlisted desktop tasks.
- `app/src/desktop/command-parser.ts`: recognizes supported English/Banglish/Bengali command patterns.
- `app/src/types/desktop.d.ts`: TypeScript types for the preload API.
- `app/build/icon.svg`: Siya application icon used by electron-builder.

Flow: voice/text transcript -> command parser -> preload API -> IPC -> Electron main process -> Linux application/file manager. The task result or error is shown in the Siya window.


## GUI automation engine

The extensible engine lives in `app/electron/automation/engine.cjs`.

Current commands include:
- Open Chromium, Chrome, Firefox, Files, Terminal, Calculator, or Editor (the selected program must be installed).
- Open YouTube or another HTTP/HTTPS URL in the default browser.
- Move the pointer using screen coordinates, click/double-click/right-click, scroll, type text, select all, press Enter/Tab/Escape, use common shortcuts, and close the active window.
- Delete a regular file inside the user's Home folder only after a native confirmation dialog.
- Install an APT package only after a native confirmation dialog and PolicyKit authorization.

The current mouse and keyboard adapter uses `xdotool` and requires an X11/Xorg session. The Debian package declares `xdotool` as a dependency. Check the current session with `echo $XDG_SESSION_TYPE`. On Wayland, global input injection is intentionally blocked and the engine reports the limitation instead of pretending automation succeeded. Sign in to an Ubuntu on Xorg session for this first version; a dedicated Wayland portal/helper adapter can be added later.

To add an application, add its fixed executable name to the `APPS` map in `app/electron/automation/engine.cjs`. To add an operation, add a validated case to `execute()`, then add its TypeScript type and natural-language phrase in `app/src/desktop/automation-parser.ts`. Never pass arbitrary shell strings from Gemini to Electron.

Example GUI commands:
- "Open Chromium browser" or "Open YouTube"
- "Move cursor to 500,300", then "Click" or "Double click"
- "Select text from 100,200 to 400,200"
- "Type hello world", "Press Enter", "Select all", "Copy", "Paste", "Scroll down"
- "Close window"
- "Delete file report.txt" (native confirmation required)
- "Install package vlc" (native confirmation and PolicyKit authorization required)

Voice controls:
- "Stop" cancels current speech and the active automation task; the microphone stays on.
- "Chup thako" / "Be quiet" mutes Siya's speaker while the microphone remains active.
- "Siya kotha bolo" / "Unmute Siya" restores voice output.
- The existing voice activity detector checks in after 10 seconds of silence. It does not turn the microphone off.

## Wayland GUI and visual automation

For Ubuntu Wayland setup, ydotool daemon permissions, screen-sharing consent, and example visual commands, read `app/electron/automation/WAYLAND_SETUP.md`.

The visual engine captures the current screen through the OS portal, sends the image and task to the configured Gemini backend, validates the returned mouse/keyboard plan, executes it, and asks Gemini to verify the result with a second screenshot. Screen images are sent to your configured backend for analysis.

### Remote WebSocket origin

The backend accepts the packaged Electron `file://` / opaque `null` origins (the assistant token is still required). For a browser-hosted frontend, add its exact origin to the backend `.env.production` as `ALLOWED_ORIGINS=https://your-frontend.example.com`. Separate multiple origins with commas, then redeploy the backend.


## Wayland visual computer use (experimental)

The screenshot-based task mode is available in the Electron desktop app:

1. Open the chat panel and select **Computer task**.
2. Describe one desktop task in plain language.
3. Siya asks the local Electron main process for a screen image.
4. The backend sends the image and task to Gemini and receives one structured action.
5. Electron validates the action against a small allowlist and executes it.
6. Siya captures a new screenshot and repeats, up to 12 actions per task.

### Wayland requirements

- Electron uses `desktopCapturer` to request screen capture. Your desktop portal may show a screen-sharing permission dialog; choose the screen/window you want Siya to see.
- Mouse and keyboard injection uses `ydotool` and its `ydotoold` daemon. Install the package with `sudo apt install ydotool`, then configure and start the daemon according to your distribution's package instructions.
- The daemon needs access to `/dev/uinput`. Do not make the socket world-writable or grant broad device permissions. If your distribution does not provide a ready service, configure a dedicated restricted system service.
- Check availability with `ydotool --help` and `ydotoold --help`. Siya reports a clear error if the client or daemon is unavailable.

### Backend configuration

Set the existing `GEMINI_API_KEY`, `MODEL`, and `ASSISTANT_TOKEN` values in the backend environment. In `app/.env.local` (or the appropriate Vite environment file), set `VITE_ASSISTANT_TOKEN` to the same token. The visual HTTP endpoint is derived from `VITE_WS_URL`; optionally set `VITE_VISUAL_API_URL` to the backend HTTP base URL.

### Safety and limitations

- The model receives a screenshot for every planning step. This is not a continuous video stream and is not the same implementation as Skydive.
- A task is limited to 12 actions to avoid runaway loops.
- Electron accepts only fixed action types and fixed application names. Arbitrary shell commands are never executed from Gemini output.
- Destructive or sensitive actions must be confirmed in the app. Screen content is treated as untrusted input.
- Screen images are sent to the configured Gemini backend for analysis. Avoid using the feature on screens containing secrets or private information.
- Wayland compositor policies and device permissions vary by distribution. This first version needs local testing on the target Ubuntu setup; screenshot capture may require portal approval and input may require daemon setup.
