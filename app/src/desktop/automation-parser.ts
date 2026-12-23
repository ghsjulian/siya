import type { AutomationAction } from '../types/desktop';

// Natural language command -> safe automation action.
// Add new phrases here; add the actual operation in electron/automation/engine.cjs.
export function parseAutomationCommand(input: string): AutomationAction | null {
  const text = input.trim();
  const lower = text.toLowerCase();

  // Stop the current action immediately.
  if (/^(stop|cancel|থামো|বন্ধ করো|theme jao|bondho koro)$/i.test(text)) return null;

  // Open popular applications and websites.
  const app = lower.match(/(?:open|launch|start)\s+(chromium|chrome|google chrome|firefox|calculator|files|file manager|terminal|editor)/);
  if (app) return { type: 'open_app', name: app[1] === 'file manager' ? 'files' : app[1] };
  if (/youtube/.test(lower)) return { type: 'open_url', url: 'https://www.youtube.com' };
  const url = lower.match(/(?:open|visit|go to)\s+(https?:\/\/[^\s]+|[a-z0-9-]+(?:\.[a-z0-9-]+)+)/);
  if (url) return { type: 'open_url', url: url[1].replace(/[,.!?]+$/, '') };

  // Ask Gemini Vision to inspect the current screen for named UI elements.
  // This rule must run before the generic "click" rule below.
  if (/\\b(screen|on the screen|on screen|button|icon|menu|tab|field|textbox|text box|dialog|popup)\\b/i.test(text)
      && /\\b(click|press|select|find|locate|open|focus|type|look|inspect)\\b/i.test(text)) {
    return { type: 'visual_task', task: text };
  }

  // Mouse pointer and click.
  const move = lower.match(/(?:move|take) (?:the )?(?:mouse|cursor)(?: to)?\s+(\d{1,5})[, ]+([0-9]{1,5})/);
  if (move) return { type: 'move_mouse', x: Number(move[1]), y: Number(move[2]) };

  // Drag from one screen point to another (for selecting text or moving items).
  const drag = lower.match(/(?:select|drag) (?:text )?from\s+(\d{1,5})[, ]+(\d{1,5})\s+to\s+(\d{1,5})[, ]+(\d{1,5})/);
  if (drag) return { type: 'drag_mouse', fromX: Number(drag[1]), fromY: Number(drag[2]), toX: Number(drag[3]), toY: Number(drag[4]) };
  if (/double click/.test(lower)) return { type: 'click', double: true };
  if (/right click/.test(lower)) return { type: 'click', button: 'right' };
  if (/\bclick\b/.test(lower)) return { type: 'click', button: 'left' };

  // Keyboard actions.
  if (/select all|সব.*সিলেক্ট/.test(lower)) return { type: 'select_all' };
  if (/press enter|hit enter|enter চাপ|enter দাও/.test(lower)) return { type: 'press_key', key: 'Enter' };
  if (/press tab/.test(lower)) return { type: 'press_key', key: 'Tab' };
  if (/press escape/.test(lower)) return { type: 'press_key', key: 'Escape' };
  if (/scroll up/.test(lower)) return { type: 'scroll', direction: 'up' };
  if (/scroll down/.test(lower)) return { type: 'scroll', direction: 'down' };
  if (/scroll left/.test(lower)) return { type: 'scroll', direction: 'left' };
  if (/scroll right/.test(lower)) return { type: 'scroll', direction: 'right' };
  if (/copy/.test(lower)) return { type: 'hotkey', name: 'copy' };
  if (/paste/.test(lower)) return { type: 'hotkey', name: 'paste' };
  if (/cut/.test(lower)) return { type: 'hotkey', name: 'cut' };
  if (/undo/.test(lower)) return { type: 'hotkey', name: 'undo' };
  if (/save/.test(lower)) return { type: 'hotkey', name: 'save' };
  if (/new tab/.test(lower)) return { type: 'hotkey', name: 'new_tab' };
  if (/^(?:close|shut) (?:it|this|the)? ?(?:window|application|app|chromium|chrome|firefox)?[.!]?$/i.test(text) || /window close/.test(lower)) return { type: 'close_window' };
  const typing = text.match(/^(?:type|write|লিখো|টাইপ করো)\s+(.+)$/i);
  if (typing) return { type: 'type_text', text: typing[1] };

  // Destructive and privileged operations are confirmed inside Electron.
  const deletion = text.match(/delete file\s+(.+)$/i);
  if (deletion) return { type: 'delete_file', path: deletion[1].trim() };
  const install = text.match(/install (?:package )?([a-z0-9][a-z0-9+.-]{0,80})$/i);
  if (install) return { type: 'install_package', name: install[1] };

  return null;
}
