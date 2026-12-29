import {
  MapBounds,
  ProjectionZone,
  ReferenceFeature,
  ReferenceLayer,
  ReferenceSubLayerMeta,
} from '../types/survey';
import { getProvinceById } from '../data/vnProvinces';
import { vn2000ToWGS84 } from './vn2000';

/** Bảng màu nhanh độ tương phản cao trên nền vệ tinh / bản đồ đường phố */
export const DXF_COLOR_PRESETS: { hex: string; label: string }[] = [
  { hex: '#FACC15', label: 'Vàng sáng' },
  { hex: '#06B6D4', label: 'Xanh lơ' },
  { hex: '#EC4899', label: 'Hồng neon' },
  { hex: '#22C55E', label: 'Xanh lá' },
  { hex: '#F97316', label: 'Cam nổi' },
  { hex: '#EF4444', label: 'Đỏ tươi' },
  { hex: '#A855F7', label: 'Tím' },
  { hex: '#3B82F6', label: 'Xanh dương' },
  { hex: '#FFFFFF', label: 'Trắng' },
  { hex: '#0F172A', label: 'Đen đậm' },
];

/** Ánh xạ mã màu AutoCAD ACI phổ biến sang màu Hex dễ nhìn trên bản đồ */
const ACI_BASE_COLORS: Record<number, string> = {
  1: '#FF2D2D', // Red
  2: '#FACC15', // Yellow
  3: '#22C55E', // Green
  4: '#06B6D4', // Cyan
  5: '#3B82F6', // Blue
  6: '#EC4899', // Magenta
  7: '#F8FAFC', // White/Black -> bright readable off-white on satellite
  8: '#94A3B8', // Dark gray
  9: '#CBD5E1', // Light gray
  10: '#EF4444',
  20: '#FF5722',
  21: '#FF9F7F',
  25: '#B45309',
  30: '#F97316',
  33: '#D97706',
  40: '#F59E0B',
  42: '#CA8A04',
  45: '#A16207',
  50: '#EAB308',
  51: '#FEF08A',
  52: '#D4D422',
  60: '#84CC16',
  70: '#4ADE80',
  73: '#86EFAC',
  80: '#22C55E',
  81: '#86EFAC',
  90: '#10B981',
  100: '#14B8A6',
  110: '#2DD4BF',
  111: '#5EEAD4',
  120: '#06B6D4',
  130: '#0EA5E9',
  140: '#38BDF8',
  150: '#3B82F6',
  160: '#60A5FA',
  170: '#6366F1',
  180: '#818CF8',
  190: '#8B5CF6',
  200: '#A855F7',
  210: '#C026D3',
  213: '#D946EF',
  220: '#DB2777',
  230: '#EC4899',
  240: '#F43F5E',
  241: '#FB7185',
  250: '#475569',
  251: '#64748B',
  252: '#94A3B8',
  253: '#CBD5E1',
  254: '#E2E8F0',
  255: '#FFFFFF',
};

export function aciToHex(aci?: number): string {
  if (aci === undefined || !Number.isFinite(aci)) return '#06B6D4';
  const code = Math.abs(Math.round(aci));
  if (code === 0 || code === 256) return '#06B6D4';
  if (ACI_BASE_COLORS[code]) return ACI_BASE_COLORS[code];
  // Smooth HSL fallback for intermediate AutoCAD ACI codes (10..249)
  if (code >= 10 && code <= 249) {
    const hue = Math.round(((code - 10) / 240) * 360) % 360;
    const mod = code % 10;
    const lightness = mod % 2 === 1 ? 68 : 54;
    return hslToHex(hue, 82, lightness);
  }
  return '#06B6D4';
}

function hslToHex(h: number, s: number, l: number): string {
  const sNorm = s / 100;
  const lNorm = l / 100;
  const c = (1 - Math.abs(2 * lNorm - 1)) * sNorm;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = lNorm - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (h < 60) {
    r = c; g = x; b = 0;
  } else if (h < 120) {
    r = x; g = c; b = 0;
  } else if (h < 180) {
    r = 0; g = c; b = x;
  } else if (h < 240) {
    r = 0; g = x; b = c;
  } else if (h < 300) {
    r = x; g = 0; b = c;
  } else {
    r = c; g = 0; b = x;
  }
  const toHex = (v: number) => Math.round((v + m) * 255).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

interface RawPoint2D {
  x: number;
  y: number;
}

export interface RawDxfEntity {
  kind: 'LineString' | 'Polygon' | 'Point';
  points: RawPoint2D[];
  layerName: string;
  color: string;
  label?: string;
  isTextLabel?: boolean;
  fromBlock?: boolean;
}

export type DxfCoordDetection =
  | 'vn2000_standard' // X = Easting (~200k..950k), Y = Northing (~800k..2.7M)
  | 'vn2000_swapped' // X = Northing (~800k..2.7M), Y = Easting (~200k..950k)
  | 'wgs84' // X = Lon (100..115), Y = Lat (7..25)
  | 'local'; // Unreferenced / local CAD coordinates

export interface ParsedDxfDocument {
  fileName: string;
  entities: RawDxfEntity[];
  layers: ReferenceSubLayerMeta[];
  detection: DxfCoordDetection;
  suggestedSwapAxes: boolean;
  suggestedUnitScale: 1 | 0.001;
  rawBounds: { minX: number; maxX: number; minY: number; maxY: number } | null;
  skippedCount: number;
  blockCount: number;
  unresolvedBlocks: string[];
}

interface DxfPair {
  code: number;
  value: string;
}

function tokenizeDxf(text: string): DxfPair[] {
  const lines = text.split(/\r?\n/);
  const pairs: DxfPair[] = [];
  let i = 0;
  while (i + 1 < lines.length) {
    const codeStr = lines[i].trim();
    if (codeStr === '') {
      i += 1;
      continue;
    }
    const code = parseInt(codeStr, 10);
    if (!Number.isFinite(code)) {
      i += 1;
      continue;
    }
    const value = lines[i + 1].trim();
    pairs.push({ code, value });
    i += 2;
  }
  return pairs;
}

/** Làm sạch mã định dạng AutoCAD MTEXT (VD: {\fArial|b0;D110 HDPE\PDài 45m}) */
function cleanMText(raw: string): string {
  return raw
    .replace(/\\P/gi, ' ')
    .replace(/\\~/g, ' ')
    .replace(/\\[A-Za-z][^;]*;/g, '')
    .replace(/[{}]/g, '')
    .replace(/%%[cC]/g, 'Ø')
    .replace(/%%[dD]/g, '°')
    .replace(/%%[pP]/g, '±')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Mở rộng cung tròn từ đỉnh có bulge (LWPOLYLINE / POLYLINE) */
function sampleBulgeArc(p1: RawPoint2D, p2: RawPoint2D, bulge: number): RawPoint2D[] {
  if (!Number.isFinite(bulge) || Math.abs(bulge) < 1e-4) return [p2];
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const chord = Math.hypot(dx, dy);
  if (chord < 1e-6) return [p2];

  const theta = 4 * Math.atan(bulge);
  const absTheta = Math.abs(theta);
  const radius = chord / (2 * Math.sin(absTheta / 2));
  if (!Number.isFinite(radius) || radius > 1e7) return [p2];

  const mx = (p1.x + p2.x) / 2;
  const my = (p1.y + p2.y) / 2;
  const sagittaSign = bulge > 0 ? 1 : -1;
  const apothem = (chord / 2) / Math.tan(absTheta / 2) * sagittaSign;
  const nx = -dy / chord;
  const ny = dx / chord;
  const cx = mx + nx * apothem;
  const cy = my + ny * apothem;

  const startAngle = Math.atan2(p1.y - cy, p1.x - cx);
  const steps = Math.max(3, Math.min(16, Math.ceil(absTheta / (Math.PI / 10))));
  const out: RawPoint2D[] = [];
  for (let s = 1; s <= steps; s++) {
    const ang = startAngle + (theta * s) / steps;
    out.push({ x: cx + radius * Math.cos(ang), y: cy + radius * Math.sin(ang) });
  }
  return out;
}

function sampleArc(cx: number, cy: number, r: number, startDeg: number, endDeg: number): RawPoint2D[] {
  if (!Number.isFinite(r) || r <= 0) return [];
  let sweep = endDeg - startDeg;
  while (sweep <= 0) sweep += 360;
  const steps = Math.max(4, Math.min(24, Math.ceil(sweep / 15)));
  const pts: RawPoint2D[] = [];
  for (let s = 0; s <= steps; s++) {
    const rad = ((startDeg + (sweep * s) / steps) * Math.PI) / 180;
    pts.push({ x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) });
  }
  return pts;
}

function sampleCircle(cx: number, cy: number, r: number): RawPoint2D[] {
  if (!Number.isFinite(r) || r <= 0) return [];
  const steps = 24;
  const pts: RawPoint2D[] = [];
  for (let s = 0; s < steps; s++) {
    const rad = (s * 2 * Math.PI) / steps;
    pts.push({ x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) });
  }
  return pts;
}

