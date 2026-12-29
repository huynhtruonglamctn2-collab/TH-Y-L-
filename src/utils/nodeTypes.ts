import {
  NODE_META_LIST,
  NodeMeta,
  NodeShape,
  NodeType,
  SurveyProject,
} from '../types/survey';

const NODE_TYPES_STORAGE_KEY = 'thuylo_node_types_v1';
const NODE_TYPES_MIGRATION_V2_KEY = 'thuylo_node_types_migrated_v2';
export const NODE_TYPES_EXPORT_FORMAT = 'thuylo-node-types';
export const NODE_TYPES_EXPORT_VERSION = 1;

export interface NodeShapeMeta {
  id: NodeShape;
  label: string;
}

export const NODE_SHAPE_META_LIST: NodeShapeMeta[] = [
  { id: 'circle', label: 'Hình tròn' },
  { id: 'square', label: 'Hình vuông' },
  { id: 'diamond', label: 'Hình thoi' },
  { id: 'triangle', label: 'Tam giác' },
  { id: 'triangle_down', label: 'Tam giác ngược' },
  { id: 'pentagon', label: 'Ngũ giác' },
  { id: 'hexagon', label: 'Lục giác' },
  { id: 'star', label: 'Ngôi sao' },
  { id: 'cross', label: 'Chữ thập' },
  { id: 'ring', label: 'Vòng tâm' },
  { id: 'pin', label: 'Ghim định vị' },
  { id: 'bowtie', label: 'Ký hiệu van' },
  { id: 'temp_tiein', label: 'Đấu tạm' },
  { id: 'flowmeter', label: 'Đồng hồ điện từ' },
];

export const VALID_NODE_SHAPES = new Set<NodeShape>(
  NODE_SHAPE_META_LIST.map((s) => s.id)
);

export const NODE_COLOR_PRESETS: string[] = [
  '#0284C7',
  '#7C3AED',
  '#DC2626',
  '#0891B2',
  '#B45309',
  '#E11D48',
  '#059669',
  '#EA580C',
  '#475569',
  '#2563EB',
  '#16A34A',
  '#D97706',
  '#9333EA',
  '#DB2777',
  '#0D9488',
  '#1E293B',
];

const DXF_PALETTE: { aci: number; r: number; g: number; b: number }[] = [
  { aci: 1, r: 220, g: 38, b: 38 },
  { aci: 2, r: 234, g: 179, b: 8 },
  { aci: 3, r: 5, g: 150, b: 105 },
  { aci: 4, r: 8, g: 145, b: 178 },
  { aci: 5, r: 2, g: 132, b: 199 },
  { aci: 6, r: 124, g: 58, b: 237 },
  { aci: 7, r: 248, g: 250, b: 252 },
  { aci: 8, r: 71, g: 85, b: 105 },
  { aci: 30, r: 234, g: 88, b: 12 },
];

export function hexToDxfColor(hex: string): number {
  const clean = hex.replace('#', '').trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return 5;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  let best = 5;
  let bestDist = Infinity;
  for (const c of DXF_PALETTE) {
    const d = (r - c.r) ** 2 + (g - c.g) ** 2 + (b - c.b) ** 2;
    if (d < bestDist) {
      bestDist = d;
      best = c.aci;
    }
  }
  return best;
}

export function normalizeHexColor(raw: string, fallback = '#0284C7'): string {
  const trimmed = raw.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toUpperCase();
  return fallback;
}

export function normalizeNodeShape(raw: unknown, fallback: NodeShape = 'circle'): NodeShape {
  if (typeof raw === 'string' && VALID_NODE_SHAPES.has(raw as NodeShape)) {
    return raw as NodeShape;
  }
  return fallback;
}

export function sanitizeNodeCode(raw: string, fallback = 'C'): string {
  const cleaned = raw
    .trim()
    .replace(/\s+/g, '')
    .slice(0, 10);
  return cleaned || fallback;
}

export function deriveShortLabel(label: string): string {
  const trimmed = label.trim();
  if (trimmed.length <= 16) return trimmed;
  return `${trimmed.slice(0, 15)}…`;
}

function slugifyNodeType(label: string, code: string): string {
  const base = (code || label)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 24);
  return `custom_${base || 'coc'}_${Date.now().toString(36).slice(-4)}${Math.random().toString(36).slice(2, 4)}`;
}

export function getDefaultNodeTypes(): NodeMeta[] {
  return NODE_META_LIST.map((item) => ({ ...item }));
}

