// Siya GUI Automation Engine.
// X11 e xdotool, Wayland e ydotool use kore mouse/keyboard control kori.
const { app, ipcMain, dialog, shell } = require('electron');
const { spawn } = require('node:child_process');
const fs = require('node:fs/promises');
const path = require('node:path');

const MAX_TEXT = 4000;
const APPS = {
  chromium: 'chromium',
  chrome: 'google-chrome',
  'google chrome': 'google-chrome',
  firefox: 'firefox',
  files: 'nautilus',
  terminal: 'gnome-terminal',
  calculator: 'gnome-calculator',
  editor: 'gedit',
  settings: 'gnome-control-center',
  'visual studio code': 'code',
  'vs code': 'code',
  code: 'code',
  vlc: 'vlc',
  spotify: 'spotify',
  gimp: 'gimp',
  libreoffice: 'libreoffice',
  'file manager': 'nautilus'
};

// Find installed GUI apps from trusted desktop-entry metadata. Never execute
// the desktop file's Exec string; gtk-launch resolves the registered app safely.
async function findDesktopLauncher(query) {
  const roots = [
    path.join(app.getPath('home'), '.local/share/applications'),
    '/usr/local/share/applications',
    '/usr/share/applications'
  ];
  const wanted = query.toLowerCase().replace(/\.desktop$/, '').replace(/[-_]/g, ' ').trim();
  for (const root of roots) {
    const files = await fs.readdir(root, { withFileTypes: true }).catch(() => []);
    for (const file of files) {
      if (!file.isFile() || !file.name.endsWith('.desktop')) continue;
      const content = await fs.readFile(path.join(root, file.name), 'utf8').catch(() => '');
      const entry = content.split(/\r?\n/).filter((line) => line.startsWith('[Desktop Entry]') || line.startsWith('Name=') || line.startsWith('GenericName=') || line.startsWith('NoDisplay=') || line.startsWith('Hidden=')).join('\n');
      if (/^(?:NoDisplay|Hidden)=true/im.test(entry)) continue;
      const names = [...entry.matchAll(/^(?:Name|GenericName)=(.+)$/gim)].map((match) => match[1].toLowerCase());
      const id = file.name.slice(0, -'.desktop'.length);
      if (names.includes(wanted) || id.toLowerCase().replace(/[-_]/g, ' ') === wanted) return id;
    }
  }
  return null;
}

async function launchApp(name) {
  const normalized = name.toLowerCase().trim();
  const program = APPS[normalized];
  if (program) {
    await new Promise((resolve, reject) => {
      const child = spawn(program, [], { detached: true, stdio: 'ignore' });
      child.once('error', (error) => reject(new Error('Could not open ' + name + '. Is it installed? ' + error.message)));
      child.once('spawn', () => { child.unref(); resolve(); });
    });
    return;
  }

  const desktopId = await findDesktopLauncher(normalized);
  if (!desktopId) throw new Error('I could not find an installed application named "' + name + '". Try its exact name from the Applications menu.');
  await new Promise((resolve, reject) => {
    const child = spawn('gtk-launch', [desktopId], { detached: true, stdio: 'ignore' });
    child.once('error', (error) => reject(new Error('Could not launch ' + name + ' using gtk-launch: ' + error.message)));
    child.once('spawn', () => { child.unref(); resolve(); });
  });
}

let activeAutomation = null;

// Siya-r nijer trusted window theke request esheche kina check kori.
function trusted(event, isTrustedAppUrl) {
  if (event.senderFrame !== event.sender.mainFrame || !isTrustedAppUrl(event.senderFrame?.url || '')) {
    throw new Error('Untrusted window. Siya blocked this desktop action.');
  }
}

// Shell command use kori na; fixed executable + argument array use kori.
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
      reject(new Error(program + ' could not start: ' + error.message));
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