function sampleEllipse(
  cx: number,
  cy: number,
  mx: number,
  my: number,
  ratio: number,
  startParam: number,
  endParam: number
): { pts: RawPoint2D[]; isClosed: boolean } {
  if (!Number.isFinite(cx) || !Number.isFinite(cy) || !Number.isFinite(mx) || !Number.isFinite(my)) {
    return { pts: [], isClosed: false };
  }
  const safeRatio = Number.isFinite(ratio) && ratio > 0 ? ratio : 1;
  let sweep = endParam - startParam;
  if (!Number.isFinite(sweep) || Math.abs(sweep) < 1e-6) sweep = Math.PI * 2;
  while (sweep <= 0) sweep += Math.PI * 2;
  const isClosed = sweep >= Math.PI * 2 - 1e-3;
  const steps = Math.max(8, Math.min(28, Math.ceil((sweep / (Math.PI * 2)) * 28)));
  const count = isClosed ? steps : steps + 1;
  const pts: RawPoint2D[] = [];
  for (let s = 0; s < count; s++) {
    const t = startParam + (sweep * s) / steps;
    const cosT = Math.cos(t);
    const sinT = Math.sin(t);
    pts.push({
      x: cx + mx * cosT - my * safeRatio * sinT,
      y: cy + my * cosT + mx * safeRatio * sinT,
    });
  }
  return { pts, isClosed };
}

interface Affine2D {
  a: number;
  b: number;
  c: number;
  d: number;
  tx: number;
  ty: number;
}

const IDENTITY_AFFINE: Affine2D = { a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 };

function composeAffine(parent: Affine2D, child: Affine2D): Affine2D {
  return {
    a: parent.a * child.a + parent.b * child.c,
    b: parent.a * child.b + parent.b * child.d,
    c: parent.c * child.a + parent.d * child.c,
    d: parent.c * child.b + parent.d * child.d,
    tx: parent.a * child.tx + parent.b * child.ty + parent.tx,
    ty: parent.c * child.tx + parent.d * child.ty + parent.ty,
  };
}

function makeInsertAffine(
  ix: number,
  iy: number,
  sx: number,
  sy: number,
  rotDeg: number,
  baseX: number,
  baseY: number
): Affine2D {
  const rad = (rotDeg * Math.PI) / 180;
  const cosR = Math.cos(rad);
  const sinR = Math.sin(rad);
  const a = cosR * sx;
  const b = -sinR * sy;
  const c = sinR * sx;
  const d = cosR * sy;
  return {
    a,
    b,
    c,
    d,
    tx: ix - (a * baseX + b * baseY),
    ty: iy - (c * baseX + d * baseY),
  };
}

function applyAffine(m: Affine2D, pt: RawPoint2D): RawPoint2D {
  return {
    x: m.a * pt.x + m.b * pt.y + m.tx,
    y: m.c * pt.x + m.d * pt.y + m.ty,
  };
}

interface RawBlockEntity extends RawDxfEntity {
  /** True nếu màu gốc là BYBLOCK (ACI 0) hoặc BYLAYER trên layer 0 */
  inheritColor?: boolean;
}

interface RawInsertRef {
  blockKey: string;
  rawBlockName: string;
  ix: number;
  iy: number;
  sx: number;
  sy: number;
  rotDeg: number;
  colCount: number;
  rowCount: number;
  colSpacing: number;
  rowSpacing: number;
  layerName: string;
  color: string;
  inheritColor: boolean;
}

interface ParsedBlockDef {
  baseX: number;
  baseY: number;
  entities: RawBlockEntity[];
  inserts: RawInsertRef[];
}

