// Siya-r allowlisted desktop task type.
export type DesktopCommand =
  | { type: 'open_folder'; folder: 'desktop' | 'downloads' | 'documents' | 'home' }
  | { type: 'create_text_file'; filename: string; content: string }
  | { type: 'create_folder'; name: string }
  | { type: 'open_website'; url: string }
  | { type: 'open_calculator' };

export interface DesktopTaskResult { success: boolean; message: string; }
export interface ScreenCapture { mimeType: 'image/jpeg'; data: string; width: number; height: number; screenWidth: number; screenHeight: number; }
export interface VisualPlan { complete: boolean; explanation: string; actions: AutomationAction[]; }

// Human-like desktop automation action types.
export type AutomationAction =
  | { type: 'visual_task'; task: string }
  | { type: 'open_app'; name: string }
  | { type: 'open_url'; url: string }
  | { type: 'move_mouse'; x: number; y: number }
  | { type: 'drag_mouse'; fromX: number; fromY: number; toX: number; toY: number }
  | { type: 'click'; button?: 'left' | 'right' | 'middle'; double?: boolean }
  | { type: 'type_text'; text: string }
  | { type: 'press_key'; key: string }
  | { type: 'hotkey'; name: string }
  | { type: 'scroll'; direction: 'up' | 'down' | 'left' | 'right'; amount?: number }
  | { type: 'select_all' }
  | { type: 'close_window' }
  | { type: 'delete_file'; path: string }
  | { type: 'install_package'; name: string };

declare global {
  interface Window {
    siyaDesktop?: {
      isDesktop: boolean;
      platform: string;
      electronVersion: string;
      runTask: (command: DesktopCommand) => Promise<DesktopTaskResult>;
      automate: (action: AutomationAction) => Promise<DesktopTaskResult>;
      stopAutomation: () => Promise<DesktopTaskResult>;
      captureScreen: () => Promise<ScreenCapture>;
    };
  }
}
export {};
