import { PipeBendVertex, SurveyPipeLink, SurveyPoint } from '../types/survey';

const EARTH_RADIUS_M = 6371008.8;

/** Khoảng cách trắc địa Haversine (m) */
export function haversineDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 2 * EARTH_RADIUS_M * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/** Khoảng cách phẳng theo VN-2000 (m) — khớp trực tiếp với AutoCAD */
export function planarDistance(p1: Pick<SurveyPoint, 'northing' | 'easting'>, p2: Pick<SurveyPoint, 'northing' | 'easting'>): number {
  return Math.hypot(p2.easting - p1.easting, p2.northing - p1.northing);
}

export interface PolylineVertex {
  lat: number;
  lon: number;
  northing: number;
  easting: number;
}

/** Trả về đầy đủ dãy đỉnh [nút đầu, ...điểm uốn, nút cuối] của 1 đoạn ống */
export function getPipeLinkVertices(
  fromPt: Pick<SurveyPoint, 'lat' | 'lon' | 'northing' | 'easting'>,
  toPt: Pick<SurveyPoint, 'lat' | 'lon' | 'northing' | 'easting'>,
  waypoints?: PipeBendVertex[]
): PolylineVertex[] {
  const verts: PolylineVertex[] = [
    { lat: fromPt.lat, lon: fromPt.lon, northing: fromPt.northing, easting: fromPt.easting },
  ];
  if (waypoints && waypoints.length > 0) {
    for (const wp of waypoints) {
      verts.push({ lat: wp.lat, lon: wp.lon, northing: wp.northing, easting: wp.easting });
    }
  }
  verts.push({ lat: toPt.lat, lon: toPt.lon, northing: toPt.northing, easting: toPt.easting });
  return verts;
}

/** Tính khoảng cách từng đoạn nhỏ giữa 2 đỉnh theo bản đồ (ưu tiên phẳng VN-2000, dự phòng Haversine) */
export function vertexStepDistance(a: PolylineVertex, b: PolylineVertex): number {
  if (
    Number.isFinite(a.northing) &&
    Number.isFinite(a.easting) &&
    Number.isFinite(b.northing) &&
    Number.isFinite(b.easting)
  ) {
    return planarDistance(a, b);
  }
  return haversineDistance(a.lat, a.lon, b.lat, b.lon);
}

/** Tổng chiều dài ống trên bản đồ (m) tính dọc theo toàn bộ các điểm uốn */
export function computePipeLinkLength(
  fromPt: Pick<SurveyPoint, 'lat' | 'lon' | 'northing' | 'easting'>,
  toPt: Pick<SurveyPoint, 'lat' | 'lon' | 'northing' | 'easting'>,
  waypoints?: PipeBendVertex[]
): number {
  const verts = getPipeLinkVertices(fromPt, toPt, waypoints);
  let total = 0;
  for (let i = 1; i < verts.length; i++) {
    total += vertexStepDistance(verts[i - 1], verts[i]);
  }
  return total;
}

/** Điểm chính giữa thực tế (50% chiều dài) dọc theo đường ống có uốn cong */
export function getPipeLinkMidpoint(
  fromPt: Pick<SurveyPoint, 'lat' | 'lon' | 'northing' | 'easting'>,
  toPt: Pick<SurveyPoint, 'lat' | 'lon' | 'northing' | 'easting'>,
  waypoints?: PipeBendVertex[]
): PolylineVertex {
  const verts = getPipeLinkVertices(fromPt, toPt, waypoints);
  if (verts.length === 2) {
    return {
      lat: (verts[0].lat + verts[1].lat) / 2,
      lon: (verts[0].lon + verts[1].lon) / 2,
      northing: (verts[0].northing + verts[1].northing) / 2,
      easting: (verts[0].easting + verts[1].easting) / 2,
    };
  }
  const segLens: number[] = [];
  let total = 0;
  for (let i = 1; i < verts.length; i++) {
    const d = vertexStepDistance(verts[i - 1], verts[i]);
    segLens.push(d);
    total += d;
  }
  if (total <= 0) return verts[0];
  const half = total / 2;
  let acc = 0;
  for (let i = 0; i < segLens.length; i++) {
    const d = segLens[i];
    if (acc + d >= half && d > 0) {
      const t = (half - acc) / d;
      const a = verts[i];
      const b = verts[i + 1];
      return {
        lat: a.lat + (b.lat - a.lat) * t,
        lon: a.lon + (b.lon - a.lon) * t,
        northing: a.northing + (b.northing - a.northing) * t,
        easting: a.easting + (b.easting - a.easting) * t,
      };
    }
    acc += d;
  }
  return verts[verts.length - 1];
}