function parseEntitySlice(
  pairs: DxfPair[],
  startIdx: number,
  endIdx: number,
  layerColors: Map<string, string>,
  maxEntities: number
): { entities: RawBlockEntity[]; inserts: RawInsertRef[]; skippedCount: number } {
  const entities: RawBlockEntity[] = [];
  const inserts: RawInsertRef[] = [];
  let skippedCount = 0;

  let i = startIdx;
  while (i < endIdx) {
    if (pairs[i].code !== 0) {
      i += 1;
      continue;
    }
    const entityType = pairs[i].value.toUpperCase();
    i += 1;

    // Collect this entity's pairs until next code 0
    const bodyStart = i;
    while (i < endIdx && pairs[i].code !== 0) {
      i += 1;
    }
    const bodyEnd = i;

    if (entityType === 'ENDSEC' || entityType === 'EOF' || entityType === 'SEQEND') {
      continue;
    }

    if (entities.length >= maxEntities && entityType !== 'INSERT') {
      skippedCount += 1;
      continue;
    }

    let layerName = '0';
    let aciColor: number | undefined;
    let isByBlockColor = false;
    for (let k = bodyStart; k < bodyEnd; k++) {
      if (pairs[k].code === 8 && pairs[k].value) layerName = pairs[k].value;
      else if (pairs[k].code === 62) {
        const parsed = parseInt(pairs[k].value, 10);
        if (Number.isFinite(parsed)) {
          if (parsed === 0) {
            isByBlockColor = true;
          } else if (parsed !== 256) {
            aciColor = parsed;
          }
        }
      }
    }
    const resolvedColor =
      aciColor !== undefined ? aciToHex(aciColor) : layerColors.get(layerName) || '#06B6D4';
    const inheritColor = isByBlockColor || (aciColor === undefined && layerName === '0');

    if (entityType === 'LINE') {
      let x1 = NaN;
      let y1 = NaN;
      let x2 = NaN;
      let y2 = NaN;
      for (let k = bodyStart; k < bodyEnd; k++) {
        const { code, value } = pairs[k];
        if (code === 10) x1 = parseFloat(value);
        else if (code === 20) y1 = parseFloat(value);
        else if (code === 11) x2 = parseFloat(value);
        else if (code === 21) y2 = parseFloat(value);
      }
      if (Number.isFinite(x1) && Number.isFinite(y1) && Number.isFinite(x2) && Number.isFinite(y2)) {
        entities.push({
          kind: 'LineString',
          points: [
            { x: x1, y: y1 },
            { x: x2, y: y2 },
          ],
          layerName,
          color: resolvedColor,
          inheritColor,
        });
      }
    } else if (entityType === 'LWPOLYLINE') {
      let flags = 0;
      const rawVerts: { x: number; y: number; bulge: number }[] = [];
      let curr: { x: number; y: number; bulge: number } | null = null;
      for (let k = bodyStart; k < bodyEnd; k++) {
        const { code, value } = pairs[k];
        if (code === 70) {
          flags = parseInt(value, 10) || 0;
        } else if (code === 10) {
          if (curr && Number.isFinite(curr.x) && Number.isFinite(curr.y)) {
            rawVerts.push(curr);
          }
          curr = { x: parseFloat(value), y: NaN, bulge: 0 };
        } else if (code === 20 && curr) {
          curr.y = parseFloat(value);
        } else if (code === 42 && curr) {
          curr.bulge = parseFloat(value) || 0;
        }
      }
      if (curr && Number.isFinite(curr.x) && Number.isFinite(curr.y)) {
        rawVerts.push(curr);
      }
      if (rawVerts.length >= 2) {
        const closed = (flags & 1) === 1;
        const expanded: RawPoint2D[] = [{ x: rawVerts[0].x, y: rawVerts[0].y }];
        for (let v = 0; v < rawVerts.length - 1; v++) {
          expanded.push(...sampleBulgeArc(rawVerts[v], rawVerts[v + 1], rawVerts[v].bulge));
        }
        if (closed && rawVerts.length >= 3) {
          const last = rawVerts[rawVerts.length - 1];
          if (Math.abs(last.bulge) >= 1e-4) {
            expanded.push(...sampleBulgeArc(last, rawVerts[0], last.bulge));
          }
          entities.push({
            kind: 'Polygon',
            points: expanded,
            layerName,
            color: resolvedColor,
            inheritColor,
          });
        } else {
          entities.push({
            kind: 'LineString',
            points: expanded,
            layerName,
            color: resolvedColor,
            inheritColor,
          });
        }
      }
    } else if (entityType === 'POLYLINE') {
      let flags = 0;
      for (let k = bodyStart; k < bodyEnd; k++) {
        if (pairs[k].code === 70) flags = parseInt(pairs[k].value, 10) || 0;
      }
      const rawVerts: { x: number; y: number; bulge: number }[] = [];
      // Consume following VERTEX entities until SEQEND
      while (i < endIdx && pairs[i].code === 0) {
        const subType = pairs[i].value.toUpperCase();
        if (subType === 'SEQEND') {
          i += 1;
          while (i < endIdx && pairs[i].code !== 0) i += 1;
          break;
        }
        if (subType !== 'VERTEX') break;
        i += 1;
        let vx = NaN;
        let vy = NaN;
        let bulge = 0;
        while (i < endIdx && pairs[i].code !== 0) {
          if (pairs[i].code === 10) vx = parseFloat(pairs[i].value);
          else if (pairs[i].code === 20) vy = parseFloat(pairs[i].value);
          else if (pairs[i].code === 42) bulge = parseFloat(pairs[i].value) || 0;
          i += 1;
        }
        if (Number.isFinite(vx) && Number.isFinite(vy)) {
          rawVerts.push({ x: vx, y: vy, bulge });
        }
      }
      if (rawVerts.length >= 2) {
        const closed = (flags & 1) === 1;
        const expanded: RawPoint2D[] = [{ x: rawVerts[0].x, y: rawVerts[0].y }];
        for (let v = 0; v < rawVerts.length - 1; v++) {
          expanded.push(...sampleBulgeArc(rawVerts[v], rawVerts[v + 1], rawVerts[v].bulge));
        }
        if (closed && rawVerts.length >= 3) {
          const last = rawVerts[rawVerts.length - 1];
          if (Math.abs(last.bulge) >= 1e-4) {
            expanded.push(...sampleBulgeArc(last, rawVerts[0], last.bulge));
          }
          entities.push({
            kind: 'Polygon',
            points: expanded,
            layerName,
            color: resolvedColor,
            inheritColor,
          });
        } else {
          entities.push({
            kind: 'LineString',
            points: expanded,
            layerName,
            color: resolvedColor,
            inheritColor,
          });
        }
      }
    } else if (entityType === 'SPLINE') {
      let flags = 0;
      const fitPts: RawPoint2D[] = [];
      const ctrlPts: RawPoint2D[] = [];
      let curFit: { x: number; y: number } | null = null;
      let curCtrl: { x: number; y: number } | null = null;
      for (let k = bodyStart; k < bodyEnd; k++) {
        const { code, value } = pairs[k];
        if (code === 70) {
          flags = parseInt(value, 10) || 0;
        } else if (code === 11) {
          if (curFit && Number.isFinite(curFit.x) && Number.isFinite(curFit.y)) {
            fitPts.push(curFit);
          }
          curFit = { x: parseFloat(value), y: NaN };
        } else if (code === 21 && curFit) {
          curFit.y = parseFloat(value);
        } else if (code === 10) {
          if (curCtrl && Number.isFinite(curCtrl.x) && Number.isFinite(curCtrl.y)) {
            ctrlPts.push(curCtrl);
          }
          curCtrl = { x: parseFloat(value), y: NaN };
        } else if (code === 20 && curCtrl) {
          curCtrl.y = parseFloat(value);
        }
      }
      if (curFit && Number.isFinite(curFit.x) && Number.isFinite(curFit.y)) {
        fitPts.push(curFit);
      }
      if (curCtrl && Number.isFinite(curCtrl.x) && Number.isFinite(curCtrl.y)) {
        ctrlPts.push(curCtrl);
      }
      const pts = fitPts.length >= 2 ? fitPts : ctrlPts;
      if (pts.length >= 2) {
        const closed = (flags & 1) === 1;
        entities.push({
          kind: closed && pts.length >= 3 ? 'Polygon' : 'LineString',
          points: pts,
          layerName,
          color: resolvedColor,
          inheritColor,
        });
      }
    } else if (entityType === 'SOLID' || entityType === 'TRACE' || entityType === '3DFACE') {
      let x0 = NaN; let y0 = NaN;
      let x1 = NaN; let y1 = NaN;
      let x2 = NaN; let y2 = NaN;
      let x3 = NaN; let y3 = NaN;
      for (let k = bodyStart; k < bodyEnd; k++) {
        const { code, value } = pairs[k];
        if (code === 10) x0 = parseFloat(value);
        else if (code === 20) y0 = parseFloat(value);
        else if (code === 11) x1 = parseFloat(value);
        else if (code === 21) y1 = parseFloat(value);
        else if (code === 12) x2 = parseFloat(value);
        else if (code === 22) y2 = parseFloat(value);
        else if (code === 13) x3 = parseFloat(value);
        else if (code === 23) y3 = parseFloat(value);
      }
      if (
        Number.isFinite(x0) && Number.isFinite(y0) &&
        Number.isFinite(x1) && Number.isFinite(y1) &&
        Number.isFinite(x2) && Number.isFinite(y2)
      ) {
        const p0 = { x: x0, y: y0 };
        const p1 = { x: x1, y: y1 };
        const p2 = { x: x2, y: y2 };
        const hasP3 =
          Number.isFinite(x3) &&
          Number.isFinite(y3) &&
          (Math.abs(x3 - x2) > 1e-6 || Math.abs(y3 - y2) > 1e-6);
        // AutoCAD SOLID & TRACE store 4th vertex in bowtie order (0, 1, 3, 2)
        const pts = hasP3
          ? entityType === '3DFACE'
            ? [p0, p1, p2, { x: x3, y: y3 }]
            : [p0, p1, { x: x3, y: y3 }, p2]
          : [p0, p1, p2];
        entities.push({
          kind: 'Polygon',
          points: pts,
          layerName,
          color: resolvedColor,
          inheritColor,
        });
      }
    } else if (entityType === 'CIRCLE') {
      let cx = NaN;
      let cy = NaN;
      let r = NaN;
      for (let k = bodyStart; k < bodyEnd; k++) {
        if (pairs[k].code === 10) cx = parseFloat(pairs[k].value);
        else if (pairs[k].code === 20) cy = parseFloat(pairs[k].value);
        else if (pairs[k].code === 40) r = parseFloat(pairs[k].value);
      }
      if (Number.isFinite(cx) && Number.isFinite(cy) && Number.isFinite(r) && r > 0) {
        entities.push({
          kind: 'Polygon',
          points: sampleCircle(cx, cy, r),
          layerName,
          color: resolvedColor,
          inheritColor,
        });
      }
    } else if (entityType === 'ELLIPSE') {
      let cx = NaN;
      let cy = NaN;
      let mx = NaN;
      let my = NaN;
      let ratio = 1;
      let t1 = 0;
      let t2 = Math.PI * 2;
      for (let k = bodyStart; k < bodyEnd; k++) {
        const { code, value } = pairs[k];
        if (code === 10) cx = parseFloat(value);
        else if (code === 20) cy = parseFloat(value);
        else if (code === 11) mx = parseFloat(value);
        else if (code === 21) my = parseFloat(value);
        else if (code === 40) ratio = parseFloat(value) || 1;
        else if (code === 41) t1 = parseFloat(value) || 0;
        else if (code === 42) t2 = parseFloat(value) || Math.PI * 2;
      }
      const { pts, isClosed } = sampleEllipse(cx, cy, mx, my, ratio, t1, t2);
      if (pts.length >= 2) {
        entities.push({
          kind: isClosed && pts.length >= 3 ? 'Polygon' : 'LineString',
          points: pts,
          layerName,
          color: resolvedColor,
          inheritColor,
        });
      }
    } else if (entityType === 'ARC') {
      let cx = NaN;
      let cy = NaN;
      let r = NaN;
      let a1 = 0;
      let a2 = 360;
      for (let k = bodyStart; k < bodyEnd; k++) {
        if (pairs[k].code === 10) cx = parseFloat(pairs[k].value);
        else if (pairs[k].code === 20) cy = parseFloat(pairs[k].value);
        else if (pairs[k].code === 40) r = parseFloat(pairs[k].value);
        else if (pairs[k].code === 50) a1 = parseFloat(pairs[k].value) || 0;
        else if (pairs[k].code === 51) a2 = parseFloat(pairs[k].value) || 360;
      }
      if (Number.isFinite(cx) && Number.isFinite(cy) && Number.isFinite(r) && r > 0) {
        const pts = sampleArc(cx, cy, r, a1, a2);
        if (pts.length >= 2) {
          entities.push({
            kind: 'LineString',
            points: pts,
            layerName,
            color: resolvedColor,
            inheritColor,
          });
        }
      }
    } else if (entityType === 'POINT') {
      let px = NaN;
      let py = NaN;
      for (let k = bodyStart; k < bodyEnd; k++) {
        if (pairs[k].code === 10) px = parseFloat(pairs[k].value);
        else if (pairs[k].code === 20) py = parseFloat(pairs[k].value);
      }
      if (Number.isFinite(px) && Number.isFinite(py)) {
        entities.push({
          kind: 'Point',
          points: [{ x: px, y: py }],
          layerName,
          color: resolvedColor,
          inheritColor,
        });
      }
    } else if (entityType === 'TEXT' || entityType === 'MTEXT' || entityType === 'ATTRIB') {
      let px = NaN;
      let py = NaN;
      let ax = NaN;
      let ay = NaN;
      let hAlign = 0;
      let vAlign = 0;
      let attrFlags = 0;
      const chunks: string[] = [];
      for (let k = bodyStart; k < bodyEnd; k++) {
        const { code, value } = pairs[k];
        if (code === 10) px = parseFloat(value);
        else if (code === 20) py = parseFloat(value);
        else if (code === 11) ax = parseFloat(value);
        else if (code === 21) ay = parseFloat(value);
        else if (code === 70) attrFlags = parseInt(value, 10) || 0;
        else if (code === 72) hAlign = parseInt(value, 10) || 0;
        else if (code === 73 || code === 74) vAlign = parseInt(value, 10) || 0;
        else if (code === 3 || code === 1) chunks.push(value);
      }
      // Skip invisible ATTRIB entities
      if (entityType === 'ATTRIB' && (attrFlags & 1) === 1) {
        continue;
      }
      // For aligned TEXT/ATTRIB, AutoCAD places the true position in (11, 21)
      const useAlign =
        entityType !== 'MTEXT' &&
        (hAlign !== 0 || vAlign !== 0) &&
        Number.isFinite(ax) &&
        Number.isFinite(ay);
      const fx = useAlign ? ax : Number.isFinite(px) ? px : ax;
      const fy = useAlign ? ay : Number.isFinite(py) ? py : ay;
      const label = cleanMText(chunks.join(''));
      if (Number.isFinite(fx) && Number.isFinite(fy) && label) {
        entities.push({
          kind: 'Point',
          points: [{ x: fx, y: fy }],
          layerName,
          color: resolvedColor,
          label,
          isTextLabel: true,
          inheritColor,
        });
      }
    } else if (entityType === 'LEADER') {
      const pts: RawPoint2D[] = [];
      let curX = NaN;
      let curY = NaN;
      for (let k = bodyStart; k < bodyEnd; k++) {
        const { code, value } = pairs[k];
        if (code === 10) {
          if (Number.isFinite(curX) && Number.isFinite(curY)) {
            pts.push({ x: curX, y: curY });
          }
          curX = parseFloat(value);
          curY = NaN;
        } else if (code === 20) {
          curY = parseFloat(value);
        }
      }
      if (Number.isFinite(curX) && Number.isFinite(curY)) {
        pts.push({ x: curX, y: curY });
      }
      if (pts.length >= 2) {
        entities.push({
          kind: 'LineString',
          points: pts,
          layerName,
          color: resolvedColor,
          inheritColor,
        });
      }
    } else if (entityType === 'MULTILEADER' || entityType === 'MLEADER') {
      const branches: RawPoint2D[][] = [];
      let curBranch: RawPoint2D[] | null = null;
      let inLeader = false;
      let curX = NaN;
      let curY = NaN;
      let landingX = NaN;
      let landingY = NaN;
      let textX = NaN;
      let textY = NaN;
      const textChunks: string[] = [];

      const flushBranchPt = () => {
        if (curBranch && Number.isFinite(curX) && Number.isFinite(curY)) {
          curBranch.push({ x: curX, y: curY });
        }
        curX = NaN;
        curY = NaN;
      };

      for (let k = bodyStart; k < bodyEnd; k++) {
        const { code, value } = pairs[k];
        const upper = value.toUpperCase();
        if (code === 302 && upper === 'LEADER{') {
          inLeader = true;
          landingX = NaN;
          landingY = NaN;
        } else if (code === 303 && value === '}') {
          if (Number.isFinite(landingX) && Number.isFinite(landingY)) {
            // Connect each branch in this leader group to the landing point
            for (const br of branches) {
              const last = br[br.length - 1];
              if (last && (Math.abs(last.x - landingX) > 1e-4 || Math.abs(last.y - landingY) > 1e-4)) {
                br.push({ x: landingX, y: landingY });
              }
            }
          }
          inLeader = false;
        } else if (code === 304 && upper === 'LEADER_LINE{') {
          curBranch = [];
          curX = NaN;
          curY = NaN;
        } else if (code === 305 && value === '}') {
          flushBranchPt();
          if (curBranch && curBranch.length >= 1) {
            branches.push(curBranch);
          }
          curBranch = null;
        } else if (code === 304 && !curBranch && upper !== 'CONTEXT_DATA{' && value !== '}') {
          textChunks.push(value);
        } else if (curBranch) {
          if (code === 10) {
            flushBranchPt();
            curX = parseFloat(value);
          } else if (code === 20) {
            curY = parseFloat(value);
          }
        } else if (inLeader) {
          if (code === 10) landingX = parseFloat(value);
          else if (code === 20) landingY = parseFloat(value);
        } else {
          if (code === 12) textX = parseFloat(value);
          else if (code === 22) textY = parseFloat(value);
        }
      }
      flushBranchPt();
      if (curBranch && curBranch.length >= 1) branches.push(curBranch);

      let fallbackTextPt: RawPoint2D | null = null;
      for (const br of branches) {
        if (br.length >= 2) {
          entities.push({
            kind: 'LineString',
            points: br,
            layerName,
            color: resolvedColor,
            inheritColor,
          });
          fallbackTextPt = br[br.length - 1];
        } else if (br.length === 1) {
          fallbackTextPt = br[0];
        }
      }
      const label = cleanMText(textChunks.join(' '));
      const tx = Number.isFinite(textX) ? textX : fallbackTextPt?.x ?? NaN;
      const ty = Number.isFinite(textY) ? textY : fallbackTextPt?.y ?? NaN;
      if (label && Number.isFinite(tx) && Number.isFinite(ty)) {
        entities.push({
          kind: 'Point',
          points: [{ x: tx, y: ty }],
          layerName,
          color: resolvedColor,
          label,
          isTextLabel: true,
          inheritColor,
        });
      }
    } else if (entityType === 'DIMENSION') {
      let dimBlock = '';
      for (let k = bodyStart; k < bodyEnd; k++) {
        if (pairs[k].code === 2 && pairs[k].value.trim()) {
          dimBlock = pairs[k].value.trim();
        }
      }
      if (dimBlock) {
        inserts.push({
          blockKey: dimBlock.toUpperCase(),
          rawBlockName: dimBlock,
          ix: 0,
          iy: 0,
          sx: 1,
          sy: 1,
          rotDeg: 0,
          colCount: 1,
          rowCount: 1,
          colSpacing: 0,
          rowSpacing: 0,
          layerName,
          color: resolvedColor,
          inheritColor,
        });
      }
    } else if (entityType === 'INSERT') {
      let blockName = '';
      let ix = NaN;
      let iy = NaN;
      let sx = 1;
      let sy = 1;
      let rotDeg = 0;
      let colCount = 1;
      let rowCount = 1;
      let colSpacing = 0;
      let rowSpacing = 0;
      for (let k = bodyStart; k < bodyEnd; k++) {
        const { code, value } = pairs[k];
        if (code === 2) blockName = value.trim();
        else if (code === 10) ix = parseFloat(value);
        else if (code === 20) iy = parseFloat(value);
        else if (code === 41) {
          const v = parseFloat(value);
          if (Number.isFinite(v) && Math.abs(v) > 1e-9) sx = v;
        } else if (code === 42) {
          const v = parseFloat(value);
          if (Number.isFinite(v) && Math.abs(v) > 1e-9) sy = v;
        } else if (code === 50) rotDeg = parseFloat(value) || 0;
        else if (code === 70) colCount = Math.max(1, Math.min(50, parseInt(value, 10) || 1));
        else if (code === 71) rowCount = Math.max(1, Math.min(50, parseInt(value, 10) || 1));
        else if (code === 44) colSpacing = parseFloat(value) || 0;
        else if (code === 45) rowSpacing = parseFloat(value) || 0;
      }
      if (blockName && Number.isFinite(ix) && Number.isFinite(iy)) {
        inserts.push({
          blockKey: blockName.toUpperCase(),
          rawBlockName: blockName,
          ix,
          iy,
          sx,
          sy,
          rotDeg,
          colCount,
          rowCount,
          colSpacing,
          rowSpacing,
          layerName,
          color: resolvedColor,
          inheritColor,
        });
      }
    } else {
      skippedCount += 1;
    }
  }

  return { entities, inserts, skippedCount };
}