// Wayland hole ydotool; X11 hole xdotool choose kori.
async function inputTool() {
  if (process.platform !== 'linux') throw new Error('This automation adapter currently supports Linux only.');
  const wayland = process.env.XDG_SESSION_TYPE === 'wayland' || Boolean(process.env.WAYLAND_DISPLAY);
  const tool = wayland ? 'ydotool' : 'xdotool';

  try {
    await run('which', [tool], 3000);
  } catch {
    throw new Error(wayland
      ? 'Wayland input helper ydotool is missing. Install it with: sudo apt install ydotool. Then configure and start ydotoold; see app/electron/automation/WAYLAND_SETUP.md.'
      : 'xdotool is missing. Install it with: sudo apt install xdotool');
  }

  if (wayland) {
    const socket = process.env.YDOTOOL_SOCKET || path.join(process.env.XDG_RUNTIME_DIR || '/run/user/' + process.getuid(), '.ydotool_socket');
    const socketInfo = await fs.stat(socket).catch(() => null);
    if (!socketInfo?.isSocket()) {
      throw new Error('ydotoold socket is missing. Start it with: systemctl --user enable --now ydotool.service. See app/electron/automation/WAYLAND_SETUP.md.');
    }
    try {
      await run('ydotool', ['mousemove', '-x', '0', '-y', '0'], 3000);
    } catch {
      throw new Error('ydotoold is not reachable or /dev/uinput permission is missing. Follow app/electron/automation/WAYLAND_SETUP.md, then restart Siya.');
    }
  } else if (!process.env.DISPLAY) {
    throw new Error('No X11 DISPLAY found. Start an X11 desktop session.');
  }
  return wayland ? 'ydotool' : 'xdotool';
}

// Linux input-event key codes for ydotool.
const WAYLAND_KEYS = {
  Enter: 28, Return: 28, Escape: 1, Tab: 15, space: 57, BackSpace: 14, Delete: 111,
  Up: 103, Down: 108, Left: 105, Right: 106, Home: 102, End: 107,
  Page_Up: 104, Page_Down: 109
};
const WAYLAND_HOTKEYS = {
  copy: [29, 46], paste: [29, 47], cut: [29, 45], undo: [29, 44],
  save: [29, 31], select_all: [29, 30], new_tab: [29, 20], close_tab: [29, 17],
  close_window: [56, 62]
};

// ydotool key e press/release code alada pathai.
async function pressWaylandKey(code) {
  await run('ydotool', ['key', code + ':1', code + ':0']);
}
async function pressWaylandCombo(codes) {
  const args = [...codes.map((code) => code + ':1'), ...codes.slice().reverse().map((code) => code + ':0')];
  await run('ydotool', ['key', ...args]);
}