function sanitizeNodeMetaItem(raw: unknown, idx: number): NodeMeta | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const type = typeof obj.type === 'string' ? obj.type.trim() : '';
  const label = typeof obj.label === 'string' ? obj.label.trim().slice(0, 64) : '';
  if (!type || !label) return null;

  const builtIn = NODE_META_LIST.find((b) => b.type === type);
  const code = sanitizeNodeCode(
    typeof obj.code === 'string' ? obj.code : builtIn?.code || `C${idx + 1}`,
    builtIn?.code || 'C'
  );
  const color = normalizeHexColor(
    typeof obj.color === 'string' ? obj.color : '',
    builtIn?.color || NODE_COLOR_PRESETS[idx % NODE_COLOR_PRESETS.length]
  );
  const shape = normalizeNodeShape(obj.shape, builtIn?.shape || 'circle');
  const shortLabel =
    typeof obj.shortLabel === 'string' && obj.shortLabel.trim()
      ? obj.shortLabel.trim().slice(0, 24)
      : deriveShortLabel(label);
  const dxfColor =
    typeof obj.dxfColor === 'number' && Number.isFinite(obj.dxfColor)
      ? Math.round(obj.dxfColor)
      : hexToDxfColor(color);

  return {
    type,
    label,
    shortLabel,
    code,
    color,
    shape,
    dxfColor,
    isCustom: builtIn ? false : true,
  };
}

function ensureNormalExists(list: NodeMeta[]): NodeMeta[] {
  const hasNormal = list.some((n) => n.type === 'normal');
  if (hasNormal) return list;
  const defaultNormal = NODE_META_LIST.find((n) => n.type === 'normal')!;
  return [{ ...defaultNormal }, ...list];
}

export function loadNodeTypes(): NodeMeta[] {
  try {
    const raw = localStorage.getItem(NODE_TYPES_STORAGE_KEY);
    if (!raw) {
      try {
        localStorage.setItem(NODE_TYPES_MIGRATION_V2_KEY, '1');
      } catch {
        // ignore
      }
      return getDefaultNodeTypes();
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return getDefaultNodeTypes();
    const seen = new Set<string>();
    const valid: NodeMeta[] = [];
    parsed.forEach((item, idx) => {
      const clean = sanitizeNodeMetaItem(item, idx);
      if (clean && !seen.has(clean.type)) {
        seen.add(clean.type);
        valid.push(clean);
      }
    });
    if (valid.length === 0) return getDefaultNodeTypes();

    let result = ensureNormalExists(valid);
    if (localStorage.getItem(NODE_TYPES_MIGRATION_V2_KEY) !== '1') {
      let changed = false;
      // Upgrade default ho_dong_ho shape from legacy 'square' to 'flowmeter'
      result = result.map((item) => {
        if (item.type === 'ho_dong_ho' && item.shape === 'square') {
          changed = true;
          return { ...item, shape: 'flowmeter' as NodeShape };
        }
        return item;
      });
      // Insert new built-in 'dau_tam' right after 'dau_noi' if not present yet
      const defaultDauTam = NODE_META_LIST.find((n) => n.type === 'dau_tam');
      if (defaultDauTam && !result.some((n) => n.type === 'dau_tam')) {
        const dauNoiIdx = result.findIndex((n) => n.type === 'dau_noi');
        if (dauNoiIdx !== -1) {
          result.splice(dauNoiIdx + 1, 0, { ...defaultDauTam });
        } else {
          result.push({ ...defaultDauTam });
        }
        changed = true;
      }
      try {
        if (changed) {
          localStorage.setItem(NODE_TYPES_STORAGE_KEY, JSON.stringify(result));
        }
        localStorage.setItem(NODE_TYPES_MIGRATION_V2_KEY, '1');
      } catch {
        // ignore
      }
    }

    return result;
  } catch {
    return getDefaultNodeTypes();
  }
}

export function saveNodeTypes(list: NodeMeta[]): void {
  try {
    localStorage.setItem(NODE_TYPES_STORAGE_KEY, JSON.stringify(ensureNormalExists(list)));
  } catch {
    // Ignore storage quota errors
  }
}

export function createCustomNodeType(input: {
  label: string;
  code: string;
  color: string;
  shape: NodeShape;
}): NodeMeta {
  const label = input.label.trim().slice(0, 64);
  const code = sanitizeNodeCode(input.code, 'C');
  const color = normalizeHexColor(input.color, '#0284C7');
  const shape = normalizeNodeShape(input.shape, 'circle');
  return {
    type: slugifyNodeType(label, code),
    label,
    shortLabel: deriveShortLabel(label),
    code,
    color,
    shape,
    dxfColor: hexToDxfColor(color),
    isCustom: true,
  };
}

export function getNodeMeta(type: NodeType | undefined, list?: NodeMeta[]): NodeMeta {
  const source = list && list.length > 0 ? list : loadNodeTypes();
  if (type) {
    const found = source.find((n) => n.type === type);
    if (found) return found;
    const builtIn = NODE_META_LIST.find((n) => n.type === type);
    if (builtIn) return builtIn;
    return {
      type,
      label: type,
      shortLabel: deriveShortLabel(type),
      code: type.slice(0, 4).toUpperCase() || 'C',
      color: '#475569',
      shape: 'circle',
      dxfColor: 8,
      isCustom: true,
    };
  }
  return source.find((n) => n.type === 'normal') || NODE_META_LIST[0];
}

export function getNodeShapeLabel(shape: NodeShape): string {
  return NODE_SHAPE_META_LIST.find((s) => s.id === shape)?.label || 'Hình tròn';
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Gợi ý tên cọc tự động theo định dạng `{tiền tố}{số nối tiếp}` (VD: C1, C2, VC1, VC2, TD1...).
 * Quét toàn bộ điểm trong dự án để luôn nối tiếp số lớn nhất cùng tiền tố và không trùng tên.
 */
export function computeSuggestedPointName(
  project: SurveyProject | null,
  nodeType: NodeType,
  nodeTypes: NodeMeta[],
  fallbackNormalPrefix?: string
): string {
  const meta = getNodeMeta(nodeType, nodeTypes);
  const prefix =
    nodeType === 'normal' && fallbackNormalPrefix && !meta.code
      ? sanitizeNodeCode(fallbackNormalPrefix, 'C')
      : sanitizeNodeCode(meta.code, 'C');

  if (!project) return `${prefix}1`;

  const allPoints = [
    ...project.points,
    ...(project.branches || []).flatMap((b) => b.points),
    ...(project.standalonePoints || []),
  ];

  const pattern = new RegExp(`^${escapeRegExp(prefix)}(\\d+)$`, 'i');
  let maxNum = 0;
  for (const pt of allPoints) {
    const m = pt.name.trim().match(pattern);
    if (m) {
      const n = parseInt(m[1], 10);
      if (Number.isFinite(n) && n > maxNum) {
        maxNum = n;
      }
    }
  }

  return `${prefix}${maxNum + 1}`;
}

export interface NodeTypesExportPayload {
  format: typeof NODE_TYPES_EXPORT_FORMAT;
  version: number;
  exportedAt: number;
  nodeTypes: NodeMeta[];
}

export function buildNodeTypesExportJson(list: NodeMeta[]): string {
  const payload: NodeTypesExportPayload = {
    format: NODE_TYPES_EXPORT_FORMAT,
    version: NODE_TYPES_EXPORT_VERSION,
    exportedAt: Date.now(),
    nodeTypes: ensureNormalExists(list),
  };
  return JSON.stringify(payload, null, 2);
}

export function downloadNodeTypesJson(list: NodeMeta[]): string {
  const json = buildNodeTypesExportJson(list);
  const dateTag = new Date().toISOString().slice(0, 10);
  const fileName = `dinh-dang-coc_${dateTag}.json`;
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    if (a.parentNode) a.parentNode.removeChild(a);
  }, 500);
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return fileName;
}

