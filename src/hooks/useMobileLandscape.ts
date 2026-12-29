import { useCallback, useEffect, useState } from 'react';

function checkMobileLandscape(): boolean {
  if (typeof window === 'undefined') return false;
  return window.innerWidth > window.innerHeight && window.innerHeight <= 540;
}

function checkTouchOrSmallScreen(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(pointer: coarse)').matches ||
    Math.min(window.innerWidth, window.innerHeight) <= 900
  );
}

export interface MobileLandscapeState {
  /** True when the viewport is in phone landscape (width > height and height <= 540px) */
  isMobileLandscape: boolean;
  /** True when orientation lock / fullscreen landscape was toggled by the user */
  isLandscapeLocked: boolean;
  /** True on touch/mobile devices or compact viewports */
  isMobileDevice: boolean;
  /** Toggle landscape working mode (uses Fullscreen + Screen Orientation API when supported) */
  toggleLandscapeMode: () => Promise<{
    locked: boolean;
    message: string;
    tone?: 'info' | 'warn';
  }>;
}

type OrientationWithLock = ScreenOrientation & {
  lock?: (orientation: 'landscape' | 'portrait' | 'any') => Promise<void>;
  unlock?: () => void;
};

export function useMobileLandscape(): MobileLandscapeState {
  const [isMobileLandscape, setIsMobileLandscape] = useState<boolean>(() => checkMobileLandscape());
  const [isMobileDevice, setIsMobileDevice] = useState<boolean>(() => checkTouchOrSmallScreen());
  const [isLandscapeLocked, setIsLandscapeLocked] = useState<boolean>(false);

  useEffect(() => {
    const update = () => {
      setIsMobileLandscape(checkMobileLandscape());
      setIsMobileDevice(checkTouchOrSmallScreen());
      if (!document.fullscreenElement) {
        setIsLandscapeLocked(false);
      }
    };
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    document.addEventListener('fullscreenchange', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
      document.removeEventListener('fullscreenchange', update);
    };
  }, []);

  const toggleLandscapeMode = useCallback(async () => {
    const orientation =
      typeof screen !== 'undefined' ? (screen.orientation as OrientationWithLock | undefined) : undefined;
    const docEl = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    const doc = document as Document & {
      webkitExitFullscreen?: () => Promise<void> | void;
      webkitFullscreenElement?: Element | null;
    };

    // If currently locked/fullscreen landscape -> unlock and exit back to natural orientation
    if (isLandscapeLocked || Boolean(doc.fullscreenElement || doc.webkitFullscreenElement)) {
      try {
        orientation?.unlock?.();
      } catch {
        // ignore unlock errors
      }
      try {
        if (doc.fullscreenElement && doc.exitFullscreen) {
          await doc.exitFullscreen();
        } else if (doc.webkitFullscreenElement && doc.webkitExitFullscreen) {
          await doc.webkitExitFullscreen();
        }
      } catch {
        // ignore exit fullscreen errors
      }
      setIsLandscapeLocked(false);
      return {
        locked: false,
        message: 'Đã tắt khóa xoay ngang — màn hình xoay tự do theo máy.',
        tone: 'info' as const,
      };
    }

    // Attempt Fullscreen (required by Chrome Android before screen.orientation.lock)
    let enteredFullscreen = false;
    try {
      if (docEl.requestFullscreen) {
        await docEl.requestFullscreen();
        enteredFullscreen = true;
      } else if (docEl.webkitRequestFullscreen) {
        await docEl.webkitRequestFullscreen();
        enteredFullscreen = true;
      }
    } catch {
      // Fullscreen may be blocked on iOS Safari or iframes — continue gracefully
    }

    // Attempt native Screen Orientation lock('landscape')
    if (orientation && typeof orientation.lock === 'function') {
      try {
        await orientation.lock('landscape');
        setIsLandscapeLocked(true);
        return {
          locked: true,
          message: 'Đã xoay ngang toàn màn hình để làm việc.',
          tone: 'info' as const,
        };
      } catch {
        // iOS Safari / desktop browsers reject orientation.lock
      }
    }

    if (enteredFullscreen) {
      setIsLandscapeLocked(true);
      return {
        locked: true,
        message: checkMobileLandscape()
          ? 'Đã bật toàn màn hình ngang để làm việc.'
          : 'Đã bật toàn màn hình — xoay ngang điện thoại để mở rộng khung làm việc.',
        tone: 'info' as const,
      };
    }

    return {
      locked: false,
      message: checkMobileLandscape()
        ? 'Đang ở chế độ làm việc ngang — giao diện đã tối ưu gọn 2 bên.'
        : 'Hãy xoay ngang điện thoại (tắt Khóa xoay màn hình) — giao diện sẽ tự tối ưu chế độ ngang.',
      tone: 'info' as const,
    };
  }, [isLandscapeLocked]);

  return {
    isMobileLandscape,
    isLandscapeLocked,
    isMobileDevice,
    toggleLandscapeMode,
  };
}