function expandInsertRecursive(
  ins: RawInsertRef,
  parentTransform: Affine2D,
  parentLayer: string,
  parentColor: string,
  blocks: Map<string, ParsedBlockDef>,
  out: RawDxfEntity[],
  maxTotalEntities: number,
  depth: number,
  visited: Set<string>,
  unresolvedBlocks: Set<string>
): number {
  let dropped = 0;
  if (out.length >= maxTotalEntities) return 1;

  const effectiveLayer = ins.layerName === '0' ? parentLayer : ins.layerName;
  const effectiveColor = ins.inheritColor ? parentColor : ins.color;

  const def = blocks.get(ins.blockKey);
  if (!def || depth > 10 || visited.has(ins.blockKey)) {
    if (!def && ins.rawBlockName && !ins.rawBlockName.startsWith('*')) {
      unresolvedBlocks.add(ins.rawBlockName);
    }
    // Fallback: preserve block insertion point if block definition is missing/external XREF
    const worldPt = applyAffine(parentTransform, { x: ins.ix, y: ins.iy });
    out.push({
      kind: 'Point',
      points: [worldPt],
      layerName: effectiveLayer,
      color: effectiveColor,
      label: ins.rawBlockName || undefined,
      fromBlock: true,
    });
    return 0;
  }

  // Detect empty XREF stub blocks (no entities and no nested inserts)
  if (def.entities.length === 0 && def.inserts.length === 0) {
    if (ins.rawBlockName && !ins.rawBlockName.startsWith('*')) {
      unresolvedBlocks.add(ins.rawBlockName);
    }
    const worldPt = applyAffine(parentTransform, { x: ins.ix, y: ins.iy });
    out.push({
      kind: 'Point',
      points: [worldPt],
      layerName: effectiveLayer,
      color: effectiveColor,
      label: ins.rawBlockName || undefined,
      fromBlock: true,
    });
    return 0;
  }

  visited.add(ins.blockKey);
  const rad = (ins.rotDeg * Math.PI) / 180;
  const cosR = Math.cos(rad);
  const sinR = Math.sin(rad);

  for (let row = 0; row < ins.rowCount; row++) {
    for (let col = 0; col < ins.colCount; col++) {
      if (out.length >= maxTotalEntities) {
        dropped += 1;
        break;
      }
      const dxLocal = col * ins.colSpacing;
      const dyLocal = row * ins.rowSpacing;
      const ox = ins.ix + dxLocal * cosR - dyLocal * sinR;
      const oy = ins.iy + dxLocal * sinR + dyLocal * cosR;
      const localAffine = makeInsertAffine(
        ox,
        oy,
        ins.sx,
        ins.sy,
        ins.rotDeg,
        def.baseX,
        def.baseY
      );
      const worldAffine = composeAffine(parentTransform, localAffine);

      for (const sub of def.entities) {
        if (out.length >= maxTotalEntities) {
          dropped += 1;
          break;
        }
        out.push({
          kind: sub.kind,
          points: sub.points.map((pt) => applyAffine(worldAffine, pt)),
          layerName: sub.layerName === '0' ? effectiveLayer : sub.layerName,
          color: sub.inheritColor ? effectiveColor : sub.color,
          label: sub.label,
          isTextLabel: sub.isTextLabel,
          fromBlock: true,
        });
      }

      for (const nestedIns of def.inserts) {
        if (out.length >= maxTotalEntities) {
          dropped += 1;
          break;
        }
        dropped += expandInsertRecursive(
          nestedIns,
          worldAffine,
          effectiveLayer,
          effectiveColor,
          blocks,
          out,
          maxTotalEntities,
          depth + 1,
          visited,
          unresolvedBlocks
        );
      }
    }
  }

  visited.delete(ins.blockKey);
  return dropped;
}

