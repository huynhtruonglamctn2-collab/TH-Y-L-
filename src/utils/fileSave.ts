const ASK_SAVE_LOCATION_KEY = 'thuylo_gis_ask_save_location_v1';

export interface SaveLocationPromptRequest {
  blob: Blob;
  filename: string;
  mode: 'picker' | 'share' | 'rename';
}

type PromptHandler = (req: SaveLocationPromptRequest) => void;
let registeredPromptHandler: PromptHandler | null = null;

export function registerSaveLocationPromptHandler(handler: PromptHandler | null): void {
  registeredPromptHandler = handler;
}

export function loadAskSaveLocation(): boolean {
  try {
    const raw = localStorage.getItem(ASK_SAVE_LOCATION_KEY);
    if (raw === null) return true; // Enabled by default so users can choose save location
    return raw !== '0' && raw !== 'false';
  } catch {
    return true;
  }
}

export function saveAskSaveLocation(enabled: boolean): void {
  try {
    localStorage.setItem(ASK_SAVE_LOCATION_KEY, enabled ? '1' : '0');
  } catch {
    // ignore storage errors
  }
}

interface SaveFilePickerType {
  description?: string;
  accept: Record<string, string[]>;
}

interface FileSystemWritable {
  write: (data: Blob) => Promise<void>;
  close: () => Promise<void>;
}

interface FileSystemFileHandleLike {
  createWritable: () => Promise<FileSystemWritable>;
}

type WindowWithFilePicker = Window & {
  showSaveFilePicker?: (opts: {
    suggestedName?: string;
    types?: SaveFilePickerType[];
    excludeAcceptAllOption?: boolean;
  }) => Promise<FileSystemFileHandleLike>;
};

export function isIOSStandalonePWA(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent.toLowerCase();
  const isIOS =
    /iphone|ipad|ipod/.test(ua) ||
    (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1);
  const standalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true;
  return isIOS && standalone;
}

export function isMobileTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent.toLowerCase();
  return (
    /android|iphone|ipad|ipod|mobile/.test(ua) ||
    (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1)
  );
}

export function canUseNativeSaveFilePicker(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    // showSaveFilePicker is blocked in cross-origin iframes
    const inCrossOriginIframe = window.self !== window.top && (() => {
      try {
        void window.top?.location.href;
        return false;
      } catch {
        return true;
      }
    })();
    if (inCrossOriginIframe) return false;
  } catch {
    return false;
  }
  return typeof (window as WindowWithFilePicker).showSaveFilePicker === 'function';
}

function getFilePickerTypes(filename: string, fallbackMime: string): SaveFilePickerType[] {
  const lower = filename.toLowerCase();
  const dotIdx = lower.lastIndexOf('.');
  const ext = dotIdx >= 0 ? lower.slice(dotIdx) : '';

  const table: Record<string, { description: string; mime: string; ext: string }> = {
    '.pdf': { description: 'Tài liệu PDF', mime: 'application/pdf', ext: '.pdf' },
    '.png': { description: 'Hình ảnh PNG', mime: 'image/png', ext: '.png' },
    '.jpg': { description: 'Hình ảnh JPEG', mime: 'image/jpeg', ext: '.jpg' },
    '.jpeg': { description: 'Hình ảnh JPEG', mime: 'image/jpeg', ext: '.jpeg' },
    '.webp': { description: 'Hình ảnh WebP', mime: 'image/webp', ext: '.webp' },
    '.dxf': { description: 'Bản vẽ AutoCAD DXF', mime: 'application/dxf', ext: '.dxf' },
    '.xlsx': {
      description: 'Bảng tính Excel',
      mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      ext: '.xlsx',
    },
    '.csv': { description: 'Bảng dữ liệu CSV', mime: 'text/csv', ext: '.csv' },
    '.kml': {
      description: 'Bản đồ Google Earth KML',
      mime: 'application/vnd.google-earth.kml+xml',
      ext: '.kml',
    },
    '.kmz': {
      description: 'Bản đồ Google Earth KMZ',
      mime: 'application/vnd.google-earth.kmz',
      ext: '.kmz',
    },
    '.inp': { description: 'Mô hình thủy lực EPANET', mime: 'text/plain', ext: '.inp' },
    '.zip': { description: 'Gói lưu trữ ZIP', mime: 'application/zip', ext: '.zip' },
    '.json': { description: 'Tệp cấu hình JSON', mime: 'application/json', ext: '.json' },
    '.html': { description: 'Trang web HTML', mime: 'text/html', ext: '.html' },
    '.mp4': { description: 'Video MP4', mime: 'video/mp4', ext: '.mp4' },
    '.webm': { description: 'Video WebM', mime: 'video/webm', ext: '.webm' },
  };

  const spec = table[ext];
  if (spec) {
    return [
      {
        description: spec.description,
        accept: { [spec.mime]: [spec.ext] },
      },
    ];
  }
  if (ext) {
    const cleanMime = (fallbackMime || 'application/octet-stream').split(';')[0].trim() || 'application/octet-stream';
    return [
      {
        description: `Tệp ${ext.toUpperCase().slice(1)}`,
        accept: { [cleanMime]: [ext] },
      },
    ];
  }
  return [];
}