/** Tìm vị trí cắt gần nhất trên 1 đoạn ống (trả về splitWaypointIndex trong 0..waypoints.length) */
export function findClosestSubSegmentOnLink(
  fromPt: SurveyPoint,
  toPt: SurveyPoint,
  waypoints: PipeBendVertex[] | undefined,
  lat: number,
  lon: number
): { splitWaypointIndex: number; distSq: number } {
  const verts = getPipeLinkVertices(fromPt, toPt, waypoints);
  const cosLat = Math.cos((lat * Math.PI) / 180);
  let bestIdx = 0;
  let bestDistSq = Infinity;

  for (let i = 0; i < verts.length - 1; i++) {
    const a = verts[i];
    const b = verts[i + 1];
    const ax = (a.lon - lon) * cosLat;
    const ay = a.lat - lat;
    const bx = (b.lon - lon) * cosLat;
    const by = b.lat - lat;
    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    let t = 0;
    if (lenSq > 0) {
      t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / lenSq));
    }
    const px = ax + t * dx;
    const py = ay + t * dy;
    const dSq = px * px + py * py;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestIdx = i;
    }
  }
  return { splitWaypointIndex: bestIdx, distSq: bestDistSq };
}

/** Tìm đoạn ống nối gần tâm ngắm nhất để chèn nút vào giữa ống */
export function findClosestPipeLinkSplit(
  links: SurveyPipeLink[],
  ptMap: Map<string, SurveyPoint>,
  lat: number,
  lon: number
): {
  link: SurveyPipeLink;
  from: SurveyPoint;
  to: SurveyPoint;
  splitWaypointIndex: number;
} | null {
  let best: {
    link: SurveyPipeLink;
    from: SurveyPoint;
    to: SurveyPoint;
    splitWaypointIndex: number;
    distSq: number;
  } | null = null;

  for (const link of links) {
    const from = ptMap.get(link.fromPointId);
    const to = ptMap.get(link.toPointId);
    if (!from || !to || from.id === to.id) continue;
    const sub = findClosestSubSegmentOnLink(from, to, link.waypoints, lat, lon);
    if (!best || sub.distSq < best.distSq) {
      best = { link, from, to, splitWaypointIndex: sub.splitWaypointIndex, distSq: sub.distSq };
    }
  }
  if (!best) return null;
  return {
    link: best.link,
    from: best.from,
    to: best.to,
    splitWaypointIndex: best.splitWaypointIndex,
  };
}

/** Góc phương vị (độ 0–360 từ hướng Bắc theo chiều kim đồng hồ) */
export function azimuthDegrees(p1: Pick<SurveyPoint, 'northing' | 'easting'>, p2: Pick<SurveyPoint, 'northing' | 'easting'>): number {
  const dE = p2.easting - p1.easting;
  const dN = p2.northing - p1.northing;
  let deg = (Math.atan2(dE, dN) * 180) / Math.PI;
  if (deg < 0) deg += 360;
  return deg;
}

/** Góc phương vị WGS-84 (0–360° từ hướng Bắc) */
export function haversineBearingDegrees(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const phi1 = toRad(lat1);
  const phi2 = toRad(lat2);
  const dLam = toRad(lon2 - lon1);
  const y = Math.sin(dLam) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLam);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

export function bearingToVietnameseCardinal(deg: number): string {
  const dirs = ['B', 'ĐB', 'Đ', 'ĐN', 'N', 'TN', 'T', 'TB'];
  const idx = Math.round((((deg % 360) + 360) % 360) / 45) % 8;
  return dirs[idx];
}

