import { DEFAULT_WAYBACK_RELEASE_ID } from '../data/waybackReleases';
import { BasemapType, GeoPhoto, GPSFilterConfig, PipeMediaItem, SurveyProject } from '../types/survey';

const DB_NAME = 'thuylo_gis_db';
const DB_VERSION = 2;
const STORE_PROJECTS = 'projects';
const STORE_PHOTOS = 'photos';
const STORE_PIPE_MEDIA = 'pipe_media';
const SETTINGS_KEY = 'thuylo_gis_settings_v1';

export interface AppSettings {
  provinceId: string;
  zone: 3 | 6;
  activeProjectId: string | null;
  defaultBasemap: BasemapType;
  waybackReleaseId: string;
  showWaybackLabels: boolean;
  coordDisplay: 'vn2000' | 'wgs84';
  showPointLabels: boolean;
  pointPrefix: string;
  routeColor: string;
  autoFetchDem: boolean;
  gpsFilter: GPSFilterConfig;
}

export const ROUTE_COLOR_PRESETS: string[] = [
  '#0EA5E9',
  '#22C55E',
  '#FACC15',
  '#F97316',
  '#EF4444',
  '#A855F7',
  '#EC4899',
  '#FFFFFF',
];

export const DEFAULT_SETTINGS: AppSettings = {
  provinceId: 'binh-thuan',
  zone: 3,
  activeProjectId: null,
  defaultBasemap: 'hybrid_carto',
  waybackReleaseId: DEFAULT_WAYBACK_RELEASE_ID,
  showWaybackLabels: true,
  coordDisplay: 'vn2000',
  showPointLabels: true,
  pointPrefix: 'C',
  routeColor: '#0EA5E9',
  autoFetchDem: true,
  gpsFilter: {
    minDistanceMeters: 5,
    maxAccuracyMeters: 15,
    minSpeedMps: 0.45,
    rdpToleranceMeters: 1.2,
  },
};

const FALLBACK_PROJECTS_KEY = 'thuylo_gis_projects_fallback_v1';
const memoryProjects = new Map<string, SurveyProject>();
const memoryPhotos = new Map<string, GeoPhoto>();
const memoryPipeMedia = new Map<string, PipeMediaItem>();

function readFallbackProjects(): SurveyProject[] {
  try {
    const raw = localStorage.getItem(FALLBACK_PROJECTS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as SurveyProject[];
      if (Array.isArray(parsed)) {
        parsed.forEach((p) => memoryProjects.set(p.id, p));
      }
    }
  } catch {
    // ignore storage quota / private mode errors
  }
  return Array.from(memoryProjects.values()).sort((a, b) => b.updatedAt - a.updatedAt);
}

function writeFallbackProjects(): void {
  try {
    // Keep localStorage emergency fallback compact (< 5MB) if IndexedDB is unavailable
    const list = Array.from(memoryProjects.values()).map((proj) => {
      if (!proj.referenceLayers || proj.referenceLayers.length === 0) return proj;
      const lightRefs = proj.referenceLayers.filter((rl) => rl.features.length <= 1500);
      return lightRefs.length === proj.referenceLayers.length
        ? proj
        : { ...proj, referenceLayers: lightRefs };
    });
    localStorage.setItem(FALLBACK_PROJECTS_KEY, JSON.stringify(list));
  } catch {
    // ignore quota errors; memoryProjects still holds session data
  }
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        reject(new Error('IndexedDB open timed out'));
      }
    }, 3500);

    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
          db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_PHOTOS)) {
          const photoStore = db.createObjectStore(STORE_PHOTOS, { keyPath: 'id' });
          photoStore.createIndex('projectId', 'projectId', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORE_PIPE_MEDIA)) {
          const mediaStore = db.createObjectStore(STORE_PIPE_MEDIA, { keyPath: 'id' });
          mediaStore.createIndex('projectId', 'projectId', { unique: false });
          mediaStore.createIndex('pipeKey', 'pipeKey', { unique: false });
        }
      };
      req.onsuccess = () => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(req.result);
        }
      };
      req.onerror = () => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(req.error || new Error('IndexedDB error'));
        }
      };
      req.onblocked = () => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(new Error('IndexedDB blocked'));
        }
      };
    } catch (err) {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(err);
      }
    }
  });
}

