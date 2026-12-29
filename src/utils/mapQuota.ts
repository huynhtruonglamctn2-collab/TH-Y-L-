import { BasemapType } from '../types/survey';

const QUOTA_CONFIG_KEY = 'thuylo_gis_map_quota_cfg_v1';
const QUOTA_USAGE_KEY = 'thuylo_gis_map_quota_usage_v1';
const USER_MAPBOX_TOKEN_KEY = 'thuylo_gis_mapbox_token_v1';

export interface MapQuotaConfig {
  monthlyLimit: number;
  warnPercent: number;
  criticalPercent: number;
  autoFallbackOnLimit: boolean;
}

export interface MapQuotaUsage {
  month: string; // YYYY-MM
  mapboxLoads: number;
  freeLoads: number;
  lastLoadedAt: number | null;
  byBasemap: Record<string, number>;
}

export type QuotaAlertLevel = 'ok' | 'warn' | 'critical' | 'limit';

export const DEFAULT_QUOTA_CONFIG: MapQuotaConfig = {
  monthlyLimit: 50000,
  warnPercent: 70,
  criticalPercent: 90,
  autoFallbackOnLimit: true,
};

export function loadUserMapboxToken(): string {
  try {
    const raw = localStorage.getItem(USER_MAPBOX_TOKEN_KEY) || '';
    const token = raw.trim();
    if (!token || token === 'YOUR_MAPBOX_ACCESS_TOKEN') return '';
    return token;
  } catch {
    return '';
  }
}

export function saveUserMapboxToken(token: string): void {
  try {
    const clean = token.trim();
    if (!clean) {
      localStorage.removeItem(USER_MAPBOX_TOKEN_KEY);
    } else {
      localStorage.setItem(USER_MAPBOX_TOKEN_KEY, clean);
    }
  } catch {
    // ignore storage quota
  }
}

export function clearUserMapboxToken(): void {
  try {
    localStorage.removeItem(USER_MAPBOX_TOKEN_KEY);
  } catch {
    // ignore
  }
}

export function validateMapboxPublicToken(raw: string): {
  valid: boolean;
  token: string;
  error?: string;
} {
  const token = raw.trim();
  if (!token) {
    return { valid: false, token: '', error: 'Vui lòng dán Mapbox Access Token.' };
  }
  if (token.startsWith('sk.')) {
    return {
      valid: false,
      token,
      error: 'Không dùng khóa bí mật (sk.). Hãy dán khóa công khai bắt đầu bằng pk.',
    };
  }
  if (!token.startsWith('pk.') || token.length < 24 || /\s/.test(token)) {
    return {
      valid: false,
      token,
      error: 'Token không đúng định dạng Mapbox công khai (phải bắt đầu bằng pk. và không có khoảng trắng).',
    };
  }
  return { valid: true, token };
}

export function getMapboxAccessToken(): string {
  const userToken = loadUserMapboxToken();
  if (userToken) return userToken;
  const raw = (import.meta.env.VITE_MAPBOX_ACCESS_TOKEN as string | undefined) || '';
  const token = raw.trim();
  if (!token || token === 'YOUR_MAPBOX_ACCESS_TOKEN') return '';
  return token;
}

export function isMapboxConfigured(): boolean {
  return Boolean(getMapboxAccessToken());
}

export function getCurrentMonthKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function createEmptyUsage(month = getCurrentMonthKey()): MapQuotaUsage {
  return {
    month,
    mapboxLoads: 0,
    freeLoads: 0,
    lastLoadedAt: null,
    byBasemap: {},
  };
}