/** Diện tích đa giác trên mặt cầu (m²) dùng cho thước đo bản đồ khi >= 3 mốc */
export function computePolygonAreaMeters2(points: { lat: number; lon: number }[]): number {
  if (points.length < 3) return 0;
  const avgLat = points.reduce((s, p) => s + p.lat, 0) / points.length;
  const cosLat = Math.cos((avgLat * Math.PI) / 180);
  const mPerDegLat = 111320;
  const mPerDegLon = 111320 * cosLat;
  const origin = points[0];
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const ax = (a.lon - origin.lon) * mPerDegLon;
    const ay = (a.lat - origin.lat) * mPerDegLat;
    const bx = (b.lon - origin.lon) * mPerDegLon;
    const by = (b.lat - origin.lat) * mPerDegLat;
    sum += ax * by - bx * ay;
  }
  return Math.abs(sum) * 0.5;
}

export function formatArea(m2: number): string {
  if (m2 >= 10000) return `${(m2 / 10000).toFixed(3)} ha`;
  return `${m2.toFixed(1)} m²`;
}

/** Tìm chỉ số toPoint (1..length-1) của đoạn ống gần tọa độ (lat, lon) nhất */
export function findClosestSegmentIndex(
  points: SurveyPoint[],
  lat: number,
  lon: number
): number {
  if (points.length < 2) return -1;
  const cosLat = Math.cos((lat * Math.PI) / 180);
  let bestIdx = 1;
  let bestDistSq = Infinity;

  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const ax = (a.lon - lon) * cosLat;
    const ay = a.lat - lat;
    const bx = (b.lon - lon) * cosLat;
    const by = b.lat - lat;
    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    let t = 0;
    if (lenSq > 0) {
      t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / lenSq));
    }
    const px = ax + t * dx;
    const py = ay + t * dy;
    const dSq = px * px + py * py;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestIdx = i;
    }
  }
  return bestIdx;
}

/** Bề rộng mương đào ước tính (m) theo đường kính ống cấp nước (TCVN) */
export function estimateTrenchWidthMeters(diameter: string): number {
  const num = parseInt(diameter.replace(/[^\d]/g, ''), 10);
  if (!Number.isFinite(num) || num <= 0) return 0.6;
  if (num <= 110) return 0.5;
  if (num <= 200) return 0.65;
  if (num <= 315) return 0.8;
  return 0.95;
}

export const DEFAULT_BURIAL_DEPTH_M = 0.8;

export function computeExcavationStats(
  lengthMeters: number,
  diameter: string,
  burialDepth?: number
): {
  trenchWidth: number;
  depthMeters: number;
  surfaceAreaM2: number;
  excavationVolumeM3: number;
} {
  const trenchWidth = estimateTrenchWidthMeters(diameter);
  const depthMeters =
    typeof burialDepth === 'number' && Number.isFinite(burialDepth) && burialDepth > 0
      ? burialDepth
      : DEFAULT_BURIAL_DEPTH_M;
  const surfaceAreaM2 = lengthMeters * trenchWidth;
  const excavationVolumeM3 = surfaceAreaM2 * depthMeters;
  return { trenchWidth, depthMeters, surfaceAreaM2, excavationVolumeM3 };
}

export interface PointStats {
  segmentLength: number;
  cumulativeLength: number;
  stationLabel: string;
}

export function formatStation(meters: number): string {
  const km = Math.floor(meters / 1000);
  const rem = meters - km * 1000;
  return `Km${km}+${rem.toFixed(1).padStart(5, '0')}`;
}

export function computeRouteStats(points: SurveyPoint[]): {
  perPoint: Map<string, PointStats>;
  totalLength: number;
} {
  const perPoint = new Map<string, PointStats>();
  let cumulative = 0;

  for (let i = 0; i < points.length; i++) {
    const pt = points[i];
    const seg = i === 0 ? 0 : planarDistance(points[i - 1], pt);
    cumulative += seg;
    perPoint.set(pt.id, {
      segmentLength: seg,
      cumulativeLength: cumulative,
      stationLabel: formatStation(cumulative),
    });
  }

  return { perPoint, totalLength: cumulative };
}