export function parseImportedNodeTypesJson(rawText: string): {
  ok: boolean;
  nodeTypes: NodeMeta[];
  error?: string;
} {
  try {
    const parsed = JSON.parse(rawText) as unknown;
    let rawList: unknown[] | null = null;

    if (Array.isArray(parsed)) {
      rawList = parsed;
    } else if (parsed && typeof parsed === 'object') {
      const obj = parsed as Record<string, unknown>;
      if (Array.isArray(obj.nodeTypes)) {
        rawList = obj.nodeTypes;
      }
    }

    if (!rawList || rawList.length === 0) {
      return {
        ok: false,
        nodeTypes: [],
        error: 'Tệp không chứa danh sách định dạng cọc hợp lệ.',
      };
    }

    const seen = new Set<string>();
    const valid: NodeMeta[] = [];
    rawList.forEach((item, idx) => {
      const clean = sanitizeNodeMetaItem(item, idx);
      if (clean && !seen.has(clean.type)) {
        seen.add(clean.type);
        valid.push(clean);
      }
    });

    if (valid.length === 0) {
      return {
        ok: false,
        nodeTypes: [],
        error: 'Không tìm thấy định dạng cọc hợp lệ nào trong tệp.',
      };
    }

    return { ok: true, nodeTypes: valid };
  } catch {
    return {
      ok: false,
      nodeTypes: [],
      error: 'Không đọc được tệp JSON. Vui lòng chọn đúng tệp định dạng cọc (.json).',
    };
  }
}

export function mergeImportedNodeTypes(
  current: NodeMeta[],
  incoming: NodeMeta[],
  mode: 'merge' | 'replace'
): NodeMeta[] {
  if (mode === 'replace') {
    return ensureNormalExists(incoming.map((n) => ({ ...n })));
  }

  const next = current.map((n) => ({ ...n }));
  for (const item of incoming) {
    const existingIdx = next.findIndex((n) => n.type === item.type);
    if (existingIdx !== -1) {
      next[existingIdx] = { ...item };
    } else {
      next.push({ ...item });
    }
  }
  return ensureNormalExists(next);
}