/** Standard direct anchor download (fallback / quick download) */
export function saveBlobDirect(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    if (a.parentNode) a.parentNode.removeChild(a);
  }, 500);
  // Keep Blob URL alive 60s so iOS Safari's download sheet completes reliably
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 60_000);
}

/** Save a Blob using the OS native "Save As" folder picker (Chrome / Edge desktop) */
export async function saveBlobWithNativePicker(
  blob: Blob,
  filename: string
): Promise<'saved' | 'cancelled' | 'needs_gesture' | 'unsupported'> {
  if (!canUseNativeSaveFilePicker()) return 'unsupported';
  const picker = (window as WindowWithFilePicker).showSaveFilePicker;
  if (!picker) return 'unsupported';

  try {
    const types = getFilePickerTypes(filename, blob.type);
    const handle = await picker({
      suggestedName: filename,
      ...(types.length > 0 ? { types } : {}),
    });
    const writable = await handle.createWritable();
    await writable.write(blob);
    await writable.close();
    return 'saved';
  } catch (err) {
    const name = (err as { name?: string })?.name || '';
    const msg = ((err as { message?: string })?.message || '').toLowerCase();
    if (name === 'AbortError') {
      return 'cancelled';
    }
    if (
      name === 'NotAllowedError' ||
      (name === 'SecurityError' && msg.includes('user gesture'))
    ) {
      return 'needs_gesture';
    }
    return 'unsupported';
  }
}

export function canShareFileWithOS(blob: Blob, filename: string): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') return false;
  try {
    const cleanMime = (blob.type || 'application/octet-stream').split(';')[0].trim() || 'application/octet-stream';
    const file = new File([blob], filename, { type: cleanMime });
    const nav = navigator as Navigator & { canShare?: (data: ShareData) => boolean };
    return !nav.canShare || nav.canShare({ files: [file] });
  } catch {
    return false;
  }
}

/** Share / Save a Blob via mobile OS native sheet (iOS Save to Files / Android Files / Zalo / Drive) */
export async function shareBlobWithOS(
  blob: Blob,
  filename: string
): Promise<'shared' | 'cancelled' | 'needs_gesture' | 'unsupported'> {
  if (!canShareFileWithOS(blob, filename)) return 'unsupported';
  try {
    const cleanMime = (blob.type || 'application/octet-stream').split(';')[0].trim() || 'application/octet-stream';
    const file = new File([blob], filename, { type: cleanMime });
    await navigator.share({ files: [file], title: filename });
    return 'shared';
  } catch (err) {
    const name = (err as { name?: string })?.name || '';
    if (name === 'AbortError') {
      return 'cancelled';
    }
    if (name === 'NotAllowedError') {
      return 'needs_gesture';
    }
    return 'unsupported';
  }
}

/**
 * Universal file saver used by every export/download in ThủyLộ GIS:
 * - Desktop Chrome/Edge: opens native OS "Save As" folder picker so users choose where to save.
 * - Mobile (iPhone/Android): opens native OS Save-to-Files / Share sheet so users choose folder/Drive/Zalo.
 * - If user gesture expired after slow async PDF/ZIP generation, opens SaveFileLocationModal for 1-tap fresh gesture.
 * - Respects user preference ("Hỏi vị trí lưu khi tải tệp" in Settings).
 */
export function smartSaveFile(blob: Blob, filename: string): void {
  const askLocation = loadAskSaveLocation();

  if (askLocation) {
    // 1. Desktop browsers with native File System Access Save As dialog
    if (canUseNativeSaveFilePicker()) {
      void saveBlobWithNativePicker(blob, filename).then((status) => {
        if (status === 'saved' || status === 'cancelled') return;
        if (status === 'needs_gesture' && registeredPromptHandler) {
          registeredPromptHandler({ blob, filename, mode: 'picker' });
          return;
        }
        saveBlobDirect(blob, filename);
      });
      return;
    }

    // 2. Mobile browsers with native File Share / Save-to-Files sheet
    if (isMobileTouchDevice() && canShareFileWithOS(blob, filename)) {
      void shareBlobWithOS(blob, filename).then((status) => {
        if (status === 'shared' || status === 'cancelled') return;
        if (status === 'needs_gesture' && registeredPromptHandler) {
          registeredPromptHandler({ blob, filename, mode: 'share' });
          return;
        }
        saveBlobDirect(blob, filename);
      });
      return;
    }

    // 3. Browsers without native folder picker / file share (e.g. Firefox/Safari desktop or custom extension on mobile)
    if (registeredPromptHandler) {
      registeredPromptHandler({ blob, filename, mode: 'rename' });
      return;
    }
  }

  // Fallback for iOS Home Screen PWA standalone mode when askLocation was disabled
  if (isIOSStandalonePWA() && canShareFileWithOS(blob, filename)) {
    void shareBlobWithOS(blob, filename).then((status) => {
      if (status === 'shared' || status === 'cancelled') return;
      saveBlobDirect(blob, filename);
    });
    return;
  }

  saveBlobDirect(blob, filename);
}
