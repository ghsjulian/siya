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