export function formatDistance(meters: number): string {
  if (meters >= 1000) return `${(meters / 1000).toFixed(2)} km`;
  return `${meters.toFixed(1)} m`;
}

/** Khoảng cách vuông góc từ điểm p đến đoạn thẳng a-b trong hệ phẳng VN-2000 (m) */
function perpendicularDistance(
  p: SurveyPoint,
  a: SurveyPoint,
  b: SurveyPoint
): number {
  const dx = b.easting - a.easting;
  const dy = b.northing - a.northing;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) {
    return Math.hypot(p.easting - a.easting, p.northing - a.northing);
  }
  const num = Math.abs(dy * p.easting - dx * p.northing + b.easting * a.northing - b.northing * a.easting);
  return num / Math.sqrt(lenSq);
}

function rdpSegment(points: SurveyPoint[], epsilon: number): SurveyPoint[] {
  if (points.length <= 2) return points;

  let maxDist = 0;
  let index = 0;
  const first = points[0];
  const last = points[points.length - 1];

  for (let i = 1; i < points.length - 1; i++) {
    const d = perpendicularDistance(points[i], first, last);
    if (d > maxDist) {
      index = i;
      maxDist = d;
    }
  }

  if (maxDist > epsilon) {
    const left = rdpSegment(points.slice(0, index + 1), epsilon);
    const right = rdpSegment(points.slice(index), epsilon);
    return [...left.slice(0, -1), ...right];
  }
  return [first, last];
}

/**
 * Thuật toán Ramer-Douglas-Peucker có bảo toàn các điểm nút chuyên ngành
 * (van chặn, trụ cứu hỏa, hố đồng hồ, điểm đấu nối, giao cắt...).
 * Chia tuyến thành các đoạn giữa hai nút quan trọng và làm mượt từng đoạn
 * để đường thẳng không bị răng cưa khi xuất sang AutoCAD mà vẫn giữ nguyên góc ngoặt.
 */
export function simplifyRouteRDP(points: SurveyPoint[], epsilonMeters: number): SurveyPoint[] {
  if (points.length <= 2 || epsilonMeters <= 0) return points;

  const mustKeepIndices: number[] = [];
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const isEndpoint = i === 0 || i === points.length - 1;
    const isSpecialNode = p.nodeType !== 'normal';
    const hasNote = p.note.trim().length > 0;
    const attrChanged =
      i > 0 &&
      (p.diameter !== points[i - 1].diameter ||
        p.material !== points[i - 1].material ||
        p.surface !== points[i - 1].surface);

    if (isEndpoint || isSpecialNode || hasNote || attrChanged) {
      mustKeepIndices.push(i);
    }
  }

  const result: SurveyPoint[] = [];
  for (let s = 0; s < mustKeepIndices.length - 1; s++) {
    const startIdx = mustKeepIndices[s];
    const endIdx = mustKeepIndices[s + 1];
    const chunk = points.slice(startIdx, endIdx + 1);
    const simplified = rdpSegment(chunk, epsilonMeters);
    if (s === 0) {
      result.push(...simplified);
    } else {
      result.push(...simplified.slice(1));
    }
  }

  return result.map((pt, idx) => ({ ...pt, order: idx + 1 }));
}

export interface QuantitySummaryRow {
  key: string;
  diameter: string;
  material: string;
  surface: string;
  lengthMeters: number;
  segmentCount: number;
  surfaceAreaM2: number;
  excavationVolumeM3: number;
}