export async function loadAllProjects(): Promise<SurveyProject[]> {
  try {
    const db = await openDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_PROJECTS, 'readonly');
      const req = tx.objectStore(STORE_PROJECTS).getAll();
      req.onsuccess = () => {
        const list = (req.result as SurveyProject[]) || [];
        list.sort((a, b) => b.updatedAt - a.updatedAt);
        resolve(list);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return readFallbackProjects();
  }
}

export async function saveProject(project: SurveyProject): Promise<void> {
  memoryProjects.set(project.id, project);
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_PROJECTS, 'readwrite');
      tx.objectStore(STORE_PROJECTS).put(project);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    writeFallbackProjects();
  }
}

export async function deleteProjectById(projectId: string): Promise<void> {
  memoryProjects.delete(projectId);
  for (const [key, ph] of memoryPhotos.entries()) {
    if (ph.projectId === projectId) memoryPhotos.delete(key);
  }
  for (const [key, m] of memoryPipeMedia.entries()) {
    if (m.projectId === projectId) memoryPipeMedia.delete(key);
  }
  try {
    const db = await openDB();
    const storeNames = db.objectStoreNames.contains(STORE_PIPE_MEDIA)
      ? [STORE_PROJECTS, STORE_PHOTOS, STORE_PIPE_MEDIA]
      : [STORE_PROJECTS, STORE_PHOTOS];
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(storeNames, 'readwrite');
      tx.objectStore(STORE_PROJECTS).delete(projectId);
      const idx = tx.objectStore(STORE_PHOTOS).index('projectId');
      const req = idx.getAllKeys(projectId);
      req.onsuccess = () => {
        for (const key of req.result) {
          tx.objectStore(STORE_PHOTOS).delete(key);
        }
      };
      if (db.objectStoreNames.contains(STORE_PIPE_MEDIA)) {
        const mIdx = tx.objectStore(STORE_PIPE_MEDIA).index('projectId');
        const mReq = mIdx.getAllKeys(projectId);
        mReq.onsuccess = () => {
          for (const key of mReq.result) {
            tx.objectStore(STORE_PIPE_MEDIA).delete(key);
          }
        };
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    writeFallbackProjects();
  }
}

export async function loadPhotosByProject(projectId: string): Promise<GeoPhoto[]> {
  try {
    const db = await openDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_PHOTOS, 'readonly');
      const idx = tx.objectStore(STORE_PHOTOS).index('projectId');
      const req = idx.getAll(projectId);
      req.onsuccess = () => {
        const list = (req.result as GeoPhoto[]) || [];
        list.sort((a, b) => b.createdAt - a.createdAt);
        resolve(list);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return Array.from(memoryPhotos.values())
      .filter((ph) => ph.projectId === projectId)
      .sort((a, b) => b.createdAt - a.createdAt);
  }
}

export async function savePhoto(photo: GeoPhoto): Promise<void> {
  memoryPhotos.set(photo.id, photo);
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_PHOTOS, 'readwrite');
      tx.objectStore(STORE_PHOTOS).put(photo);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Kept in memoryPhotos for current session when IndexedDB is unavailable
  }
}

export async function deletePhotoById(photoId: string): Promise<void> {
  memoryPhotos.delete(photoId);
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_PHOTOS, 'readwrite');
      tx.objectStore(STORE_PHOTOS).delete(photoId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

export async function loadPipeMediaByProject(projectId: string): Promise<PipeMediaItem[]> {
  try {
    const db = await openDB();
    if (!db.objectStoreNames.contains(STORE_PIPE_MEDIA)) return [];
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_PIPE_MEDIA, 'readonly');
      const idx = tx.objectStore(STORE_PIPE_MEDIA).index('projectId');
      const req = idx.getAll(projectId);
      req.onsuccess = () => {
        const list = (req.result as PipeMediaItem[]) || [];
        list.sort((a, b) => b.createdAt - a.createdAt);
        resolve(list);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return Array.from(memoryPipeMedia.values())
      .filter((m) => m.projectId === projectId)
      .sort((a, b) => b.createdAt - a.createdAt);
  }
}

export async function savePipeMedia(item: PipeMediaItem): Promise<void> {
  memoryPipeMedia.set(item.id, item);
  try {
    const db = await openDB();
    if (!db.objectStoreNames.contains(STORE_PIPE_MEDIA)) return;
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_PIPE_MEDIA, 'readwrite');
      tx.objectStore(STORE_PIPE_MEDIA).put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Kept in memoryPipeMedia for session when IndexedDB unavailable
  }
}

