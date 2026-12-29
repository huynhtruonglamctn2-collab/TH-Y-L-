import { getWaybackTileUrl } from '../data/waybackReleases';
import { BasemapType, MapBounds } from '../types/survey';

export const OFFLINE_TILE_CACHE_NAME = 'thuylo-gis-tiles-v1';
export const MAX_OFFLINE_TILES_PER_JOB = 600;

export function latLonToTileXY(lat: number, lon: number, zoom: number): { x: number; y: number } {
  const n = Math.pow(2, zoom);
  const x = Math.floor(((lon + 180) / 360) * n);
  const latRad = (Math.max(-85.0511, Math.min(85.0511, lat)) * Math.PI) / 180;
  const y = Math.floor(((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n);
  return {
    x: Math.max(0, Math.min(n - 1, x)),
    y: Math.max(0, Math.min(n - 1, y)),
  };
}

export function buildTileUrlsForBounds(
  bounds: MapBounds,
  minZoom: number,
  maxZoom: number,
  basemap: BasemapType,
  waybackReleaseId?: string
): string[] {
  const urls: string[] = [];
  const effective: BasemapType =
    basemap === 'mapbox_hybrid' || basemap === 'mapbox_satellite' ? 'hybrid_carto' : basemap;

  const zMin = Math.max(10, Math.min(18, minZoom));
  const zMax = Math.max(zMin, Math.min(18, maxZoom));

  for (let z = zMin; z <= zMax; z++) {
    const nw = latLonToTileXY(bounds.north, bounds.west, z);
    const se = latLonToTileXY(bounds.south, bounds.east, z);
    const xStart = Math.min(nw.x, se.x);
    const xEnd = Math.max(nw.x, se.x);
    const yStart = Math.min(nw.y, se.y);
    const yEnd = Math.max(nw.y, se.y);

    for (let x = xStart; x <= xEnd; x++) {
      for (let y = yStart; y <= yEnd; y++) {
        if (effective === 'satellite') {
          urls.push(
            `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`
          );
        } else if (effective === 'wayback' && waybackReleaseId) {
          urls.push(
            getWaybackTileUrl(waybackReleaseId)
              .replace('{z}', String(z))
              .replace('{y}', String(y))
              .replace('{x}', String(x))
          );
        } else if (effective === 'street') {
          urls.push(`https://tile.openstreetmap.org/${z}/${x}/${y}.png`);
        } else if (effective === 'carto') {
          urls.push(
            `https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/${z}/${y}/${x}`
          );
        } else if (effective === 'hybrid') {
          urls.push(
            `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`
          );
          urls.push(
            `https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/${z}/${y}/${x}`
          );
        } else {
          // hybrid_carto default
          urls.push(
            `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`
          );
          urls.push(
            `https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/${z}/${y}/${x}`
          );
        }
      }
    }
  }
  return urls;
}

export function estimateTileCount(
  bounds: MapBounds,
  minZoom: number,
  maxZoom: number,
  basemap: BasemapType
): { tiles: number; estimatedMB: number } {
  const effective: BasemapType =
    basemap === 'mapbox_hybrid' || basemap === 'mapbox_satellite' ? 'hybrid_carto' : basemap;
  const layers = effective === 'hybrid_carto' || effective === 'hybrid' ? 2 : 1;
  const zMin = Math.max(10, Math.min(18, minZoom));
  const zMax = Math.max(zMin, Math.min(18, maxZoom));

  let baseCount = 0;
  for (let z = zMin; z <= zMax; z++) {
    const nw = latLonToTileXY(bounds.north, bounds.west, z);
    const se = latLonToTileXY(bounds.south, bounds.east, z);
    const cols = Math.abs(se.x - nw.x) + 1;
    const rows = Math.abs(se.y - nw.y) + 1;
    baseCount += cols * rows;
  }

  const total = baseCount * layers;
  const estimatedMB = (total * 18) / 1024; // ~18 KB avg tile
  return { tiles: total, estimatedMB };
}

export interface OfflineCacheStats {
  tileCount: number;
  supported: boolean;
}

export async function getOfflineCacheStats(): Promise<OfflineCacheStats> {
  if (typeof caches === 'undefined') {
    return { tileCount: 0, supported: false };
  }
  try {
    const cache = await caches.open(OFFLINE_TILE_CACHE_NAME);
    const keys = await cache.keys();
    return { tileCount: keys.length, supported: true };
  } catch {
    return { tileCount: 0, supported: false };
  }
}

export async function clearOfflineTileCache(): Promise<void> {
  if (typeof caches === 'undefined') return;
  await caches.delete(OFFLINE_TILE_CACHE_NAME);
}

export async function downloadTilesForBounds(
  bounds: MapBounds,
  minZoom: number,
  maxZoom: number,
  basemap: BasemapType,
  waybackReleaseId: string,
  options: {
    signal?: AbortSignal;
    onProgress?: (done: number, total: number, cached: number, failed: number) => void;
  } = {}
): Promise<{ total: number; cached: number; skipped: number; failed: number; aborted: boolean }> {
  if (typeof caches === 'undefined') {
    throw new Error('Trình duyệt không hỗ trợ Cache Storage ngoại tuyến.');
  }

  const allUrls = buildTileUrlsForBounds(bounds, minZoom, maxZoom, basemap, waybackReleaseId);
  const urls = allUrls.slice(0, MAX_OFFLINE_TILES_PER_JOB);
  const cache = await caches.open(OFFLINE_TILE_CACHE_NAME);

  let done = 0;
  let cached = 0;
  let skipped = 0;
  let failed = 0;
  let cursor = 0;
  let aborted = false;

  const CONCURRENCY = 6;

  const worker = async () => {
    while (cursor < urls.length) {
      if (options.signal?.aborted) {
        aborted = true;
        return;
      }
      const url = urls[cursor++];
      try {
        const existing = await cache.match(url);
        if (existing) {
          skipped += 1;
        } else {
          const res = await fetch(url, { signal: options.signal, mode: 'cors' });
          if (res && res.ok) {
            await cache.put(url, res.clone());
            cached += 1;
          } else {
            failed += 1;
          }
        }
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') {
          aborted = true;
          return;
        }
        failed += 1;
      } finally {
        done += 1;
        options.onProgress?.(done, urls.length, cached, failed);
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, urls.length) }, worker));
  return { total: urls.length, cached, skipped, failed, aborted };
}
