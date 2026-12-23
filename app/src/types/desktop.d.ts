// Electron preload-এর নিরাপদ desktop API-এর TypeScript type।
export {};

declare global {
  interface Window {
    siyaDesktop?: {
      captureScreen: () => Promise<{ ok: boolean; image?: string; width?: number; height?: number; actualWidth?: number; actualHeight?: number; error?: string }>;
      runAction: (action: Record<string, unknown>) => Promise<{ ok: boolean; error?: string }>;
      stop: () => Promise<{ ok: boolean }>;
      getStatus: () => Promise<{ platform: string; session: string; ydotool: boolean }>;
    };
  }
}