/** Đọc nhanh tệp ASCII DXF và tự nhận diện hệ tọa độ VN-2000 / đảo trục X-Y / WGS-84 */
export function parseDxfText(text: string, fileName: string): ParsedDxfDocument {
  if (text.startsWith('AutoCAD Binary DXF') || text.slice(0, 128).includes('\u0000')) {
    throw new Error(
      'Tệp này là DXF dạng nhị phân (Binary DXF). Trong AutoCAD hãy chọn Save As → AutoCAD ASCII DXF (.dxf) rồi nạp lại.'
    );
  }
  const pairs = tokenizeDxf(text);
  const layerColors = new Map<string, string>();
  const offLayers = new Set<string>();
  const blocks = new Map<string, ParsedBlockDef>();

  // Locate TABLES, BLOCKS, and ENTITIES sections
  let tablesStart = -1;
  let tablesEnd = -1;
  let blocksStart = -1;
  let blocksEnd = -1;
  let entitiesStart = -1;
  let entitiesEnd = -1;

  let i = 0;
  while (i < pairs.length) {
    if (pairs[i].code === 0 && pairs[i].value.toUpperCase() === 'SECTION') {
      const namePair = pairs[i + 1];
      const secName = namePair?.code === 2 ? namePair.value.toUpperCase() : '';
      const contentStart = i + 2;
      let j = contentStart;
      while (j < pairs.length && !(pairs[j].code === 0 && pairs[j].value.toUpperCase() === 'ENDSEC')) {
        j += 1;
      }
      if (secName === 'TABLES') {
        tablesStart = contentStart;
        tablesEnd = j;
      } else if (secName === 'BLOCKS') {
        blocksStart = contentStart;
        blocksEnd = j;
      } else if (secName === 'ENTITIES') {
        entitiesStart = contentStart;
        entitiesEnd = j;
      }
      i = j + 1;
    } else {
      i += 1;
    }
  }

  // 1. Parse LAYER table for default layer ACI colors & OFF/FROZEN states
  if (tablesStart >= 0) {
    let k = tablesStart;
    while (k < tablesEnd) {
      if (pairs[k].code === 0 && pairs[k].value.toUpperCase() === 'LAYER') {
        k += 1;
        let name = '';
        let aci: number | undefined;
        let isOffOrFrozen = false;
        while (k < tablesEnd && pairs[k].code !== 0) {
          if (pairs[k].code === 2) name = pairs[k].value;
          else if (pairs[k].code === 62) {
            const parsed = parseInt(pairs[k].value, 10);
            if (Number.isFinite(parsed)) {
              if (parsed < 0) isOffOrFrozen = true;
              aci = Math.abs(parsed);
            }
          } else if (pairs[k].code === 70) {
            const flags = parseInt(pairs[k].value, 10) || 0;
            if ((flags & 1) === 1) isOffOrFrozen = true;
          }
          k += 1;
        }
        if (name) {
          layerColors.set(name, aciToHex(aci));
          if (isOffOrFrozen) offLayers.add(name);
        }
      } else {
        k += 1;
      }
    }
  }

  // 2. Parse BLOCKS table (including Dynamic *U... and Dimension *D... blocks + nested INSERT refs)
  if (blocksStart >= 0) {
    let k = blocksStart;
    while (k < blocksEnd) {
      if (pairs[k].code === 0 && pairs[k].value.toUpperCase() === 'BLOCK') {
        k += 1;
        let bName = '';
        let baseX = 0;
        let baseY = 0;
        while (k < blocksEnd && pairs[k].code !== 0) {
          if (pairs[k].code === 2) bName = pairs[k].value.trim();
          else if (pairs[k].code === 10) baseX = parseFloat(pairs[k].value) || 0;
          else if (pairs[k].code === 20) baseY = parseFloat(pairs[k].value) || 0;
          k += 1;
        }
        const blkEntStart = k;
        while (k < blocksEnd && !(pairs[k].code === 0 && pairs[k].value.toUpperCase() === 'ENDBLK')) {
          k += 1;
        }
        const blkEntEnd = k;
        // Skip only AutoCAD Model/Paper space system containers; preserve *U... dynamic & *D... blocks
        const isSpaceBlock = /^\*(MODEL_SPACE|PAPER_SPACE)/i.test(bName);
        if (bName && !isSpaceBlock) {
          const parsedBlk = parseEntitySlice(
            pairs,
            blkEntStart,
            blkEntEnd,
            layerColors,
            50000
          );
          blocks.set(bName.toUpperCase(), {
            baseX,
            baseY,
            entities: parsedBlk.entities,
            inserts: parsedBlk.inserts,
          });
        }
        if (k < blocksEnd) k += 1;
      } else {
        k += 1;
      }
    }
  }

  // 3. Scan FULL ENTITIES section (high ceiling 250k + dedicated 80k budget for blocks so background parcel layers NEVER starve pipeline layers or blocks!)
  if (entitiesStart < 0) {
    throw new Error('Tệp DXF không có mục ENTITIES hoặc là tệp DXF nhị phân không hỗ trợ.');
  }
  const MAX_SCAN_DIRECT = 220000;
  const MAX_SCAN_WITH_BLOCKS = 300000;
  const parsedMain = parseEntitySlice(
    pairs,
    entitiesStart,
    entitiesEnd,
    layerColors,
    MAX_SCAN_DIRECT
  );

  // Expand all top-level and nested INSERT / DIMENSION blocks FIRST with dedicated priority
  const blockEntities: RawDxfEntity[] = [];
  const unresolvedSet = new Set<string>();
  const visited = new Set<string>();
  let skippedCount = parsedMain.skippedCount;

  for (const ins of parsedMain.inserts) {
    if (blockEntities.length >= 120000) {
      skippedCount += 1;
      continue;
    }
    skippedCount += expandInsertRecursive(
      ins,
      IDENTITY_AFFINE,
      ins.layerName,
      ins.color,
      blocks,
      blockEntities,
      120000,
      0,
      visited,
      unresolvedSet
    );
  }

  // Combine direct entities + block entities cleanly within overall memory ceiling
  const directKeep = Math.max(0, MAX_SCAN_WITH_BLOCKS - blockEntities.length);
  const entities: RawDxfEntity[] = [];
  for (let idx = 0; idx < parsedMain.entities.length && idx < directKeep; idx++) {
    const { inheritColor: _ic, ...rest } = parsedMain.entities[idx];
    entities.push(rest);
  }
  if (parsedMain.entities.length > directKeep) {
    skippedCount += parsedMain.entities.length - directKeep;
  }
  for (const be of blockEntities) {
    entities.push(be);
  }

  if (entities.length === 0) {
    throw new Error(
      'Không đọc được đối tượng hình học (LINE, POLYLINE, SPLINE, SOLID, CIRCLE, ARC, LEADER, BLOCK, TEXT) trong tệp DXF.'
    );
  }

  // Summarize sub-layers & raw bounding box
  const layerCounts = new Map<string, { color: string; count: number }>();
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const ent of entities) {
    const prev = layerCounts.get(ent.layerName);
    if (prev) {
      prev.count += 1;
    } else {
      layerCounts.set(ent.layerName, {
        color: layerColors.get(ent.layerName) || ent.color,
        count: 1,
      });
    }
    for (const pt of ent.points) {
      if (pt.x < minX) minX = pt.x;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.y > maxY) maxY = pt.y;
    }
  }

  const rawBounds =
    Number.isFinite(minX) && Number.isFinite(minY) ? { minX, maxX, minY, maxY } : null;

  // Smart VN-2000 coordinate detection (supports meter and mm drawings)
  let detection: DxfCoordDetection = 'local';
  let suggestedSwapAxes = false;
  let suggestedUnitScale: 1 | 0.001 = 1;

  if (rawBounds) {
    const cx = (rawBounds.minX + rawBounds.maxX) / 2;
    const cy = (rawBounds.minY + rawBounds.maxY) / 2;

    const isEastingM = (v: number) => v >= 120000 && v <= 980000;
    const isNorthingM = (v: number) => v >= 850000 && v <= 2750000;

    if (isEastingM(cx) && isNorthingM(cy)) {
      detection = 'vn2000_standard';
      suggestedSwapAxes = false;
    } else if (isNorthingM(cx) && isEastingM(cy)) {
      detection = 'vn2000_swapped';
      suggestedSwapAxes = true;
    } else if (isEastingM(cx * 0.001) && isNorthingM(cy * 0.001)) {
      detection = 'vn2000_standard';
      suggestedSwapAxes = false;
      suggestedUnitScale = 0.001;
    } else if (isNorthingM(cx * 0.001) && isEastingM(cy * 0.001)) {
      detection = 'vn2000_swapped';
      suggestedSwapAxes = true;
      suggestedUnitScale = 0.001;
    } else if (cx >= 100 && cx <= 116 && cy >= 6 && cy <= 25) {
      detection = 'wgs84';
      suggestedSwapAxes = false;
    } else if (cy >= 100 && cy <= 116 && cx >= 6 && cx <= 25) {
      detection = 'wgs84';
      suggestedSwapAxes = true;
    }
  }

  const layers: ReferenceSubLayerMeta[] = Array.from(layerCounts.entries())
    .map(([name, info]) => ({
      name,
      color: info.color,
      count: info.count,
      ...(offLayers.has(name) ? { defaultOff: true } : {}),
    }))
    .sort((a, b) => b.count - a.count);

  return {
    fileName,
    entities,
    layers,
    detection,
    suggestedSwapAxes,
    suggestedUnitScale,
    rawBounds,
    skippedCount,
    blockCount: parsedMain.inserts.length,
    unresolvedBlocks: Array.from(unresolvedSet).slice(0, 20),
  };
}

