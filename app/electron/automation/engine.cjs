// Safe desktop automation-এর জন্য প্রয়োজনীয় Node.js module নিই।
const { spawn, spawnSync } = require("node:child_process");

// চলমান automation process track করি।
let activeProcess = null;

// Installed command আছে কি না পরীক্ষা করি।
function hasCommand(command) {
  const result = spawnSync("which", [command], { encoding: "utf8" });
  return result.status === 0;
}

// User-এর action-কে নিরাপদ সীমার মধ্যে রাখি।
function validateAction(action) {
  if (!action || typeof action !== "object") throw new Error("Invalid action.");

  const allowed = ["click", "double_click", "move", "type", "key", "scroll", "open_app", "open_url", "wait"];
  if (!allowed.includes(action.type)) throw new Error("This action is not allowed.");

  if (["click", "double_click", "move"].includes(action.type)) {
    if (!Number.isInteger(action.x) || !Number.isInteger(action.y)) throw new Error("Invalid screen coordinates.");
    if (action.x < 0 || action.y < 0 || action.x > 20000 || action.y > 20000) throw new Error("Coordinates are outside the allowed range.");
  }

  if (action.type === "type" && (typeof action.text !== "string" || action.text.length > 2000)) {
    throw new Error("Text is invalid or too long.");
  }

  if (action.type === "key" && !["ENTER", "TAB", "ESC", "SPACE", "CTRL+A", "CTRL+C", "CTRL+V", "CTRL+L", "CTRL+S", "ALT+F4"].includes(action.key)) {
    throw new Error("This keyboard shortcut is not allowed.");
  }

  if (action.type === "scroll" && !["up", "down"].includes(action.direction)) throw new Error("Invalid scroll direction.");

  if (action.type === "open_app" && !["firefox", "chromium", "google-chrome", "nautilus", "gnome-calculator", "gnome-terminal", "code"].includes(action.app)) {
    throw new Error("This application is not in Siya's allowlist.");
  }

  if (action.type === "open_url") {
    let url;
    try { url = new URL(action.url); } catch { throw new Error("Invalid website address."); }
    if (!["http:", "https:"].includes(url.protocol)) throw new Error("Only HTTP and HTTPS websites are allowed.");
  }

  if (action.type === "wait" && (!Number.isInteger(action.ms) || action.ms < 100 || action.ms > 3000)) {
    throw new Error("Wait duration must be between 100 and 3000 ms.");
  }
}

// Wayland input command চালাই; shell ব্যবহার করি না।
function runYdotool(args) {
  return new Promise((resolve, reject) => {
    if (!hasCommand("ydotool")) return reject(new Error("ydotool is not installed. Install it and configure ydotoold first."));
    activeProcess = spawn("ydotool", args, { stdio: "ignore" });
    activeProcess.once("error", (error) => { activeProcess = null; reject(error); });
    activeProcess.once("close", (code) => {
      activeProcess = null;
      if (code === 0) resolve({ ok: true });
      else reject(new Error("ydotool action failed. Check ydotoold permissions and service."));
    });
  });
}

// একটি validated desktop action চালাই।
async function executeAction(action) {
  validateAction(action);

  if (action.type === "wait") {
    await new Promise((resolve) => setTimeout(resolve, action.ms));
    return { ok: true };
  }

  if (action.type === "open_url") {
    const url = new URL(action.url);
    const result = spawnSync("xdg-open", [url.toString()], { stdio: "ignore" });
    if (result.status !== 0) throw new Error("Could not open the website.");
    return { ok: true };
  }

  if (action.type === "open_app") {
    return new Promise((resolve, reject) => {
      const child = spawn(action.app, [], { detached: true, stdio: "ignore" });
      child.once("error", reject);
      child.once("spawn", () => {
        child.unref();
        resolve({ ok: true });
      });
    });
  }

  // Mouse position পরিবর্তন করি।
  if (["move", "click", "double_click"].includes(action.type)) {
    await runYdotool(["mousemove", "--absolute", "-x", String(action.x), "-y", String(action.y)]);
  }

  // Mouse click করি।
  if (action.type === "click") await runYdotool(["click", "0xC0"]);
  if (action.type === "double_click") {
    await runYdotool(["click", "0xC0"]);
    await runYdotool(["click", "0xC0"]);
  }

  // Keyboard-এ text লিখি।
  if (action.type === "type") await runYdotool(["type", "--", action.text]);

  // শুধু allowlist-এ থাকা key press করি।
  if (action.type === "key") {
    const keys = {
      ENTER: ["28:1", "28:0"],
      TAB: ["15:1", "15:0"],
      ESC: ["1:1", "1:0"],
      SPACE: ["57:1", "57:0"],
      "CTRL+A": ["29:1", "30:1", "30:0", "29:0"],
      "CTRL+C": ["29:1", "46:1", "46:0", "29:0"],
      "CTRL+V": ["29:1", "47:1", "47:0", "29:0"],
      "CTRL+L": ["29:1", "38:1", "38:0", "29:0"],
      "CTRL+S": ["29:1", "31:1", "31:0", "29:0"],
      "ALT+F4": ["56:1", "62:1", "62:0", "56:0"],
    };
    await runYdotool(["key", ...keys[action.key]]);
  }

  // Mouse wheel scroll করি।
  if (action.type === "scroll") {
    await runYdotool(["click", action.direction === "down" ? "0x800001" : "0x800002"]);
  }

  return { ok: true };
}

// চলমান action থামাই।
function stopAutomation() {
  if (activeProcess) {
    activeProcess.kill("SIGTERM");
    activeProcess = null;
  }
  return { ok: true };
}

// Electron main process-এর জন্য function export করি।
module.exports = { executeAction, stopAutomation, hasCommand };
