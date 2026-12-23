// Siya GUI Automation Engine.
// X11/XWayland e xdotool diye mouse, keyboard and window control kori.
// Wayland e desktop session security-r jonno global input control blocked thakte pare.
const { app, ipcMain, dialog, shell } = require('electron');
const { spawn } = require('node:child_process');
const fs = require('node:fs/promises');
const path = require('node:path');

const MAX_TEXT = 4000; // Ekbar e beshi text type korbo na.
const APPS = {
  chromium: 'chromium',
  chrome: 'google-chrome',
  'google chrome': 'google-chrome',
  firefox: 'firefox',
  files: 'nautilus',
  terminal: 'gnome-terminal',
  calculator: 'gnome-calculator',
  editor: 'gedit'
};

let activeAutomation = null; // Stop command dile cholti action bondho hobe.

function trusted(event, isTrustedAppUrl) {
  if (event.senderFrame !== event.sender.mainFrame || !isTrustedAppUrl(event.senderFrame?.url || '')) {
    throw new Error('Untrusted window. Siya blocked this desktop action.');
  }
}

// Shell string use kori na; prottek command argument alada pathai.
function run(program, args, timeout = 12000) {
  return new Promise((resolve, reject) => {
    const child = spawn(program, args, { stdio: 'ignore', windowsHide: true });
    activeAutomation = child;
    const timer = setTimeout(() => {
      child.kill('SIGTERM');
      reject(new Error(program + ' timed out.'));
    }, timeout);
    child.once('error', (error) => {
      clearTimeout(timer);
      if (activeAutomation === child) activeAutomation = null;
      reject(new Error(program + ' could not start. Install it first. ' + error.message));
    });
    child.once('exit', (code, signal) => {
      clearTimeout(timer);
      if (activeAutomation === child) activeAutomation = null;
      if (code === 0) resolve();
      else if (signal === 'SIGTERM') reject(new Error(program + ' was stopped.'));
      else reject(new Error(program + ' failed with exit code ' + code + '.'));
    });
  });
}

async function requireXdotool() {
  if (process.platform !== 'linux') throw new Error('GUI automation is currently configured for Linux.');
  if (process.env.XDG_SESSION_TYPE === 'wayland') {
    throw new Error('Wayland session detected. xdotool cannot reliably control native Wayland windows. For full mouse/keyboard automation, sign in to an Ubuntu on Xorg session; a dedicated Wayland portal/helper adapter can be added later.');
  }
  if (!process.env.DISPLAY) throw new Error('No X11 DISPLAY found. Start an X11 desktop session to use GUI automation.');
  try {
    await run('which', ['xdotool'], 3000);
  } catch {
    throw new Error('xdotool is missing. Install it with: sudo apt install xdotool');
  }
}

// Confirmation dialog for destructive/system-level operations.
async function confirm(mainWindow, title, message) {
  const result = await dialog.showMessageBox(mainWindow, {
    type: 'warning',
    title,
    message,
    detail: message + '\n\nOnly continue if you requested this action.',
    buttons: ['Cancel', 'Allow'],
    defaultId: 0,
    cancelId: 0,
    noLink: true
  });
  return result.response === 1;
}

