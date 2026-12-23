// Screen capture helper for Wayland and X11 using Electron + PipeWire portal.
const { app, ipcMain, desktopCapturer, safeStorage, screen } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');

const tokenFile = () => path.join(app.getPath('userData'), 'screen-share-token');

async function readRestoreToken() {
  try {
    if (!safeStorage.isEncryptionAvailable()) return undefined;
    const encrypted = await fs.readFile(tokenFile());
    const decrypted = await safeStorage.decryptStringAsync(encrypted);
    return decrypted.result;
  } catch {
    return undefined;
  }
}

async function saveRestoreToken(token) {
  if (!token || !safeStorage.isEncryptionAvailable()) return;
  const encrypted = await safeStorage.encryptStringAsync(token);
  await fs.mkdir(path.dirname(tokenFile()), { recursive: true });
  await fs.writeFile(tokenFile(), encrypted, { mode: 0o600 });
}

function registerScreenCapture(isTrustedAppUrl, getOutOfTheWay) {
  ipcMain.handle('siya:screen-capture', async (event) => {
    if (event.senderFrame !== event.sender.mainFrame || !isTrustedAppUrl(event.senderFrame?.url || '')) {
      throw new Error('Untrusted window. Screen capture was blocked.');
    }

    await getOutOfTheWay();

    // On Wayland this opens the OS screen/window sharing picker the first time.
    const restoreToken = await readRestoreToken();
    let sources;
    try {
      sources = await desktopCapturer.getSources({
        types: ['screen'],
        thumbnailSize: { width: 1600, height: 900 },
        fetchWindowIcons: false,
        persistMode: 'persistent',
        ...(restoreToken ? { restoreToken } : {})
      });
    } catch (error) {
      await fs.rm(tokenFile(), { force: true });
      throw new Error('Could not access the screen. Check the Wayland screen-sharing permission and try again. ' + error.message);
    }

    const source = sources[0];
    if (!source || source.thumbnail.isEmpty()) {
      throw new Error('No screen was shared. Please choose a screen in the system picker.');
    }

    // Keep the OS-issued permission token encrypted for the next screenshot.
    try {
      const token = desktopCapturer.getRestoreToken(source.id) || source.restoreToken;
      await saveRestoreToken(token);
    } catch {
      // Capture can still work for this session if persistent tokens are unsupported.
    }

    const display = screen.getAllDisplays().find((item) => String(item.id) === source.display_id) || screen.getPrimaryDisplay();
    const maxWidth = Math.max(1, Math.round(display.bounds.width * display.scaleFactor));
    const maxHeight = Math.max(1, Math.round(display.bounds.height * display.scaleFactor));
    // The thumbnail already fits inside 1600x900. Upscaling it made 16:10 screens taller than
    // 900px, which the server rejects.
    const image = source.thumbnail;
    const pngSize = image.getSize();
    const jpeg = image.toJPEG(72);

    return {
      mimeType: 'image/jpeg',
      data: jpeg.toString('base64'),
      width: pngSize.width,
      height: pngSize.height,
      screenWidth: maxWidth,
      screenHeight: maxHeight
    };
  });
}

module.exports = registerScreenCapture;