export async function deletePipeMediaById(mediaId: string): Promise<void> {
  memoryPipeMedia.delete(mediaId);
  try {
    const db = await openDB();
    if (!db.objectStoreNames.contains(STORE_PIPE_MEDIA)) return;
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_PIPE_MEDIA, 'readwrite');
      tx.objectStore(STORE_PIPE_MEDIA).delete(mediaId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

/** Ghi đè nguyên tử 1 dự án + toàn bộ ảnh đi kèm (xóa ảnh cũ của dự án đó rồi lưu bộ ảnh mới) */
export async function replaceProjectAndPhotos(
  project: SurveyProject,
  photos: GeoPhoto[]
): Promise<void> {
  memoryProjects.set(project.id, project);
  for (const [key, ph] of memoryPhotos.entries()) {
    if (ph.projectId === project.id) memoryPhotos.delete(key);
  }
  for (const ph of photos) {
    memoryPhotos.set(ph.id, { ...ph, projectId: project.id });
  }
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_PROJECTS, STORE_PHOTOS], 'readwrite');
      tx.objectStore(STORE_PROJECTS).put(project);

      const photoStore = tx.objectStore(STORE_PHOTOS);
      const idx = photoStore.index('projectId');
      const req = idx.getAllKeys(project.id);
      req.onsuccess = () => {
        for (const key of req.result) {
          photoStore.delete(key);
        }
        for (const ph of photos) {
          photoStore.put({ ...ph, projectId: project.id });
        }
      };

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    writeFallbackProjects();
  }
}

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      gpsFilter: {
        ...DEFAULT_SETTINGS.gpsFilter,
        ...(parsed.gpsFilter || {}),
      },
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage quota
  }
}

/**
 * Làm mới cứng ứng dụng trên điện thoại (tương đương Ctrl+Shift+R):
 * hủy Service Worker, xóa bộ nhớ đệm ứng dụng và tải lại bản mới nhất.
 * Nếu clearLocalData = true, xóa luôn toàn bộ dữ liệu dự án, ảnh, cài đặt & tile offline lưu trên máy.
 */
export async function hardRefreshApp(clearLocalData = false): Promise<void> {
  // 1. Unregister all service workers so old sw.js stops serving stale bundles
  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    try {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((reg) => reg.unregister().catch(() => false)));
    } catch {
      // ignore
    }
  }

  // 2. Delete Cache Storage entries (preserve downloaded offline tiles unless wiping local data)
  if (typeof caches !== 'undefined') {
    try {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((k) => clearLocalData || k !== 'thuylo-gis-tiles-v1')
          .map((k) => caches.delete(k).catch(() => false))
      );
    } catch {
      // ignore
    }
  }

  // 3. Optionally wipe localStorage settings + IndexedDB database
  if (clearLocalData) {
    try {
      const toRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith('thuylo_')) {
          toRemove.push(key);
        }
      }
      toRemove.forEach((k) => localStorage.removeItem(k));
    } catch {
      // ignore
    }

    if (typeof indexedDB !== 'undefined') {
      await new Promise<void>((resolve) => {
        try {
          const req = indexedDB.deleteDatabase(DB_NAME);
          const done = () => resolve();
          req.onsuccess = done;
          req.onerror = done;
          req.onblocked = done;
          setTimeout(done, 1500);
        } catch {
          resolve();
        }
      });
    }
  }

  // 4. Reload with cache-busting query param so mobile browsers bypass HTTP disk cache
  const nextUrl = new URL(window.location.href);
  nextUrl.searchParams.set('_r', String(Date.now()));
  window.location.replace(nextUrl.toString());
}

export interface DeviceStorageSummary {
  projectCount: number;
  pointCount: number;
  photoCount: number;
  pipeMediaCount: number;
  dxfLayerCount: number;
  usageBytes: number | null;
  quotaBytes: number | null;
  usagePercent: number | null;
  estimatedFromRecords: boolean;
  persisted: boolean | null;
  details: {
    indexedDbBytes: number | null;
    cachesBytes: number | null;
  };
}

/** Định dạng dung lượng kiểu Việt Nam (VD: 0,2 MB · 10,7 GB) */
export function formatStorageBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) {
    return `${kb < 10 ? kb.toFixed(1).replace('.', ',') : Math.round(kb)} KB`;
  }
  const mb = kb / 1024;
  if (mb < 1024) {
    return `${mb.toFixed(1).replace('.', ',')} MB`;
  }
  const gb = mb / 1024;
  return `${gb.toFixed(1).replace('.', ',')} GB`;
}