export interface BuildDxfReferenceOptions {
  provinceId: string;
  zone: ProjectionZone;
  swapAxes: boolean;
  unitScale: 1 | 0.001;
  coordMode: 'vn2000' | 'wgs84';
  selectedLayerNames: Set<string>;
  useOriginalColors: boolean;
  unifiedColor: string;
  opacity: number;
  lineWeight: number;
  includeTextLabels: boolean;
  customName?: string;
}

/** Chuyển đổi ParsedDxfDocument sang ReferenceLayer chuẩn WGS-84 sẵn sàng chồng lên bản đồ */
export function buildDxfReferenceLayer(
  doc: ParsedDxfDocument,
  options: BuildDxfReferenceOptions
): ReferenceLayer {
  const province = getProvinceById(options.provinceId);
  const features: ReferenceFeature[] = [];

  let north = -90;
  let south = 90;
  let east = -180;
  let west = 180;
  let validCount = 0;

  const roundCoord = (v: number) => Math.round(v * 1e7) / 1e7;

  const convertPoint = (pt: RawPoint2D): [number, number] | null => {
    const sx = pt.x * options.unitScale;
    const sy = pt.y * options.unitScale;
    let lat: number;
    let lon: number;
    if (options.coordMode === 'wgs84') {
      lon = options.swapAxes ? sy : sx;
      lat = options.swapAxes ? sx : sy;
    } else {
      const easting = options.swapAxes ? sy : sx;
      const northing = options.swapAxes ? sx : sy;
      const wgs = vn2000ToWGS84(northing, easting, province.centralMeridian, options.zone);
      lat = wgs.lat;
      lon = wgs.lon;
    }
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lon) ||
      lat < -85 ||
      lat > 85 ||
      lon < -180 ||
      lon > 180
    ) {
      return null;
    }
    return [roundCoord(lat), roundCoord(lon)];
  };

  // 1. Separate initially selected (visible) entities vs unchecked (hidden-by-default) entities
  const selectedEntities: RawDxfEntity[] = [];
  const uncheckedByLayer = new Map<string, RawDxfEntity[]>();
  for (const ent of doc.entities) {
    if (ent.isTextLabel && !options.includeTextLabels) continue;
    if (options.selectedLayerNames.has(ent.layerName)) {
      selectedEntities.push(ent);
    } else {
      const list = uncheckedByLayer.get(ent.layerName);
      if (list) list.push(ent);
      else uncheckedByLayer.set(ent.layerName, [ent]);
    }
  }

  const MAX_RENDER_FEATURES = 90000;
  let finalSelected = selectedEntities;

  if (selectedEntities.length > MAX_RENDER_FEATURES) {
    // Keep 100% of block entities and 100% of small/medium layers (<= 8,000 entities)
    const perLayerCounts = new Map<string, number>();
    for (const ent of selectedEntities) {
      if (ent.fromBlock) continue;
      perLayerCounts.set(ent.layerName, (perLayerCounts.get(ent.layerName) || 0) + 1);
    }

    const guaranteed: RawDxfEntity[] = [];
    const heavyBuckets = new Map<string, RawDxfEntity[]>();
    for (const ent of selectedEntities) {
      if (ent.fromBlock || (perLayerCounts.get(ent.layerName) || 0) <= 8000) {
        guaranteed.push(ent);
      } else {
        const list = heavyBuckets.get(ent.layerName);
        if (list) list.push(ent);
        else heavyBuckets.set(ent.layerName, [ent]);
      }
    }

    finalSelected = guaranteed.slice(0, MAX_RENDER_FEATURES);
    const remainingBudget = Math.max(0, MAX_RENDER_FEATURES - finalSelected.length);
    if (remainingBudget > 0 && heavyBuckets.size > 0) {
      const perHeavyQuota = Math.max(500, Math.floor(remainingBudget / heavyBuckets.size));
      for (const bucket of heavyBuckets.values()) {
        if (bucket.length <= perHeavyQuota) {
          finalSelected.push(...bucket);
        } else {
          // Even stride across the heavy layer so spatial coverage remains balanced
          const step = bucket.length / perHeavyQuota;
          for (let i = 0; i < perHeavyQuota; i++) {
            const picked = bucket[Math.min(bucket.length - 1, Math.floor(i * step))];
            finalSelected.push(picked);
          }
        }
      }
    }
  }

  const pushConvertedEntity = (ent: RawDxfEntity, updateBounds: boolean): boolean => {
    const coords: [number, number][] = [];
    for (const pt of ent.points) {
      const wgs = convertPoint(pt);
      if (wgs) coords.push(wgs);
    }

    if (ent.kind === 'Polygon' && coords.length < 3) return false;
    if (ent.kind === 'LineString' && coords.length < 2) return false;
    if (ent.kind === 'Point' && coords.length < 1) return false;

    if (updateBounds) {
      for (const [lat, lon] of coords) {
        if (lat > north) north = lat;
        if (lat < south) south = lat;
        if (lon > east) east = lon;
        if (lon < west) west = lon;
        validCount += 1;
      }
    }

    features.push({
      name: ent.label || ent.layerName,
      geometryType: ent.kind,
      coordinates: coords,
      color: ent.color,
      layerName: ent.layerName,
      isTextLabel: ent.isTextLabel,
    });
    return true;
  };

  for (const ent of finalSelected) {
    pushConvertedEntity(ent, true);
  }

  if (features.length === 0 || validCount === 0) {
    throw new Error(
      'Không có đối tượng hợp lệ sau khi chuyển tọa độ. Hãy kiểm tra lại công tắc Đảo trục X/Y, đơn vị (m/mm) hoặc chọn đúng Tỉnh/Múi chiếu.'
    );
  }

  // 2. With remaining feature budget, also pre-cache unchecked layers (smallest first) as hiddenSubLayers
  // so the user can turn them ON or OFF freely after import without re-uploading the DXF!
  const cachedHiddenLayerNames = new Set<string>();
  const hiddenSubLayers: string[] = [];
  const uncheckedEntries = Array.from(uncheckedByLayer.entries()).sort(
    (a, b) => a[1].length - b[1].length
  );

  for (const [layerName, list] of uncheckedEntries) {
    hiddenSubLayers.push(layerName);
    const headroom = MAX_RENDER_FEATURES - features.length;
    if (headroom <= 0) continue;
    if (list.length <= headroom) {
      for (const ent of list) {
        pushConvertedEntity(ent, false);
      }
      cachedHiddenLayerNames.add(layerName);
    }
  }

  // Also include any doc.layers not in selectedLayerNames (e.g. text-only layers when includeTextLabels=false)
  for (const l of doc.layers) {
    if (!options.selectedLayerNames.has(l.name) && !hiddenSubLayers.includes(l.name)) {
      hiddenSubLayers.push(l.name);
    }
  }

  const bounds: MapBounds = { north, south, east, west };
  const allSubLayers: ReferenceSubLayerMeta[] = doc.layers.map((l) => {
    const isSelected = options.selectedLayerNames.has(l.name);
    const isCachedHidden = cachedHiddenLayerNames.has(l.name);
    const hadEntities = uncheckedByLayer.has(l.name);
    if (!isSelected && hadEntities && !isCachedHidden) {
      return { ...l, omittedFromCache: true };
    }
    return l;
  });

  const baseName =
    (options.customName || doc.fileName).replace(/\.dxf$/i, '').slice(0, 48) || 'Bản vẽ DXF';

  return {
    id: `dxf_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: baseName,
    format: 'dxf',
    color: options.unifiedColor,
    useOriginalColors: options.useOriginalColors,
    opacity: options.opacity,
    lineWeight: options.lineWeight,
    subLayers: allSubLayers,
    hiddenSubLayers,
    visible: true,
    features,
    bounds,
    createdAt: Date.now(),
  };
}