/** Bóc tách khối lượng hoàn trả mặt đường & vật tư ống theo từng đoạn */
export function computeQuantitySummary(points: SurveyPoint[]): {
  byCombo: QuantitySummaryRow[];
  bySurface: Record<string, number>;
  byDiameter: Record<string, number>;
  totalLength: number;
} {
  const comboMap = new Map<string, QuantitySummaryRow>();
  const bySurface: Record<string, number> = {};
  const byDiameter: Record<string, number> = {};
  let totalLength = 0;

  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    const segLen = planarDistance(prev, curr);
    totalLength += segLen;

    // Thuộc tính của đoạn ống lấy theo điểm cuối (hoặc điểm khai báo đoạn)
    const diam = curr.diameter;
    const mat = curr.material;
    const surf = curr.surface;
    const key = `${diam}|${mat}|${surf}`;

    const exc = computeExcavationStats(segLen, diam, curr.burialDepth);
    const existing = comboMap.get(key);
    if (existing) {
      existing.lengthMeters += segLen;
      existing.segmentCount += 1;
      existing.surfaceAreaM2 += exc.surfaceAreaM2;
      existing.excavationVolumeM3 += exc.excavationVolumeM3;
    } else {
      comboMap.set(key, {
        key,
        diameter: diam,
        material: mat,
        surface: surf,
        lengthMeters: segLen,
        segmentCount: 1,
        surfaceAreaM2: exc.surfaceAreaM2,
        excavationVolumeM3: exc.excavationVolumeM3,
      });
    }

    bySurface[surf] = (bySurface[surf] || 0) + segLen;
    byDiameter[diam] = (byDiameter[diam] || 0) + segLen;
  }

  const byCombo = Array.from(comboMap.values()).sort((a, b) => b.lengthMeters - a.lengthMeters);
  return { byCombo, bySurface, byDiameter, totalLength };
}

export interface ElevationProfilePoint {
  point: SurveyPoint;
  index: number;
  distance: number; // cumulative station (m)
  elevation: number;
  slopePercentFromPrev: number | null;
  role: 'peak' | 'valley' | 'normal';
}

export interface ElevationProfileSummary {
  samples: ElevationProfilePoint[];
  minElevation: number;
  maxElevation: number;
  elevationDrop: number; // start - end
  maxSlopePercent: number;
  peakIds: string[];
  valleyIds: string[];
}

/** Tính toán trắc dọc cao độ và tự động gợi ý đỉnh (van xả khí) / đáy (van xả cặn) */
export function computeElevationProfile(points: SurveyPoint[]): ElevationProfileSummary | null {
  const { perPoint } = computeRouteStats(points);
  const samples: ElevationProfilePoint[] = [];

  for (let i = 0; i < points.length; i++) {
    const pt = points[i];
    if (typeof pt.elevation !== 'number' || !Number.isFinite(pt.elevation)) continue;
    const st = perPoint.get(pt.id);
    const dist = st ? st.cumulativeLength : 0;
    const prev = samples.length > 0 ? samples[samples.length - 1] : null;
    const dDist = prev ? dist - prev.distance : 0;
    const slope = prev && dDist > 0.1 ? ((pt.elevation - prev.elevation) / dDist) * 100 : null;

    samples.push({
      point: pt,
      index: i,
      distance: dist,
      elevation: pt.elevation,
      slopePercentFromPrev: slope,
      role: 'normal',
    });
  }

  if (samples.length < 2) return null;

  let minEl = samples[0].elevation;
  let maxEl = samples[0].elevation;
  let maxSlope = 0;
  const peakIds: string[] = [];
  const valleyIds: string[] = [];

  for (let i = 0; i < samples.length; i++) {
    const cur = samples[i];
    if (cur.elevation < minEl) minEl = cur.elevation;
    if (cur.elevation > maxEl) maxEl = cur.elevation;
    if (cur.slopePercentFromPrev !== null) {
      maxSlope = Math.max(maxSlope, Math.abs(cur.slopePercentFromPrev));
    }

    if (i > 0 && i < samples.length - 1) {
      const prevEl = samples[i - 1].elevation;
      const nextEl = samples[i + 1].elevation;
      if (cur.elevation > prevEl + 0.05 && cur.elevation > nextEl + 0.05) {
        cur.role = 'peak';
        peakIds.push(cur.point.id);
      } else if (cur.elevation < prevEl - 0.05 && cur.elevation < nextEl - 0.05) {
        cur.role = 'valley';
        valleyIds.push(cur.point.id);
      }
    }
  }

  return {
    samples,
    minElevation: minEl,
    maxElevation: maxEl,
    elevationDrop: samples[0].elevation - samples[samples.length - 1].elevation,
    maxSlopePercent: maxSlope,
    peakIds,
    valleyIds,
  };
}

