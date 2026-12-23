export type Platform = 'electron' | 'ios' | 'android' | 'windows' | 'web';

// Extend Window interface to avoid TypeScript errors on non-standard globals
declare global {
    interface Window {
        opera?: string;
        process?: {
            type?: string;
        };
    }
}

export function getPlatform(): Platform {
    // Guard for Server-Side Rendering (SSR) environments like Next.js
    if (typeof window === 'undefined' || typeof navigator === 'undefined') {
        return 'web';
    }

    const ua = navigator.userAgent || navigator.vendor || window.opera || '';

    // 1. Check Electron first (since its User-Agent also contains Windows/Mac)
    const isElectron =
        window.process?.type === 'renderer' ||
        /electron/i.test(ua);

    if (isElectron) {
        return 'electron';
    }

    // 2. Check iOS (includes iPads masquerading as macOS)
    const isIOS =
        /iPad|iPhone|iPod/.test(ua) ||
        (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

    if (isIOS) {
        return 'ios';
    }

    // 3. Check Android
    if (/android/i.test(ua)) {
        return 'android';
    }

    // 4. Check Windows (Desktop Browser)
    if (/Win/i.test(navigator.platform) || /Windows/i.test(ua)) {
        return 'windows';
    }

    // 5. Fallback for macOS, Linux, or ChromeOS browsers
    return 'web';
}