async function execute(action, mainWindow) {
  if (!action || typeof action !== 'object' || typeof action.type !== 'string') {
    throw new Error('Invalid automation action.');
  }

  switch (action.type) {
    case 'open_app': {
      const name = String(action.name || '').toLowerCase();
      const program = APPS[name];
      if (!program) throw new Error('App not in the safe app list. Add it to APPS in electron/automation/engine.cjs.');
      const child = spawn(program, [], { detached: true, stdio: 'ignore' });
      await new Promise((resolve, reject) => {
        child.once('error', (error) => reject(new Error('Could not open ' + name + '. Is it installed? ' + error.message)));
        child.once('spawn', resolve);
      });
      child.unref();
      return 'Opened ' + name + '.';
    }
    case 'open_url': {
      const url = new URL(String(action.url || ''));
      if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Only HTTP/HTTPS links are allowed.');
      await shell.openExternal(url.toString());
      return 'Opened ' + url.hostname + ' in your default browser.';
    }
    case 'move_mouse': {
      await requireXdotool();
      const x = Number(action.x), y = Number(action.y);
      if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x > 20000 || y > 20000) throw new Error('Mouse coordinates must be whole numbers between 0 and 20000.');
      await run('xdotool', ['mousemove', String(x), String(y)]);
      return 'Moved the mouse pointer.';
    }
    case 'drag_mouse': {
      await requireXdotool();
      const points = [action.fromX, action.fromY, action.toX, action.toY].map(Number);
      if (points.some((point) => !Number.isInteger(point) || point < 0 || point > 20000)) {
        throw new Error('Drag coordinates must be whole numbers between 0 and 20000.');
      }
      const [fromX, fromY, toX, toY] = points;
      await run('xdotool', ['mousemove', String(fromX), String(fromY), 'mousedown', '1', 'sleep', '0.2', 'mousemove', '--sync', String(toX), String(toY), 'sleep', '0.2', 'mouseup', '1']);
      return 'Dragged the mouse pointer and selected the requested area.';
    }
    case 'click': {
      await requireXdotool();
      const button = action.button === 'right' ? '3' : action.button === 'middle' ? '2' : '1';
      const count = action.double ? '2' : '1';
      await run('xdotool', ['click', '--repeat', count, button]);
      return 'Clicked the ' + (button === '1' ? 'left' : button === '2' ? 'middle' : 'right') + ' mouse button.';
    }
    case 'type_text': {
      await requireXdotool();
      const text = String(action.text ?? '');
      if (!text || text.length > MAX_TEXT) throw new Error('Text must contain 1 to ' + MAX_TEXT + ' characters.');
      await run('xdotool', ['type', '--clearmodifiers', '--delay', '12', '--', text], 30000);
      return 'Typed the requested text.';
    }
    case 'press_key': {
      await requireXdotool();
      const allowed = new Set(['Return','Enter','Escape','Tab','space','BackSpace','Delete','Up','Down','Left','Right','Home','End','Page_Up','Page_Down']);
      const key = String(action.key || '');
      if (!allowed.has(key)) throw new Error('Key not allowed. Add it to the allowed key list in engine.cjs.');
      await run('xdotool', ['key', key === 'Enter' ? 'Return' : key]);
      return 'Pressed ' + key + '.';
    }
    case 'hotkey': {
      await requireXdotool();
      const combos = { copy: 'ctrl+c', paste: 'ctrl+v', cut: 'ctrl+x', undo: 'ctrl+z', save: 'ctrl+s', select_all: 'ctrl+a', new_tab: 'ctrl+t', close_tab: 'ctrl+w' };
      const combo = combos[String(action.name || '').toLowerCase()];
      if (!combo) throw new Error('Shortcut not supported. Add it to the hotkey list in engine.cjs.');
      await run('xdotool', ['key', '--clearmodifiers', combo]);
      return 'Pressed ' + action.name + '.';
    }
    case 'scroll': {
      await requireXdotool();
      const direction = action.direction === 'up' ? '4' : action.direction === 'left' ? '6' : action.direction === 'right' ? '7' : '5';
      const amount = Math.max(1, Math.min(20, Number(action.amount) || 3));
      await run('xdotool', ['click', '--repeat', String(amount), direction]);
      return 'Scrolled ' + (action.direction || 'down') + '.';
    }
    case 'select_all': {
      await requireXdotool();
      await run('xdotool', ['key', 'ctrl+a']);
      return 'Selected all text.';
    }
    case 'close_window': {
      await requireXdotool();
      await run('xdotool', ['getactivewindow', 'windowclose']);
      return 'Requested the active window to close.';
    }
    case 'delete_file': {
      const rawPath = String(action.path || '');
      const requested = path.isAbsolute(rawPath) ? path.resolve(rawPath) : path.resolve(app.getPath('desktop'), rawPath); // Relative file names mean Desktop files.
      const home = path.resolve(app.getPath('home'));
      if (!requested.startsWith(home + path.sep)) throw new Error('For safety, Siya can only delete files inside your Home folder.');
      const info = await fs.lstat(requested);
      if (!info.isFile() || info.isSymbolicLink()) throw new Error('Only regular files can be deleted by voice command.');
      const allowed = await confirm(mainWindow, 'Confirm file deletion', 'Delete this file?\n' + requested);
      if (!allowed) return 'File deletion cancelled.';
      await fs.unlink(requested);
      return 'Deleted ' + path.basename(requested) + '.';
    }
    case 'install_package': {
      const name = String(action.name || '');
      if (!/^[a-z0-9][a-z0-9+.-]{0,80}$/i.test(name)) throw new Error('Invalid package name.');
      const allowed = await confirm(mainWindow, 'Confirm software installation', 'Install this APT package?\n' + name);
      if (!allowed) return 'Installation cancelled.';
      await run('pkexec', ['apt-get', 'install', '-y', '--', name], 300000);
      return 'Installation finished for ' + name + '.';
    }
    default:
      throw new Error('Unknown action: ' + action.type + '. Add a handler in electron/automation/engine.cjs.');
  }
}

function registerAutomation(isTrustedAppUrl, getMainWindow) {
  ipcMain.handle('siya:automation', async (event, action) => {
    trusted(event, isTrustedAppUrl);
    return { success: true, message: await execute(action, getMainWindow()) };
  });
  ipcMain.handle('siya:automation-stop', (event) => {
    trusted(event, isTrustedAppUrl);
    if (activeAutomation) activeAutomation.kill('SIGTERM');
    activeAutomation = null;
    return { success: true, message: 'Current automation command stopped.' };
  });
}

module.exports = registerAutomation;
