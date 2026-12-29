import { useCallback, useEffect, useState } from 'react';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

type Listener = () => void;

let cachedDeferredPrompt: BeforeInstallPromptEvent | null = null;
let cachedIsInstalled = false;
let initialized = false;
const listeners = new Set<Listener>();

function notifyListeners() {
  listeners.forEach((fn) => fn());
}

function detectStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

function detectIOS(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent.toLowerCase();
  const isIPhoneIPadIPod = /iphone|ipad|ipod/.test(ua);
  // iPadOS 13+ reports Macintosh in userAgent with touch points > 1
  const isIPadOSDesktopUA =
    window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1;
  return isIPhoneIPadIPod || isIPadOSDesktopUA;
}

function detectInIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

function detectInAppBrowser(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent || '';
  return /Zalo|FBAN|FBAV|FB_IAB|Instagram|Line\/|Messenger/i.test(ua);
}

/**
 * Attaches global PWA install listeners as early as possible (before React mounts/hydrates)
 * so the browser's one-shot `beforeinstallprompt` event is never missed.
 */
export function initPWAInstallListener(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  cachedIsInstalled = detectStandalone();

  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    cachedDeferredPrompt = e as BeforeInstallPromptEvent;
    notifyListeners();
  });

  window.addEventListener('appinstalled', () => {
    cachedIsInstalled = true;
    cachedDeferredPrompt = null;
    notifyListeners();
  });

  const mediaQuery = window.matchMedia('(display-mode: standalone)');
  const handleDisplayModeChange = () => {
    cachedIsInstalled = detectStandalone();
    if (cachedIsInstalled) {
      cachedDeferredPrompt = null;
    }
    notifyListeners();
  };
  if (typeof mediaQuery.addEventListener === 'function') {
    mediaQuery.addEventListener('change', handleDisplayModeChange);
  }
}

// Auto-initialize on module import
initPWAInstallListener();

export function usePWAInstall() {
  const [, setTick] = useState(0);
  const [isIOS] = useState<boolean>(() => detectIOS());
  const [isInIframe] = useState<boolean>(() => detectInIframe());
  const [isInAppBrowser] = useState<boolean>(() => detectInAppBrowser());

  useEffect(() => {
    initPWAInstallListener();
    const onChange = () => setTick((t) => t + 1);
    listeners.add(onChange);
    // Sync immediately in case event fired before effect ran
    onChange();
    return () => {
      listeners.delete(onChange);
    };
  }, []);

  const install = useCallback(async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    const promptEvent = cachedDeferredPrompt;
    if (!promptEvent) return 'unavailable';
    try {
      await promptEvent.prompt();
      const { outcome } = await promptEvent.userChoice;
      // Per spec, BeforeInstallPromptEvent can only be used once
      cachedDeferredPrompt = null;
      if (outcome === 'accepted') {
        cachedIsInstalled = true;
      }
      notifyListeners();
      return outcome;
    } catch {
      cachedDeferredPrompt = null;
      notifyListeners();
      return 'unavailable';
    }
  }, []);

  return {
    isInstallable: !!cachedDeferredPrompt && !cachedIsInstalled,
    isInstalled: cachedIsInstalled,
    isIOS,
    isInIframe,
    isInAppBrowser,
    install,
  };
}
