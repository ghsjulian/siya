import type { DesktopCommand } from '../types/desktop';

// User-er kotha theke chena desktop command ber kori.
export function parseDesktopCommand(input: string): DesktopCommand | null {
  const text = input.trim(); // Extra space baad
  const lower = text.toLowerCase(); // Case-insensitive matching

  // Task 1: Desktop/Downloads/Documents/Home folder open. Puro line ta command hote hobe.
  const folder = lower.match(/^(?:open|show|go to)\s+(?:(?:the|my)\s+)?(desktop|downloads?|documents?|home)(?:\s+folder)?$/);
  if (folder) {
    const name = folder[1]!.startsWith('download') ? 'downloads'
      : folder[1]!.startsWith('document') ? 'documents'
      : folder[1] === 'home' ? 'home' : 'desktop';
    return { type: 'open_folder', folder: name };
  }

  // Task 2: Calculator application open.
  if (/^(open|launch|start)\s+(?:the\s+)?(calculator|calc)$/.test(lower)) return { type: 'open_calculator' };

  // Task 3: Text file create; file name must end with .txt.
  const fileName = text.match(/([a-zA-Z0-9][a-zA-Z0-9 _().-]{0,70}\.txt)\b/i);
  if (fileName && /(file|ফাইল)/i.test(text) && /(create|make|banao|bana|বানাও|তৈরি)/i.test(text)) {
    const afterCreate = text.split(/(?:create|make|banao|bana|বানাও|তৈরি)\s*/i).pop() || text; // Create phrase-er porer ongsho
    const contentMatch = afterCreate.match(/(?:write|content)\s+["']?(.+?)["']?\s*$/i)
      || afterCreate.match(/(?:,|and)?\s*(.+?)\s+(?:lekho|লেখো|লিখো)\s*$/i);
    const content = contentMatch ? contentMatch[1].replace(/["']$/, '').trim() : '';
    return { type: 'create_text_file', filename: fileName[1].trim(), content };
  }

  // Task 4: Desktop folder e notun folder create.
  const namedFolder = text.match(/(?:folder|ফোল্ডার)\s+(?:named|name|called)\s+([a-zA-Z0-9][a-zA-Z0-9 _.-]{0,49}?)(?:[,!.?]|$)/i)
    || text.match(/([a-zA-Z0-9][a-zA-Z0-9_-]{0,49})\s+(?:(?:name\s+)?(?:ekta\s+)?)?(?:folder|ফোল্ডার)\s+(?:banao|বানাও|create|make)/i)
    || text.match(/(?:create|make)\s+(?:a\s+)?(?:folder|ফোল্ডার)\s+([a-zA-Z0-9][a-zA-Z0-9 _.-]{0,49})/i);
  if (namedFolder && /(create|make|banao|বানাও|তৈরি)/i.test(text)) {
    const name = namedFolder[1].trim().replace(/[,.!?]+$/, '');
    return { type: 'create_folder', name };
  }

  // Task 5: Website default browser e open.
  const website = text.match(/(?:open|visit|go to)\s+(https?:\/\/[^\s]+|[a-z0-9-]+(?:\.[a-z0-9-]+)+)/i)
    || text.match(/(https?:\/\/[^\s]+|[a-z0-9-]+(?:\.[a-z0-9-]+)+)\s+(?:open|kholo|khule dao|koro)/i);
  if (website) return { type: 'open_website', url: website[1].replace(/[,.!?]+$/, '') };

  return null; // Chena command na hole normal Gemini chat
}
