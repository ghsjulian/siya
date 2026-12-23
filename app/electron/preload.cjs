const { contextBridge, ipcRenderer } = require('electron'); // Secure bridge + IPC

// React-ke sudhu nirdishto API dei; raw Node.js access dei na.
contextBridge.exposeInMainWorld('siyaDesktop', Object.freeze({
  isDesktop: true,
  platform: process.platform,
  electronVersion: process.versions.electron,

  // Existing desktop task API.
  runTask: (command) => ipcRenderer.invoke('siya:desktop-task', command),

  // GUI automation: open app, move pointer, click, type, key, scroll.
  automate: (action) => ipcRenderer.invoke('siya:automation', action),

  // Stop current automation operation.
  stopAutomation: () => ipcRenderer.invoke('siya:automation-stop'),

  // Capture the screen only after the operating system grants permission.
  captureScreen: () => ipcRenderer.invoke('siya:screen-capture')
}));
