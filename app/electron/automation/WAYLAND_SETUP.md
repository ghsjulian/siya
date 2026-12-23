# Siya on Ubuntu Wayland

Siya detects the active desktop session. On Wayland it uses `ydotool`; on X11 it uses `xdotool`.

## 1. Install the Wayland input helper

On Ubuntu 26.04:

```bash
sudo apt update
sudo apt install ydotool
```

## 2. Start the per-user daemon

Ubuntu's package supplies a systemd user service:

```bash
systemctl --user enable --now ydotool.service
systemctl --user status ydotool.service
```

Check the socket and input device:

```bash
test -S "$XDG_RUNTIME_DIR/.ydotool_socket" && echo "ydotool socket ready"
test -w /dev/uinput && echo "uinput permission ready"
```

If the second command fails, inspect the package's udev rule:

```bash
cat /usr/lib/udev/rules.d/80-uinput.rules
```

If your account still has no access to `/dev/uinput`, add it to the input group:

```bash
sudo usermod -aG input "$USER"
```

Then fully log out of Ubuntu and log in again. Do not run Siya with `sudo`.

## 3. Test ydotool

```bash
ydotool mousemove -x 0 -y 0
# Optional diagnostics:
ydotool debug
```

Restart Siya after the daemon is ready. If it reports that the daemon is unavailable, check:

```bash
systemctl --user status ydotool.service
ls -l "$XDG_RUNTIME_DIR/.ydotool_socket" /dev/uinput
```

## 4. Wayland screen understanding

When you say a visual command such as "Click the blue button on the screen", Siya asks the desktop portal to share a screen. The first request displays the Ubuntu system picker. The permission token is encrypted with Electron safeStorage and saved in Siya's app data so later captures can reuse the OS grant when supported.

The screenshot is resized and sent to your configured Gemini backend. Gemini returns a short JSON plan; the Electron main process validates every action and executes only mouse, keyboard, typing and scrolling operations. Visual plans cannot delete files, install software, run shell commands, enter passwords, send messages or make purchases.

Screenshots leave your computer and are sent to the Gemini API through your configured backend. Only issue a visual command when you are comfortable sharing the current screen.

## 5. Example commands

- "Look at the screen and click the blue button."
- "Find the search field and type weather."
- "Select the text in the highlighted area."
- "Click the menu icon on the screen."

The visual parser only runs for requests that mention a visible UI element or the screen. Simple app launch commands continue to use the local allowlist.