/** Tổng hợp khối lượng cho toàn mạng lưới (mô hình Nút – Ống thống nhất hoặc tuyến cũ) */
export function computeNetworkQuantitySummary(
  mainPoints: SurveyPoint[],
  branches: { points: SurveyPoint[] }[] = [],
  pipeLinks: SurveyPipeLink[] = [],
  standalonePoints: SurveyPoint[] = [],
  unifiedGraph = false
): {
  byCombo: QuantitySummaryRow[];
  bySurface: Record<string, number>;
  byDiameter: Record<string, number>;
  mainLength: number;
  branchLength: number;
  linkLength: number;
  totalLength: number;
  totalSurfaceAreaM2: number;
  totalExcavationVolumeM3: number;
} {
  const comboMap = new Map<string, QuantitySummaryRow>();
  const bySurface: Record<string, number> = {};
  const byDiameter: Record<string, number> = {};
  let mainLength = 0;
  let branchLength = 0;
  let linkLength = 0;
  let totalSurfaceAreaM2 = 0;
  let totalExcavationVolumeM3 = 0;

  const pushSegment = (
    segLen: number,
    diameter: string,
    material: string,
    surface: string,
    burialDepth?: number
  ) => {
    const exc = computeExcavationStats(segLen, diameter, burialDepth);
    totalSurfaceAreaM2 += exc.surfaceAreaM2;
    totalExcavationVolumeM3 += exc.excavationVolumeM3;

    const key = `${diameter}|${material}|${surface}`;
    const existing = comboMap.get(key);
    if (existing) {
      existing.lengthMeters += segLen;
      existing.segmentCount += 1;
      existing.surfaceAreaM2 += exc.surfaceAreaM2;
      existing.excavationVolumeM3 += exc.excavationVolumeM3;
    } else {
      comboMap.set(key, {
        key,
        diameter,
        material,
        surface,
        lengthMeters: segLen,
        segmentCount: 1,
        surfaceAreaM2: exc.surfaceAreaM2,
        excavationVolumeM3: exc.excavationVolumeM3,
      });
    }
    bySurface[surface] = (bySurface[surface] || 0) + segLen;
    byDiameter[diameter] = (byDiameter[diameter] || 0) + segLen;
  };

  if (!unifiedGraph) {
    const accumulate = (pts: SurveyPoint[], isMain: boolean) => {
      for (let i = 1; i < pts.length; i++) {
        const segLen = planarDistance(pts[i - 1], pts[i]);
        if (isMain) mainLength += segLen;
        else branchLength += segLen;

        const curr = pts[i];
        pushSegment(segLen, curr.diameter, curr.material, curr.surface, curr.burialDepth);
      }
    };

    accumulate(mainPoints, true);
    for (const br of branches) {
      accumulate(br.points, false);
    }
  }

  if (pipeLinks.length > 0) {
    const ptMap = new Map<string, SurveyPoint>();
    for (const p of mainPoints) ptMap.set(p.id, p);
    for (const br of branches) {
      for (const p of br.points) ptMap.set(p.id, p);
    }
    for (const p of standalonePoints) ptMap.set(p.id, p);

    for (const link of pipeLinks) {
      const a = ptMap.get(link.fromPointId);
      const b = ptMap.get(link.toPointId);
      if (!a || !b || a.id === b.id) continue;
      const segLen = computePipeLinkLength(a, b, link.waypoints);
      linkLength += segLen;
      pushSegment(segLen, link.diameter, link.material, link.surface, link.burialDepth);
    }
  }

  return {
    byCombo: Array.from(comboMap.values()).sort((a, b) => b.lengthMeters - a.lengthMeters),
    bySurface,
    byDiameter,
    mainLength,
    branchLength,
    linkLength,
    totalLength: mainLength + branchLength + linkLength,
    totalSurfaceAreaM2,
    totalExcavationVolumeM3,
  };
}

