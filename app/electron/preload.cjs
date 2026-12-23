const { contextBridge } = require('electron')

// Keep Node.js and Electron internals out of the React renderer.
// Add narrowly-scoped IPC methods here when desktop features are implemented.
contextBridge.exposeInMainWorld('siyaDesktop', Object.freeze({
  isDesktop: true,
  platform: process.platform,
  electronVersion: process.versions.electron
}))
