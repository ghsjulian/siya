const { app, BrowserWindow, session, shell } = require('electron')
const path = require('node:path')
const { fileURLToPath } = require('node:url') // file:// URL theke safe path
const registerDesktopTasks = require('./desktop/tasks.cjs') // Desktop task handler
const registerAutomation = require('./automation/engine.cjs') // Human-like mouse and keyboard automation
const registerScreenCapture = require('./screen/capture.cjs') // Wayland/X11 screen capture

const APP_NAME = 'Siya'
const DEV_SERVER_URL = process.env.SIYA_DEV_SERVER_URL

app.setName(APP_NAME)
app.setAppUserModelId('com.ghsjulian.siya')

let mainWindow = null

function isTrustedAppUrl(rawUrl) {
  try {
    const url = new URL(rawUrl)

    if (url.protocol === 'file:') {
      const currentFile = path.resolve(fileURLToPath(url)) // Je file load hoyeche
      const trustedFile = path.resolve(__dirname, '../dist/index.html') // Siya'r nijer UI
      return currentFile === trustedFile // Onno local file ke trusted dhori na
    }

    return DEV_SERVER_URL && url.origin === new URL(DEV_SERVER_URL).origin
  } catch {
    return false
  }
}

function configureMediaPermissions() {
  const defaultSession = session.defaultSession

  // The renderer may request microphone access, but only from Siya itself.
  defaultSession.setPermissionRequestHandler(
    (webContents, permission, callback, details) => {
      const isSiya = isTrustedAppUrl(details.requestingUrl || webContents.getURL())
      const requestsAudio = Array.isArray(details.mediaTypes)
        ? details.mediaTypes.includes('audio')
        : false

      callback(permission === 'media' && isSiya && requestsAudio)
    }
  )

  defaultSession.setPermissionCheckHandler(
    (webContents, permission, _requestingOrigin) => {
      // file:// pages can have an opaque origin; validate the actual WebContents URL.
      return permission === 'media' && isTrustedAppUrl(webContents?.getURL() || '')
    }
  )
}

// Siya'r window samne thakle screenshot e shudhu Siya ke dekhe, ar type/click Siya'r vitorei jay.
// Tai screen dekha ba control korar age window namiye dei (taskbar theke abar tola jay).
async function getOutOfTheWay() {
  if (!mainWindow?.isFocused()) return
  mainWindow.minimize()
  await new Promise((done) => setTimeout(done, 600))
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 900,
    minHeight: 620,
    show: false,
    title: APP_NAME,
    autoHideMenuBar: true,
    backgroundColor: '#09090f',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      backgroundThrottling: false // minimize thakleo mic ar automation cholbe
    }
  })

  mainWindow.once('ready-to-show', () => mainWindow.show())

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      void shell.openExternal(url)
    }
    return { action: 'deny' }
  })

  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!isTrustedAppUrl(url)) {
      event.preventDefault()
      if (url.startsWith('https://') || url.startsWith('http://')) {
        void shell.openExternal(url)
      }
    }
  })

  if (DEV_SERVER_URL) {
    void mainWindow.loadURL(DEV_SERVER_URL)
  } else {
    void mainWindow.loadFile(path.join(__dirname, '../dist/index.html'))
  }

  mainWindow.on('closed', () => {
    mainWindow = null
  })
}

app.whenReady().then(() => {
  configureMediaPermissions()
  registerDesktopTasks(isTrustedAppUrl) // Safe desktop actions register
  registerAutomation(isTrustedAppUrl, () => mainWindow, getOutOfTheWay) // GUI automation IPC register
  registerScreenCapture(isTrustedAppUrl, getOutOfTheWay) // Screen capture IPC register
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
