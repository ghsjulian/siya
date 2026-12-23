import type { AutomationAction } from '../types/desktop';

// Convert common spoken desktop requests into a small, validated local action.
// Requests that refer to visible UI are routed to Gemini Vision before generic clicks.
export function parseAutomationCommand(input: string): AutomationAction | null {
  const text = input.trim();
  const lower = text.toLowerCase();
  const clean = lower.replace(/[,.!?।]/g, ' ').replace(/\s+/g, ' ').trim();

  if (/^(stop|cancel|থামো|বন্ধ করো|theme jao|bondho koro)$/i.test(clean)) return null;

  // URLs are opened externally, never interpreted as an application name.
  const url = clean.match(/(?:open|visit|go to)\s+(https?:\/\/[^\s]+|[a-z0-9-]+(?:\.[a-z0-9-]+)+)/);
  if (url) return { type: 'open_url', url: url[1].replace(/[,.!?]+$/, '') };
  if (/\byoutube\b/.test(clean) && /^(?:open|launch|start|go to)\b/.test(clean)) {
    return { type: 'open_url', url: 'https://www.youtube.com' };
  }

  // Well-known application aliases. More installed apps are resolved safely by
  // the Electron main process from their .desktop launchers.
  const knownApp = clean.match(/^(?:please\s+)?(?:open|launch|start|run)\s+(?:the\s+)?(google chrome|chrome|chromium|firefox|calculator|calc|files|file manager|terminal|editor|settings|visual studio code|vs code|code|vlc|spotify|gimp|libreoffice)(?:\s+(?:app|application|browser))?$/i);
  if (knownApp) {
    const aliases: Record<string, string> = {
      'google chrome': 'google chrome', chrome: 'chrome', chromium: 'chromium',
      firefox: 'firefox', calculator: 'calculator', calc: 'calculator',
      files: 'files', 'file manager': 'files', terminal: 'terminal',
      editor: 'editor', settings: 'settings', 'visual studio code': 'visual studio code',
      'vs code': 'visual studio code', code: 'visual studio code',
      vlc: 'vlc', spotify: 'spotify', gimp: 'gimp', libreoffice: 'libreoffice'
    };
    return { type: 'open_app', name: aliases[knownApp[1].toLowerCase()] || knownApp[1].toLowerCase() };
  }

  // "Open <name> app" supports other installed desktop applications.
  const namedApp = clean.match(/^(?:please\s+)?(?:open|launch|start|run)\s+(.+?)\s+(?:app|application)$/i);
  if (namedApp && namedApp[1].length <= 80) return { type: 'open_app', name: namedApp[1].trim() };

  // Explicit keyboard shortcuts take priority over visual target matching.
  if (/^(select all|select everything|সব.*সিলেক্ট)$/.test(clean)) return { type: 'select_all' };
  if (/^(press|hit) enter$/.test(clean) || /enter চাপ|enter দাও/.test(clean)) return { type: 'press_key', key: 'Enter' };
  if (/^(press|hit) tab$/.test(clean)) return { type: 'press_key', key: 'Tab' };
  if (/^(press|hit) escape$/.test(clean)) return { type: 'press_key', key: 'Escape' };
  if (/^scroll (up|down|left|right)$/.test(clean)) return { type: 'scroll', direction: clean.split(' ')[1] as 'up' | 'down' | 'left' | 'right' };
  if (/^(copy|paste|cut|undo|save|new tab)$/.test(clean)) {
    const shortcut = clean.replace(' ', '_');
    return { type: 'hotkey', name: shortcut as 'copy' | 'paste' | 'cut' | 'undo' | 'save' | 'new_tab' };
  }

  // Route natural-language requests about a visible control to screenshot analysis.
  // This intentionally catches "click Save", "press Continue", and "select the title".
  const visualVerb = /\b(click|tap|press|select|find|locate|focus|choose|activate|inspect|scan|look at|look for|read|analyze|describe|scroll to|highlight|open|double click|right click)\b/i;
  const visualTarget = /\b(button|icon|menu|tab|field|textbox|text box|dialog|popup|link|checkbox|radio|dropdown|drop-down|search|save|submit|continue|cancel|settings|profile|login|sign in|sign out|next|back|close|upload|download|sidebar|navigation|window|page|screen)\b/i;
  const banglaVisual = /(ক্লিক|চাপো|চাপ দাও|নির্বাচন|খুঁজে|খোলো|স্ক্রল).*(বাটন|বোতাম|আইকন|মেনু|ট্যাব|ফিল্ড|লিংক|সার্চ|সেভ|সাবমিট|উইন্ডো|পেজ|স্ক্রিন)/i;
  const directTarget = /^(?:please\s+)?(?:click|tap|press|select|find|locate|focus|choose|activate|scan|highlight|open|double click|right click)\s+(?:on\s+)?(?:the\s+)?(.{1,100})$/i.test(clean);
  const refersToVisibleSurface = /\b(on this page|in this window|on the page|in the window|on screen|on the screen|current window|current page)\b/i.test(clean);
  const isFolderCommand = /\b(desktop|downloads|documents|home)\s+folder\b/i.test(clean);
  if (!isFolderCommand && (
    (visualVerb.test(clean) && (visualTarget.test(clean) || directTarget || refersToVisibleSurface)) ||
    banglaVisual.test(text)
  )) {
    return { type: 'visual_task', task: text };
  }

  // Coordinate-based mouse movement.
  const move = clean.match(/(?:move|take) (?:the )?(?:mouse|cursor)(?: to)?\s+(\d{1,5})[, ]+(\d{1,5})/);
  if (move) return { type: 'move_mouse', x: Number(move[1]), y: Number(move[2]) };

  // Drag to select text or move an item.
  const drag = clean.match(/(?:select|drag) (?:text )?from\s+(\d{1,5})[, ]+(\d{1,5})\s+to\s+(\d{1,5})[, ]+(\d{1,5})/);
  if (drag) return { type: 'drag_mouse', fromX: Number(drag[1]), fromY: Number(drag[2]), toX: Number(drag[3]), toY: Number(drag[4]) };
  if (/double click/.test(clean)) return { type: 'click', double: true };
  if (/right click/.test(clean)) return { type: 'click', button: 'right' };
  if (/^click$/.test(clean)) return { type: 'click', button: 'left' };

  // Keyboard and scrolling shortcuts.
  if (/select all|সব.*সিলেক্ট/.test(clean)) return { type: 'select_all' };
  if (/press enter|hit enter|enter চাপ|enter দাও/.test(clean)) return { type: 'press_key', key: 'Enter' };
  if (/press tab/.test(clean)) return { type: 'press_key', key: 'Tab' };
  if (/press escape/.test(clean)) return { type: 'press_key', key: 'Escape' };
  if (/scroll up/.test(clean)) return { type: 'scroll', direction: 'up' };
  if (/scroll down/.test(clean)) return { type: 'scroll', direction: 'down' };
  if (/scroll left/.test(clean)) return { type: 'scroll', direction: 'left' };
  if (/scroll right/.test(clean)) return { type: 'scroll', direction: 'right' };
  if (/\bcopy\b/.test(clean)) return { type: 'hotkey', name: 'copy' };
  if (/\bpaste\b/.test(clean)) return { type: 'hotkey', name: 'paste' };
  if (/\bcut\b/.test(clean)) return { type: 'hotkey', name: 'cut' };
  if (/\bundo\b/.test(clean)) return { type: 'hotkey', name: 'undo' };
  if (/\bsave\b/.test(clean)) return { type: 'hotkey', name: 'save' };
  if (/new tab/.test(clean)) return { type: 'hotkey', name: 'new_tab' };
  if (/^(?:close|shut) (?:it|this|the)? ?(?:window|application|app|chromium|chrome|firefox)?[.!]?$/i.test(text) || /window close/.test(clean)) return { type: 'close_window' };

  const typing = text.match(/^(?:type|write|লিখো|টাইপ করো)\s+(.+)$/i);
  if (typing) return { type: 'type_text', text: typing[1] };

  // Privileged operations still require a native confirmation dialog.
  const deletion = text.match(/delete file\s+(.+)$/i);
  if (deletion) return { type: 'delete_file', path: deletion[1].trim() };
  const install = text.match(/install (?:package )?([a-z0-9][a-z0-9+.-]{0,80})$/i);
  if (install) return { type: 'install_package', name: install[1] };

  return null;
}
