const { contextBridge, ipcRenderer } = require('electron'); // Secure bridge + IPC

// React-ke sudhu ei choto API gulo dekhai; Node.js access dei na.
contextBridge.exposeInMainWorld('siyaDesktop', Object.freeze({
  isDesktop: true, // React bujhbe eta desktop app
  platform: process.platform, // Linux/Windows/macOS
  electronVersion: process.versions.electron, // Electron version

  // React task pathabe; Main Process kaj kore result ferot dibe.
  runTask: (command) => ipcRenderer.invoke('siya:desktop-task', command)
}));
