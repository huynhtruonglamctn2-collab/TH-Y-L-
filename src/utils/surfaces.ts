import { SurfaceMeta, SurfaceType } from '../types/survey';

const CUSTOM_SURFACES_KEY = 'thuylo_custom_surfaces_v1';

export const EMPTY_SURFACE_META: SurfaceMeta = {
  type: '',
  label: '',
  shortLabel: 'Chưa chọn',
  color: '#0EA5E9',
  kmlColor: 'ffE9A50E',
};

export const DEFAULT_SURFACE_OPTIONS: SurfaceMeta[] = [
  { type: 'be_tong', label: 'Mặt đường bê tông', shortLabel: 'Bê tông', color: '#F59E0B', kmlColor: 'ff0B9EF5' },
  { type: 'via_he', label: 'Vỉa hè / Gạch lát', shortLabel: 'Vỉa hè', color: '#10B981', kmlColor: 'ff81B910' },
  { type: 'dat', label: 'Đất / Cỏ tự nhiên', shortLabel: 'Đất tự nhiên', color: '#A16207', kmlColor: 'ff0762A1' },
  { type: 'da_dam', label: 'Đường cấp phối / Đá dăm', shortLabel: 'Đá dăm', color: '#64748B', kmlColor: 'ff8B7464' },
  { type: 'hanh_lang', label: 'Hành lang kỹ thuật', shortLabel: 'Hành lang KT', color: '#8B5CF6', kmlColor: 'ffF65C8B' },
];

export const CUSTOM_SURFACE_COLORS: string[] = [
  '#EC4899',
  '#14B8A6',
  '#F97316',
  '#6366F1',
  '#84CC16',
  '#EAB308',
];

function hexToKmlColorSimple(hex: string): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return 'ffE9A50E';
  return `ff${clean.slice(4, 6)}${clean.slice(2, 4)}${clean.slice(0, 2)}`;
}

function slugifySurface(label: string): string {
  const slug = label
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 28);
  return `custom_${slug || 'lop'}_${Date.now().toString(36).slice(-4)}`;
}

export function loadCustomSurfaces(): SurfaceMeta[] {
  try {
    const raw = localStorage.getItem(CUSTOM_SURFACES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is SurfaceMeta =>
        item &&
        typeof item.type === 'string' &&
        item.type.trim().length > 0 &&
        typeof item.label === 'string' &&
        item.label.trim().length > 0 &&
        typeof item.color === 'string'
    );
  } catch {
    return [];
  }
}

export function saveCustomSurfaces(list: SurfaceMeta[]): void {
  try {
    localStorage.setItem(CUSTOM_SURFACES_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage quota errors
  }
}

export function createCustomSurface(
  rawLabel: string,
  color?: string,
  existingCustom?: SurfaceMeta[]
): SurfaceMeta {
  const label = rawLabel.trim().slice(0, 48);
  const current = existingCustom ?? loadCustomSurfaces();
  const chosenColor =
    color && /^#[0-9a-fA-F]{6}$/.test(color)
      ? color
      : CUSTOM_SURFACE_COLORS[current.length % CUSTOM_SURFACE_COLORS.length];

  return {
    type: slugifySurface(label),
    label,
    shortLabel: label.length > 20 ? `${label.slice(0, 19)}…` : label,
    color: chosenColor,
    kmlColor: hexToKmlColorSimple(chosenColor),
  };
}

export function isCustomSurfaceType(type: SurfaceType): boolean {
  return type.startsWith('custom_');
}

export function getAllSurfaces(customList?: SurfaceMeta[]): SurfaceMeta[] {
  const custom = customList ?? loadCustomSurfaces();
  return [...DEFAULT_SURFACE_OPTIONS, ...custom];
}

/**
 * Tra cứu metadata lớp phủ hạ tầng an toàn.
 * Trả về EMPTY_SURFACE_META khi để trống hoặc là dữ liệu cũ 'nhua' (đã bỏ).
 */
export function getSurfaceMeta(
  type: SurfaceType | undefined,
  customList?: SurfaceMeta[]
): SurfaceMeta {
  if (!type || type === 'nhua') return EMPTY_SURFACE_META;
  const builtin = DEFAULT_SURFACE_OPTIONS.find((s) => s.type === type);
  if (builtin) return builtin;
  const custom = (customList ?? loadCustomSurfaces()).find((s) => s.type === type);
  if (custom) return custom;
  return {
    type,
    label: type,
    shortLabel: type,
    color: '#0EA5E9',
    kmlColor: 'ffE9A50E',
  };
}

export function resolveSurfaceLabel(
  type: SurfaceType | undefined,
  customList?: SurfaceMeta[]
): string {
  if (!type || type === 'nhua') return '';
  return getSurfaceMeta(type, customList).label;
}

export function resolveSurfaceShortLabel(
  type: SurfaceType | undefined,
  customList?: SurfaceMeta[]
): string {
  if (!type || type === 'nhua') return '';
  return getSurfaceMeta(type, customList).shortLabel;
}
