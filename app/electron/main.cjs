// Electron-এর window, permission, IPC এবং screenshot API import করি।
const { app, BrowserWindow, session, shell, ipcMain, desktopCapturer, screen } = require("electron");
// File path helper import করি।
const path = require("node:path");
// Safe desktop action engine import করি।
const { executeAction, stopAutomation, hasCommand } = require("./automation/engine.cjs");

// App-এর নাম সেট করি।
app.setName("Siya");
app.setAppUserModelId("com.ghsjulian.siya");

// Development server URL environment থেকে নিই।
const DEV_URL = process.env.SIYA_DEV_SERVER_URL;

// Screen capture-এর জন্য Electron-এর native desktop capture ব্যবহার করি।
async function captureScreen() {
  try {
    const sources = await desktopCapturer.getSources({
      types: ["screen"],
      thumbnailSize: { width: 1440, height: 900 },
    });

    // Primary screen না থাকলে error দেখাই।
    const screenSource = sources[0];
    if (!screenSource || screenSource.thumbnail.isEmpty()) {
      throw new Error("No screen image available. Allow screen sharing in the Wayland portal.");
    }

    // Screenshot PNG Base64 হিসেবে ফেরত দিই।
    const display = screen.getPrimaryDisplay();
    const imageSize = screenSource.thumbnail.getSize();
    return {
      ok: true,
      image: screenSource.thumbnail.toPNG().toString("base64"),
      width: imageSize.width,
      height: imageSize.height,
      actualWidth: display.size.width,
      actualHeight: display.size.height,
    };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Screen capture failed.",
    };
  }
}

// Electron window তৈরি করি।
function createWindow() {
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
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  // Window ready হলে দেখাই।
  window.once("ready-to-show", () => window.show());

  // External website default browser-এ খুলি।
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

// IPC handler শুধু এই application-এর trusted renderer-কে ব্যবহার করতে দিই।
function registerDesktopHandlers() {
  ipcMain.handle("siya:screen:capture", async (event) => {
    if (event.senderFrame !== event.sender.mainFrame) throw new Error("Untrusted frame.");
    return captureScreen();
  });

  ipcMain.handle("siya:automation:run", async (event, action) => {
    if (event.senderFrame !== event.sender.mainFrame) throw new Error("Untrusted frame.");
    return executeAction(action);
  });

  ipcMain.handle("siya:automation:stop", async (event) => {
    if (event.senderFrame !== event.sender.mainFrame) throw new Error("Untrusted frame.");
    return stopAutomation();
  });

  ipcMain.handle("siya:automation:status", async () => ({
    platform: process.platform,
    session: process.env.XDG_SESSION_TYPE || "unknown",
    ydotool: hasCommand("ydotool"),
  }));
}

// Microphone permission এবং desktop IPC setup করি।
app.whenReady().then(() => {
  session.defaultSession.setPermissionRequestHandler((_contents, permission, callback, details) => {
    const asksForAudio = Array.isArray(details.mediaTypes) && details.mediaTypes.includes("audio");
    callback(permission === "media" && asksForAudio);
  });

  registerDesktopHandlers();
  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

// সব window বন্ধ হলে app বন্ধ করি।
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