export function loadMapQuotaConfig(): MapQuotaConfig {
  try {
    const raw = localStorage.getItem(QUOTA_CONFIG_KEY);
    if (!raw) return DEFAULT_QUOTA_CONFIG;
    const parsed = JSON.parse(raw) as Partial<MapQuotaConfig>;
    return {
      monthlyLimit:
        typeof parsed.monthlyLimit === 'number' && parsed.monthlyLimit > 0
          ? parsed.monthlyLimit
          : DEFAULT_QUOTA_CONFIG.monthlyLimit,
      warnPercent:
        typeof parsed.warnPercent === 'number' && parsed.warnPercent >= 10 && parsed.warnPercent <= 95
          ? parsed.warnPercent
          : DEFAULT_QUOTA_CONFIG.warnPercent,
      criticalPercent:
        typeof parsed.criticalPercent === 'number' &&
        parsed.criticalPercent >= 20 &&
        parsed.criticalPercent <= 100
          ? parsed.criticalPercent
          : DEFAULT_QUOTA_CONFIG.criticalPercent,
      autoFallbackOnLimit:
        typeof parsed.autoFallbackOnLimit === 'boolean'
          ? parsed.autoFallbackOnLimit
          : DEFAULT_QUOTA_CONFIG.autoFallbackOnLimit,
    };
  } catch {
    return DEFAULT_QUOTA_CONFIG;
  }
}

export function saveMapQuotaConfig(config: MapQuotaConfig): void {
  try {
    localStorage.setItem(QUOTA_CONFIG_KEY, JSON.stringify(config));
  } catch {
    // ignore storage quota
  }
}

export function loadMapQuotaUsage(): MapQuotaUsage {
  const currentMonth = getCurrentMonthKey();
  try {
    const raw = localStorage.getItem(QUOTA_USAGE_KEY);
    if (!raw) return createEmptyUsage(currentMonth);
    const parsed = JSON.parse(raw) as Partial<MapQuotaUsage>;
    // Tự đặt lại khi sang tháng mới
    if (parsed.month !== currentMonth) {
      const fresh = createEmptyUsage(currentMonth);
      saveMapQuotaUsage(fresh);
      return fresh;
    }
    return {
      month: currentMonth,
      mapboxLoads: typeof parsed.mapboxLoads === 'number' ? parsed.mapboxLoads : 0,
      freeLoads: typeof parsed.freeLoads === 'number' ? parsed.freeLoads : 0,
      lastLoadedAt: typeof parsed.lastLoadedAt === 'number' ? parsed.lastLoadedAt : null,
      byBasemap: parsed.byBasemap && typeof parsed.byBasemap === 'object' ? parsed.byBasemap : {},
    };
  } catch {
    return createEmptyUsage(currentMonth);
  }
}

export function saveMapQuotaUsage(usage: MapQuotaUsage): void {
  try {
    localStorage.setItem(QUOTA_USAGE_KEY, JSON.stringify(usage));
  } catch {
    // ignore storage quota
  }
}

export function getQuotaStatus(
  usage: MapQuotaUsage,
  config: MapQuotaConfig
): { percent: number; level: QuotaAlertLevel; remaining: number } {
  const limit = Math.max(1, config.monthlyLimit);
  const percent = (usage.mapboxLoads / limit) * 100;
  const remaining = Math.max(0, limit - usage.mapboxLoads);
  let level: QuotaAlertLevel = 'ok';
  if (usage.mapboxLoads >= limit) {
    level = 'limit';
  } else if (percent >= config.criticalPercent) {
    level = 'critical';
  } else if (percent >= config.warnPercent) {
    level = 'warn';
  }
  return { percent, level, remaining };
}

export function recordMapOpen(
  basemap: BasemapType,
  countsAsMapboxApi: boolean,
  config: MapQuotaConfig
): { usage: MapQuotaUsage; percent: number; level: QuotaAlertLevel; remaining: number } {
  const current = loadMapQuotaUsage();
  const next: MapQuotaUsage = {
    ...current,
    mapboxLoads: current.mapboxLoads + (countsAsMapboxApi ? 1 : 0),
    freeLoads: current.freeLoads + (countsAsMapboxApi ? 0 : 1),
    lastLoadedAt: Date.now(),
    byBasemap: {
      ...current.byBasemap,
      [basemap]: (current.byBasemap[basemap] || 0) + 1,
    },
  };
  saveMapQuotaUsage(next);
  return { usage: next, ...getQuotaStatus(next, config) };
}

export function resetMapQuotaUsage(): MapQuotaUsage {
  const fresh = createEmptyUsage();
  saveMapQuotaUsage(fresh);
  return fresh;
}
