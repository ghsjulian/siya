// Electron window এবং microphone permission API import করি।
const { app, BrowserWindow, session, shell } = require("electron");
// File path helper import করি।
const path = require("node:path");

// App-er নাম সেট করি।
app.setName("Siya");
app.setAppUserModelId("com.ghsjulian.siya");

// Development server URL environment থেকে নিই।
const DEV_URL = process.env.SIYA_DEV_SERVER_URL;

// Electron window তৈরি করি।
function createWindow() {
  // Main application window বানাই।
  const window = new BrowserWindow({
    width: 1100,
    height: 800,
    minWidth: 700,
    minHeight: 600,
    show: false,
    title: "Siya",
    autoHideMenuBar: true,
    backgroundColor: "#09090f",
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  // Window ready হলে দেখাই।
  window.once("ready-to-show", () => window.show());

  // External website নতুন Electron window-তে না খুলে browser-এ খুলি।
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https://") || url.startsWith("http://")) void shell.openExternal(url);
    return { action: "deny" };
  });

  // App-এর বাইরে navigation বন্ধ করি।
  window.webContents.on("will-navigate", (event, url) => {
    if (DEV_URL && url.startsWith(DEV_URL)) return;
    if (url.startsWith("file:")) return;
    event.preventDefault();
    if (url.startsWith("https://") || url.startsWith("http://")) void shell.openExternal(url);
  });

  // Development-এ Vite, production-এ built React app খুলি।
  if (DEV_URL) void window.loadURL(DEV_URL);
  else void window.loadFile(path.join(__dirname, "../dist/index.html"));
}

// Microphone permission handler সেট করি।
app.whenReady().then(() => {
  // Siya app-কে microphone access দিই।
  session.defaultSession.setPermissionRequestHandler((_contents, permission, callback, details) => {
    const asksForAudio = Array.isArray(details.mediaTypes) && details.mediaTypes.includes("audio");
    callback(permission === "media" && asksForAudio);
  });

  // Main window চালু করি।
  createWindow();

  // macOS-এ Dock icon click করলে window আবার খুলি।
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

// সব window বন্ধ হলে app বন্ধ করি।
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
