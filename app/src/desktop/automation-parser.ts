// Command porar niyom: puro line ta command holei kaj hoy.
// "how do I save money" er moto sadharon kothay kono button chapa hobe na.
import type { AutomationAction } from "../types/desktop";

const APPS: Record<string, string> = {
  "google chrome": "google chrome", chrome: "chrome", chromium: "chromium", firefox: "firefox",
  calculator: "calculator", calc: "calculator", files: "files", "file manager": "files",
  terminal: "terminal", editor: "editor", settings: "settings", "visual studio code": "visual studio code",
  "vs code": "visual studio code", code: "visual studio code", vlc: "vlc", spotify: "spotify",
  gimp: "gimp", libreoffice: "libreoffice",
};

const SHORTCUTS = ["copy", "paste", "cut", "undo", "save", "new tab", "close tab"] as const;

// screen e dekha jay emon jinish
const TARGET = /\b(button|icon|menu|tab|field|textbox|text box|dialog|popup|link|checkbox|dropdown|sidebar|window|page|screen|folder|file)\b|বাটন|বোতাম|আইকন|মেনু|ফোল্ডার|ফাইল|স্ক্রিন/i;

export function parseAutomationCommand(input: string): AutomationAction | null {
  const text = input.trim().replace(/[.!?।]+$/, "");
  const clean = text.toLowerCase().replace(/,/g, " ").replace(/\s+/g, " ").trim();
  let match: RegExpMatchArray | null;

  // website
  match = clean.match(/^(?:open|visit|go to) (https?:\/\/\S+|[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:\/\S*)?)$/);
  if (match) {
    const url = match[1]!.startsWith("http") ? match[1]! : `https://${match[1]}`;
    return { type: "open_url", url };
  }
  if (/^(?:open|launch|go to) youtube$/.test(clean)) return { type: "open_url", url: "https://www.youtube.com" };

  // app
  match = clean.match(/^(?:open|launch|start|run|go to) (?:the )?(.+?)(?: (?:app|application|browser))?$/);
  if (match && APPS[match[1]!]) return { type: "open_app", name: APPS[match[1]!]! };
  match = clean.match(/^(?:open|launch|start|run) (?:the )?(.{1,80}?) (?:app|application)$/);
  if (match) return { type: "open_app", name: match[1]! };

  // keyboard
  if (/^(?:select all|select everything)$/.test(clean)) return { type: "select_all" };
  match = clean.match(/^(?:press|hit) (enter|tab|escape)$/);
  if (match) return { type: "press_key", key: match[1]![0]!.toUpperCase() + match[1]!.slice(1) };
  match = clean.match(/^(?:press )?(copy|paste|cut|undo|save|new tab|close tab)(?: (?:it|this|that))?$/);
  if (match && (SHORTCUTS as readonly string[]).includes(match[1]!)) {
    return { type: "hotkey", name: match[1]!.replace(" ", "_") };
  }
  if (/^(?:close|shut) (?:(?:the|this) )?(?:window|application|app)$/.test(clean)) return { type: "close_window" };

  // scroll
  match = clean.match(/^scroll (up|down|left|right)(?: (\d{1,2}))?(?: (?:a bit|a little|more|koro))?$/);
  if (match) {
    return { type: "scroll", direction: match[1] as "up" | "down" | "left" | "right", ...(match[2] && { amount: Number(match[2]) }) };
  }

  // mouse
  if (/^click$/.test(clean)) return { type: "click", button: "left" };
  if (/^double click$/.test(clean)) return { type: "click", double: true };
  if (/^right click$/.test(clean)) return { type: "click", button: "right" };
  match = clean.match(/^(?:move|take) (?:the )?(?:mouse|cursor)(?: to)? (\d{1,5}) (\d{1,5})$/);
  if (match) return { type: "move_mouse", x: Number(match[1]), y: Number(match[2]) };
  match = clean.match(/^(?:select|drag)(?: text)? from (\d{1,5}) (\d{1,5}) to (\d{1,5}) (\d{1,5})$/);
  if (match) return { type: "drag_mouse", fromX: Number(match[1]), fromY: Number(match[2]), toX: Number(match[3]), toY: Number(match[4]) };

  // lekha
  match = text.match(/^type\s+(.+)$/i);
  if (match) return { type: "type_text", text: match[1]! };

  // ei duita te confirm dialog ashe
  match = text.match(/^delete file\s+(.+)$/i);
  if (match) return { type: "delete_file", path: match[1]!.trim() };
  match = text.match(/^install (?:package )?([a-z0-9][a-z0-9+.-]{0,80})$/i);
  if (match) return { type: "install_package", name: match[1]! };

  // screen dekhe korte hobe
  const pointing = /^(?:click|tap|double click|right click)(?: on)? .{1,100}$/.test(clean);
  const looking = /^(?:select|choose|find|open|focus|highlight|scroll to|scan|read|inspect|describe|look at|press) /.test(clean) && TARGET.test(clean);
  const screen = /^(?:what(?:'s| is) on (?:my |the )?screen|(?:scan|read|look at) (?:my |the )?screen)$/.test(clean);
  if (pointing || looking || screen) return { type: "visual_task", task: text };

  return null;
}
