// Electron-এর নিরাপদ IPC API React-এর কাছে প্রকাশ করি।
const { contextBridge, ipcRenderer } = require("electron");

// Renderer সরাসরি Node.js বা operating system access পাবে না।
contextBridge.exposeInMainWorld("siyaDesktop", {
  // Desktop screenshot নিয়ে Base64 image ফেরত দেয়।
  captureScreen: () => ipcRenderer.invoke("siya:screen:capture"),

  // যাচাই করা mouse, keyboard ও application action চালায়।
  runAction: (action) => ipcRenderer.invoke("siya:automation:run", action),

  // Automation বন্ধ করার জন্য।
  stop: () => ipcRenderer.invoke("siya:automation:stop"),

  // Operating system ও automation support-এর অবস্থা জানায়।
  getStatus: () => ipcRenderer.invoke("siya:automation:status"),
});
