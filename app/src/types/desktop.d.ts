// Siya-r desktop task er allowed type gulo.
export type DesktopCommand =
  | { type: 'open_folder'; folder: 'desktop' | 'downloads' | 'documents' | 'home' }
  | { type: 'create_text_file'; filename: string; content: string }
  | { type: 'create_folder'; name: string }
  | { type: 'open_website'; url: string }
  | { type: 'open_calculator' };

// Electron theke task result.
export interface DesktopTaskResult { success: boolean; message: string; }

// React sudhu preload er safe API pabe.
declare global {
  interface Window {
    siyaDesktop?: {
      isDesktop: boolean;
      platform: string;
      electronVersion: string;
      runTask: (command: DesktopCommand) => Promise<DesktopTaskResult>;
    };
  }
}

export {};