// Delete/install er moto risky kaj age user-er confirmation ney.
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
      const name = String(action.name || '').trim().slice(0, 80);
      if (!name || !/^[\p{L}\p{N} ._+-]+$/u.test(name)) throw new Error('Invalid application name.');
      await launchApp(name);
      return 'Launched ' + name + '.';
    }

    case 'open_url': {
      const url = new URL(String(action.url || ''));
      if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Only HTTP/HTTPS links are allowed.');
      await shell.openExternal(url.toString());
      return 'Opened ' + url.hostname + ' in your default browser.';
    }

    case 'move_mouse': {
      const tool = await inputTool();
      const x = Number(action.x), y = Number(action.y);
      if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x > 20000 || y > 20000) throw new Error('Mouse coordinates must be whole numbers between 0 and 20000.');
      if (tool === 'ydotool') await run(tool, ['mousemove', '--absolute', String(x), String(y)]);
      else await run(tool, ['mousemove', String(x), String(y)]);
      return 'Moved the mouse pointer.';
    }

    case 'drag_mouse': {
      const tool = await inputTool();
      const points = [action.fromX, action.fromY, action.toX, action.toY].map(Number);
      if (points.some((point) => !Number.isInteger(point) || point < 0 || point > 20000)) throw new Error('Drag coordinates must be whole numbers between 0 and 20000.');
      const [fromX, fromY, toX, toY] = points;
      if (tool === 'ydotool') {
        await run(tool, ['mousemove', '--absolute', String(fromX), String(fromY)]);
        await run(tool, ['click', '0x40']);
        try {
          await run(tool, ['mousemove', '--absolute', String(toX), String(toY)]);
        } finally {
          await run(tool, ['click', '0x80']); // Always release the mouse button.
        }
      } else {
        await run(tool, ['mousemove', String(fromX), String(fromY), 'mousedown', '1', 'sleep', '0.2', 'mousemove', '--sync', String(toX), String(toY), 'sleep', '0.2', 'mouseup', '1']);
      }
      return 'Dragged the mouse pointer and selected the requested area.';
    }

    case 'click': {
      const tool = await inputTool();
      const button = action.button === 'right' ? (tool === 'ydotool' ? '0xC1' : '3') : action.button === 'middle' ? (tool === 'ydotool' ? '0xC2' : '2') : (tool === 'ydotool' ? '0xC0' : '1');
      const count = action.double ? '2' : '1';
      await run(tool, ['click', '--repeat', count, button]);
      return 'Clicked the ' + (action.button || 'left') + ' mouse button.';
    }

    case 'type_text': {
      const tool = await inputTool();
      const text = String(action.text ?? '');
      if (!text || text.length > MAX_TEXT) throw new Error('Text must contain 1 to ' + MAX_TEXT + ' characters.');
      if (tool === 'ydotool') await run(tool, ['type', '--', text], 30000);
      else await run(tool, ['type', '--clearmodifiers', '--delay', '12', '--', text], 30000);
      return 'Typed the requested text.';
    }

    case 'press_key': {
      const tool = await inputTool();
      const allowed = new Set(['Return','Enter','Escape','Tab','space','BackSpace','Delete','Up','Down','Left','Right','Home','End','Page_Up','Page_Down']);
      const key = String(action.key || '');
      if (!allowed.has(key)) throw new Error('Key not allowed. Add it to the allowed key list in engine.cjs.');
      if (tool === 'ydotool') await pressWaylandKey(WAYLAND_KEYS[key]);
      else await run(tool, ['key', key === 'Enter' ? 'Return' : key]);
      return 'Pressed ' + key + '.';
    }

    case 'hotkey': {
      const tool = await inputTool();
      const name = String(action.name || '').toLowerCase();
      const x11 = { copy: 'ctrl+c', paste: 'ctrl+v', cut: 'ctrl+x', undo: 'ctrl+z', save: 'ctrl+s', select_all: 'ctrl+a', new_tab: 'ctrl+t', close_tab: 'ctrl+w' };
      if (tool === 'ydotool') {
        const codes = WAYLAND_HOTKEYS[name];
        if (!codes) throw new Error('Shortcut not supported. Add it to WAYLAND_HOTKEYS in engine.cjs.');
        await pressWaylandCombo(codes);
      } else {
        if (!x11[name]) throw new Error('Shortcut not supported.');
        await run(tool, ['key', '--clearmodifiers', x11[name]]);
      }
      return 'Pressed ' + name + '.';
    }

    case 'scroll': {
      const tool = await inputTool();
      const amount = Math.max(1, Math.min(20, Number(action.amount) || 3));
      if (tool === 'ydotool') {
        // Linux wheel axes: positive is up / right. -x/-y keep negative numbers from being read as flags.
        const x = action.direction === 'right' ? amount : action.direction === 'left' ? -amount : 0;
        const y = action.direction === 'up' ? amount : x === 0 ? -amount : 0;
        await run(tool, ['mousemove', '--wheel', '-x', String(x), '-y', String(y)]);
      } else {
        const button = action.direction === 'up' ? '4' : action.direction === 'left' ? '6' : action.direction === 'right' ? '7' : '5';
        await run(tool, ['click', '--repeat', String(amount), button]);
      }
      return 'Scrolled ' + (action.direction || 'down') + '.';
    }

    case 'select_all': {
      const tool = await inputTool();
      if (tool === 'ydotool') await pressWaylandCombo([29, 30]);
      else await run(tool, ['key', 'ctrl+a']);
      return 'Selected all text.';
    }

    case 'close_window': {
      const tool = await inputTool();
      if (tool === 'ydotool') await pressWaylandCombo(WAYLAND_HOTKEYS.close_window);
      else await run(tool, ['key', '--clearmodifiers', 'alt+F4']); // app nije save korte bolte parbe
      return 'Requested the active window to close.';
    }

    case 'delete_file': {
      const rawPath = String(action.path || '');
      const requested = path.isAbsolute(rawPath) ? path.resolve(rawPath) : path.resolve(app.getPath('desktop'), rawPath);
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
      throw new Error('Unknown action: ' + action.type + '. Add a handler in engine.cjs.');
  }
}

// Ei action gulo je window samne ache tar upor kaj kore
const INPUT_ACTIONS = ['move_mouse', 'drag_mouse', 'click', 'type_text', 'press_key', 'hotkey', 'scroll', 'select_all', 'close_window'];

function registerAutomation(isTrustedAppUrl, getMainWindow, getOutOfTheWay) {
  ipcMain.handle('siya:automation', async (event, action) => {
    trusted(event, isTrustedAppUrl);
    if (INPUT_ACTIONS.includes(action?.type)) await getOutOfTheWay();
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