/** Đo dung lượng bộ nhớ hiện dùng & hạn mức trình duyệt cấp cho ứng dụng trên thiết bị */
export async function getDeviceStorageSummary(): Promise<DeviceStorageSummary> {
  const projects = await loadAllProjects();
  let pointCount = 0;
  let dxfLayerCount = 0;
  for (const p of projects) {
    pointCount += p.points.length;
    for (const br of p.branches || []) pointCount += br.points.length;
    pointCount += (p.standalonePoints || []).length;
    dxfLayerCount += (p.referenceLayers || []).length;
  }

  let photoCount = memoryPhotos.size;
  let pipeMediaCount = memoryPipeMedia.size;
  try {
    const db = await openDB();
    photoCount = await new Promise<number>((resolve) => {
      try {
        const tx = db.transaction(STORE_PHOTOS, 'readonly');
        const req = tx.objectStore(STORE_PHOTOS).count();
        req.onsuccess = () => resolve(typeof req.result === 'number' ? req.result : 0);
        req.onerror = () => resolve(memoryPhotos.size);
      } catch {
        resolve(memoryPhotos.size);
      }
    });
    if (db.objectStoreNames.contains(STORE_PIPE_MEDIA)) {
      pipeMediaCount = await new Promise<number>((resolve) => {
        try {
          const tx = db.transaction(STORE_PIPE_MEDIA, 'readonly');
          const req = tx.objectStore(STORE_PIPE_MEDIA).count();
          req.onsuccess = () => resolve(typeof req.result === 'number' ? req.result : 0);
          req.onerror = () => resolve(memoryPipeMedia.size);
        } catch {
          resolve(memoryPipeMedia.size);
        }
      });
    }
  } catch {
    // fallback to in-memory counts
  }

  let usageBytes: number | null = null;
  let quotaBytes: number | null = null;
  let indexedDbBytes: number | null = null;
  let cachesBytes: number | null = null;
  let estimatedFromRecords = false;
  let persisted: boolean | null = null;

  if (typeof navigator !== 'undefined' && navigator.storage) {
    try {
      if (typeof navigator.storage.estimate === 'function') {
        const est = (await navigator.storage.estimate()) as StorageEstimate & {
          usageDetails?: { indexedDB?: number; caches?: number };
        };
        if (typeof est.usage === 'number' && Number.isFinite(est.usage)) {
          usageBytes = est.usage;
        }
        if (typeof est.quota === 'number' && Number.isFinite(est.quota) && est.quota > 0) {
          quotaBytes = est.quota;
        }
        if (est.usageDetails) {
          if (typeof est.usageDetails.indexedDB === 'number') {
            indexedDbBytes = est.usageDetails.indexedDB;
          }
          if (typeof est.usageDetails.caches === 'number') {
            cachesBytes = est.usageDetails.caches;
          }
        }
      }
    } catch {
      // ignore estimate failures
    }

    try {
      if (typeof navigator.storage.persisted === 'function') {
        persisted = await navigator.storage.persisted();
      }
    } catch {
      // ignore persisted failures
    }
  }

  // Fallback ước lượng sơ bộ nếu trình duyệt không hỗ trợ Storage Estimate API
  if (usageBytes === null) {
    estimatedFromRecords = true;
    try {
      let lsBytes = 0;
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k) lsBytes += (k.length + (localStorage.getItem(k)?.length || 0)) * 2;
      }
      const projBytes = new Blob([JSON.stringify(projects)]).size;
      usageBytes = lsBytes + projBytes;
    } catch {
      usageBytes = 0;
    }
  }

  const usagePercent =
    usageBytes !== null && quotaBytes !== null && quotaBytes > 0
      ? Math.min(100, (usageBytes / quotaBytes) * 100)
      : null;

  return {
    projectCount: projects.length,
    pointCount,
    photoCount,
    pipeMediaCount,
    dxfLayerCount,
    usageBytes,
    quotaBytes,
    usagePercent,
    estimatedFromRecords,
    persisted,
    details: {
      indexedDbBytes,
      cachesBytes,
    },
  };
}

/** Yêu cầu trình duyệt bảo vệ dữ liệu cục bộ (tránh tự xóa khi bộ nhớ máy thấp) */
export async function requestPersistentStorage(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) return false;
  try {
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

