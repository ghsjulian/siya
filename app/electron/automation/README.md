# Siya Automation Engine

The engine is intentionally split from Electron's window setup.

## Add an application

Open `engine.cjs` and add its fixed executable name to `APPS`:

```js
const APPS = {
  chromium: 'chromium',
  // Add another app here:
  vlc: 'vlc'
};
```

Then add a phrase in `app/src/desktop/automation-parser.ts` if you want a spoken shortcut.

## Add a new automation action

1. Add a TypeScript action to `app/src/types/desktop.d.ts`.
2. Add a phrase parser in `app/src/desktop/automation-parser.ts`.
3. Add a `case` in `execute()` in this file.
4. Validate every argument before calling an OS tool.
5. For delete/install/overwrite or other risky changes, call the native `confirm()` dialog first.

Example action skeleton:

```js
case 'my_action': {
  // Validate the input first.
  const value = String(action.value || '');
  if (!/^[a-z0-9-]+$/i.test(value)) {
    throw new Error('Invalid value.');
  }

  // Run only a fixed executable with separate arguments.
  await run('some-program', ['--safe-option', value]);
  return 'My action completed.';
}
```

Never pass raw user/Gemini text to `exec()`, `sh -c`, or a shell command. Use `spawn()` with a fixed executable and an argument array.

## Current platform boundary

Mouse and keyboard injection uses `ydotool` on Wayland and `xdotool` on X11/Xorg. On Wayland, install and start the per-user `ydotoold` service; follow `WAYLAND_SETUP.md`. Visual requests use Electron's screen-capture portal, send the screenshot to the configured Gemini backend, validate a restricted action plan, execute it, and request a second screenshot for read-only verification. Screen images are transmitted to the backend for analysis.
