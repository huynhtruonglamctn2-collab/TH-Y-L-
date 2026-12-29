import { ProjectionZone } from '../types/survey';
import { formatCoordVN, formatLatLon, vn2000ToWGS84, wgs84ToVN2000 } from './vn2000';

export type DetectedCoordinateKind =
  | 'google_maps_url'
  | 'wgs84_dms'
  | 'wgs84_dd'
  | 'vn2000_ne';

export interface ParsedCoordinateCandidate {
  lat: number;
  lon: number;
  northing: number;
  easting: number;
  kind: DetectedCoordinateKind;
  kindLabel: string;
  axisHint?: string;
}

export interface ParsedCoordinateResult extends ParsedCoordinateCandidate {
  rawText: string;
  swapped: boolean;
  alternate?: ParsedCoordinateCandidate;
}

export interface TempCoordinatePin {
  lat: number;
  lon: number;
  northing: number;
  easting: number;
  kindLabel: string;
  inputText: string;
  createdAt: number;
}

export interface RecentSearchedCoord {
  id: string;
  lat: number;
  lon: number;
  northing: number;
  easting: number;
  kindLabel: string;
  displayText: string;
  timestamp: number;
}

const RECENT_COORDS_KEY = 'thuylo_recent_search_coords_v1';
const MAX_RECENT_COORDS = 5;

function isValidLatLon(lat: number, lon: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= -85 &&
    lat <= 85 &&
    lon >= -180 &&
    lon <= 180
  );
}

function isNearVietnamLatLon(lat: number, lon: number): boolean {
  return lat >= 5 && lat <= 27 && lon >= 99 && lon <= 120;
}

function parseLocaleNumber(raw: string): number | null {
  const cleaned = raw
    .trim()
    .replace(/m$/i, '')
    .replace(/\s+/g, '');
  if (!cleaned) return null;
  // Normalize comma decimal if no dot is present
  let normalized = cleaned;
  if (cleaned.includes(',') && !cleaned.includes('.')) {
    const parts = cleaned.split(',');
    if (parts.length === 2 && parts[1].length > 0) {
      normalized = `${parts[0]}.${parts[1]}`;
    } else {
      return null;
    }
  } else if (cleaned.includes(',') && cleaned.includes('.')) {
    // e.g. 1,209,345.12 -> remove thousand commas
    normalized = cleaned.replace(/,/g, '');
  }
  if (!/^[+-]?\d+(?:\.\d+)?$/.test(normalized)) return null;
  const val = Number(normalized);
  return Number.isFinite(val) ? val : null;
}

function buildWgsCandidate(
  lat: number,
  lon: number,
  centralMeridian: number,
  zone: ProjectionZone,
  kind: DetectedCoordinateKind,
  kindLabel: string,
  axisHint?: string
): ParsedCoordinateCandidate | null {
  if (!isValidLatLon(lat, lon)) return null;
  const vn = wgs84ToVN2000(lat, lon, centralMeridian, zone);
  if (!Number.isFinite(vn.northing) || !Number.isFinite(vn.easting)) return null;
  return {
    lat,
    lon,
    northing: vn.northing,
    easting: vn.easting,
    kind,
    kindLabel,
    axisHint,
  };
}

function buildVn2000Candidate(
  northing: number,
  easting: number,
  centralMeridian: number,
  zone: ProjectionZone,
  kindLabel: string,
  axisHint?: string
): ParsedCoordinateCandidate | null {
  if (!Number.isFinite(northing) || !Number.isFinite(easting)) return null;
  try {
    const wgs = vn2000ToWGS84(northing, easting, centralMeridian, zone);
    if (!isValidLatLon(wgs.lat, wgs.lon)) return null;
    return {
      lat: wgs.lat,
      lon: wgs.lon,
      northing,
      easting,
      kind: 'vn2000_ne',
      kindLabel,
      axisHint,
    };
  } catch {
    return null;
  }
}

function tryParseGoogleMapsUrl(
  raw: string,
  centralMeridian: number,
  zone: ProjectionZone
): ParsedCoordinateResult | null {
  if (!/(?:google\.[^/\s]+\/maps|maps\.google\.|maps\.app\.goo\.gl|goo\.gl\/maps|@[-+]?\d+\.\d+,[-+]?\d+\.\d+)/i.test(raw)) {
    return null;
  }

  let decoded = raw;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    decoded = raw;
  }

  // 1. Exact place pin !3d<lat>!4d<lon> (more accurate than viewport @lat,lon)
  const bangMatch = decoded.match(/!3d([-+]?\d{1,2}\.\d+)!4d([-+]?\d{1,3}\.\d+)/);
  if (bangMatch) {
    const lat = Number(bangMatch[1]);
    const lon = Number(bangMatch[2]);
    const primary = buildWgsCandidate(
      lat,
      lon,
      centralMeridian,
      zone,
      'google_maps_url',
      'Link Google Maps (WGS-84)'
    );
    if (primary) return { ...primary, rawText: raw, swapped: false };
  }

  // 2. Query params: ?q=lat,lon / ll=lat,lon / query=lat,lon / destination=lat,lon
  const queryMatch = decoded.match(
    /[?&](?:q|query|ll|destination|daddr|saddr|center)=(?:loc:)?\s*([-+]?\d{1,2}\.\d+)\s*[,+\s]\s*([-+]?\d{1,3}\.\d+)/i
  );
  if (queryMatch) {
    const lat = Number(queryMatch[1]);
    const lon = Number(queryMatch[2]);
    const primary = buildWgsCandidate(
      lat,
      lon,
      centralMeridian,
      zone,
      'google_maps_url',
      'Link Google Maps (WGS-84)'
    );
    if (primary) return { ...primary, rawText: raw, swapped: false };
  }

  // 3. Viewport center @lat,lon
  const atMatch = decoded.match(/@([-+]?\d{1,2}\.\d+)\s*,\s*([-+]?\d{1,3}\.\d+)/);
  if (atMatch) {
    const lat = Number(atMatch[1]);
    const lon = Number(atMatch[2]);
    const primary = buildWgsCandidate(
      lat,
      lon,
      centralMeridian,
      zone,
      'google_maps_url',
      'Link Google Maps (WGS-84)'
    );
    if (primary) return { ...primary, rawText: raw, swapped: false };
  }

  return null;
}

interface ParsedDmsPart {
  value: number;
  hemi: 'N' | 'S' | 'E' | 'W' | null;
}

function tryParseDms(
  raw: string,
  centralMeridian: number,
  zone: ProjectionZone
): ParsedCoordinateResult | null {
  // Must contain a degree symbol or explicit d/° marker
  if (!/[°º]|\d\s*d\s*\d/i.test(raw)) return null;

  // Normalize Vietnamese Đ (Đông) -> E, B (Bắc) -> N, T (Tây) -> W
  const normalized = raw
    .replace(/Đ/g, 'E')
    .replace(/đ/g, 'E')
    .replace(/[′’‘`]/g, "'")
    .replace(/[″”“]/g, '"')
    .replace(/º/g, '°');

  // Match DMS or DDM tokens with optional leading or trailing hemisphere
  const dmsRegex =
    /([NSEWB])?\s*([+-]?\d{1,3})\s*(?:°|d)\s*(\d{1,2}(?:[.,]\d+)?)\s*(?:'|m)?\s*(?:(\d{1,2}(?:[.,]\d+)?)\s*(?:"|s)?)?\s*([NSEWB])?/gi;

  const parts: ParsedDmsPart[] = [];
  let match: RegExpExecArray | null;
  while ((match = dmsRegex.exec(normalized)) !== null) {
    const leadH = match[1]?.toUpperCase() || null;
    const deg = Number(match[2]);
    const min = Number((match[3] || '0').replace(',', '.'));
    const sec = Number((match[4] || '0').replace(',', '.'));
    const trailH = match[5]?.toUpperCase() || null;
    const rawH = trailH || leadH;
    let hemi: ParsedDmsPart['hemi'] = null;
    if (rawH === 'N' || rawH === 'B') hemi = 'N';
    else if (rawH === 'S') hemi = 'S';
    else if (rawH === 'E') hemi = 'E';
    else if (rawH === 'W') hemi = 'W';

    if (!Number.isFinite(deg) || !Number.isFinite(min) || !Number.isFinite(sec)) continue;
    if (min >= 60 || sec >= 60) continue;

    const sign = deg < 0 || hemi === 'S' || hemi === 'W' ? -1 : 1;
    const dd = sign * (Math.abs(deg) + min / 60 + sec / 3600);
    parts.push({ value: dd, hemi });
  }

  if (parts.length !== 2) return null;

  const [p1, p2] = parts;
  let lat = p1.value;
  let lon = p2.value;
  let swapped = false;

  if ((p1.hemi === 'E' || p1.hemi === 'W') && (p2.hemi === 'N' || p2.hemi === 'S')) {
    lat = p2.value;
    lon = p1.value;
    swapped = true;
  } else if (!p1.hemi && !p2.hemi && Math.abs(p1.value) > 90 && Math.abs(p2.value) <= 90) {
    lat = p2.value;
    lon = p1.value;
    swapped = true;
  } else if (!p1.hemi && !p2.hemi && isNearVietnamLatLon(p2.value, p1.value) && !isNearVietnamLatLon(p1.value, p2.value)) {
    lat = p2.value;
    lon = p1.value;
    swapped = true;
  }

  const primary = buildWgsCandidate(
    lat,
    lon,
    centralMeridian,
    zone,
    'wgs84_dms',
    'WGS-84 (Độ – Phút – Giây)'
  );
  if (!primary) return null;

  const alternate =
    Math.abs(lon) <= 90 && Math.abs(lat) <= 180
      ? buildWgsCandidate(
          lon,
          lat,
          centralMeridian,
          zone,
          'wgs84_dms',
          'WGS-84 (Đảo Vĩ độ / Kinh độ)'
        ) || undefined
      : undefined;

  return {
    ...primary,
    rawText: raw,
    swapped,
    alternate,
  };
}

function classifyPair(
  a: number,
  b: number,
  explicitMode: 'auto' | 'ne_order' | 'en_order' | 'latlon_order' | 'lonlat_order',
  hasDecimal: boolean,
  hasExplicitLabel: boolean,
  raw: string,
  centralMeridian: number,
  zone: ProjectionZone
): ParsedCoordinateResult | null {
  const absA = Math.abs(a);
  const absB = Math.abs(b);

  // Case 1: Projected VN-2000 coordinates (meters, clearly outside degree range)
  const looksProjected = absA >= 100_000 && absB >= 100_000 && absA <= 10_000_000 && absB <= 10_000_000;
  if (looksProjected) {
    const asAB = buildVn2000Candidate(
      a,
      b,
      centralMeridian,
      zone,
      'VN-2000 (X/N, Y/E)',
      'X (Bắc) trước · Y (Đông) sau'
    );
    const asBA = buildVn2000Candidate(
      b,
      a,
      centralMeridian,
      zone,
      'VN-2000 (Đảo Y/E, X/N)',
      'Tự đổi từ định dạng AutoCAD (E, N)'
    );

    if (!asAB && !asBA) return null;

    if (explicitMode === 'en_order') {
      const primary = asBA || asAB!;
      const alternate = primary === asBA ? asAB || undefined : asBA || undefined;
      return {
        ...primary,
        kindLabel: 'VN-2000 (N/E)',
        rawText: raw,
        swapped: primary === asBA,
        alternate,
      };
    }

    if (explicitMode === 'ne_order') {
      // Check if user accidentally pasted AutoCAD X=Easting, Y=Northing (e.g. X=450678 Y=1209345)
      if (asAB && asBA && !isNearVietnamLatLon(asAB.lat, asAB.lon) && isNearVietnamLatLon(asBA.lat, asBA.lon)) {
        return {
          ...asBA,
          kindLabel: 'VN-2000 (Tự nhận trục AutoCAD E/N)',
          rawText: raw,
          swapped: true,
          alternate: asAB,
        };
      }
      const primary = asAB || asBA!;
      const alternate = primary === asAB ? asBA || undefined : asAB || undefined;
      return {
        ...primary,
        kindLabel: 'VN-2000 (N/E)',
        rawText: raw,
        swapped: primary === asBA,
        alternate,
      };
    }

    // Auto-detect VN-2000 axis order: in Vietnam Northing (~900k–2.6M) > Easting (~300k–850k)
    const abInVN = Boolean(asAB && isNearVietnamLatLon(asAB.lat, asAB.lon));
    const baInVN = Boolean(asBA && isNearVietnamLatLon(asBA.lat, asBA.lon));

    if (baInVN && !abInVN && asBA) {
      return {
        ...asBA,
        kindLabel: 'VN-2000 (Tự nhận E, N)',
        rawText: raw,
        swapped: true,
        alternate: asAB || undefined,
      };
    }

    if (asAB) {
      return {
        ...asAB,
        kindLabel: 'VN-2000 (X/N, Y/E)',
        rawText: raw,
        swapped: false,
        alternate: asBA || undefined,
      };
    }

    if (asBA) {
      return {
        ...asBA,
        kindLabel: 'VN-2000 (E, N)',
        rawText: raw,
        swapped: true,
      };
    }
  }

  // Case 2: WGS-84 decimal degrees
  if (absA <= 180 && absB <= 180) {
    // Avoid false positives on plain short integers like "10 20" when searching node numbers
    if (!hasDecimal && !hasExplicitLabel) {
      return null;
    }

    const asLatLon = buildWgsCandidate(
      a,
      b,
      centralMeridian,
      zone,
      'wgs84_dd',
      'WGS-84 (Vĩ độ, Kinh độ)',
      'Lat (Bắc) trước · Lon (Đông) sau'
    );
    const asLonLat = buildWgsCandidate(
      b,
      a,
      centralMeridian,
      zone,
      'wgs84_dd',
      'WGS-84 (Kinh độ, Vĩ độ)',
      'Tự đổi từ Lon, Lat'
    );

    if (!asLatLon && !asLonLat) return null;

    if (explicitMode === 'lonlat_order' || explicitMode === 'en_order') {
      const primary = asLonLat || asLatLon!;
      const alternate = primary === asLonLat ? asLatLon || undefined : asLonLat || undefined;
      return {
        ...primary,
        rawText: raw,
        swapped: primary === asLonLat,
        alternate,
      };
    }

    if (explicitMode === 'latlon_order' || explicitMode === 'ne_order') {
      const primary = asLatLon || asLonLat!;
      const alternate = primary === asLatLon ? asLonLat || undefined : asLatLon || undefined;
      return {
        ...primary,
        rawText: raw,
        swapped: primary === asLonLat,
        alternate,
      };
    }

    const latLonInVN = Boolean(asLatLon && isNearVietnamLatLon(asLatLon.lat, asLatLon.lon));
    const lonLatInVN = Boolean(asLonLat && isNearVietnamLatLon(asLonLat.lat, asLonLat.lon));

    if (lonLatInVN && !latLonInVN && asLonLat) {
      return {
        ...asLonLat,
        rawText: raw,
        swapped: true,
        alternate: asLatLon || undefined,
      };
    }

    if (asLatLon) {
      return {
        ...asLatLon,
        rawText: raw,
        swapped: false,
        alternate: asLonLat || undefined,
      };
    }

    if (asLonLat) {
      return {
        ...asLonLat,
        rawText: raw,
        swapped: true,
      };
    }
  }

  return null;
}

/**
 * Parse arbitrary user coordinate input (VN-2000 X/Y or N/E, WGS-84 decimal,
 * WGS-84 DMS, or Google Maps URL) into both WGS-84 and VN-2000 coordinates.
 * Returns null if the input does not look like a coordinate (so normal node search works unaffected).
 */
export function parseCoordinateInput(
  rawInput: string,
  centralMeridian: number,
  zone: ProjectionZone
): ParsedCoordinateResult | null {
  const raw = rawInput.trim();
  if (raw.length < 5) return null;

  // 1. Google Maps URL
  const fromUrl = tryParseGoogleMapsUrl(raw, centralMeridian, zone);
  if (fromUrl) return fromUrl;

  // 2. Degrees-Minutes-Seconds (DMS / DDM)
  const fromDms = tryParseDms(raw, centralMeridian, zone);
  if (fromDms) return fromDms;

  // 3. Labeled pairs: X=.. Y=.., N=.. E=.., B=.. L=.., Lat=.. Lon=..
  // Strip common prefix words like "VN2000:", "VN-2000", "WGS84:", "WGS-84", "Tọa độ:"
  const stripped = raw
    .replace(/\b(?:vn[\s-]?2000|wgs[\s-]?84|toa\s*do|tọa\s*độ)\b[:\s-]*/gi, ' ')
    .trim();

  const labeledRegex =
    /^(?:(x|n|northing|b|bac|bắc|lat|latitude|vido|vĩ\s*độ|y|e|easting|l|dong|đông|lon|lng|long|longitude|kinhdo|kinh\s*độ)\s*[:=]?\s*)?([+-]?\d+(?:[.,]\d+)?)\s*m?\s*([nsbđew])?\s*(?:[,;\s/|]+)\s*(?:(x|n|northing|b|bac|bắc|lat|latitude|vido|vĩ\s*độ|y|e|easting|l|dong|đông|lon|lng|long|longitude|kinhdo|kinh\s*độ)\s*[:=]?\s*)?([+-]?\d+(?:[.,]\d+)?)\s*m?\s*([nsbđew])?$/i;

  const m = stripped.match(labeledRegex);
  if (!m) return null;

  const rawLabel1 = (m[1] || m[3] || '').toLowerCase().replace(/\s+/g, '');
  const rawNum1 = m[2];
  const rawLabel2 = (m[4] || m[6] || '').toLowerCase().replace(/\s+/g, '');
  const rawNum2 = m[5];

  const num1 = parseLocaleNumber(rawNum1);
  const num2 = parseLocaleNumber(rawNum2);
  if (num1 === null || num2 === null) return null;

  // Apply hemisphere signs if trailing S/W used
  const signed1 = m[3] && /^[sw]$/i.test(m[3]) ? -Math.abs(num1) : num1;
  const signed2 = m[6] && /^[sw]$/i.test(m[6]) ? -Math.abs(num2) : num2;

  const isNorthLabel = (lbl: string) =>
    ['x', 'n', 'northing', 'b', 'bac', 'bắc', 'lat', 'latitude', 'vido', 'vĩđộ', 's'].includes(lbl);
  const isEastLabel = (lbl: string) =>
    ['y', 'e', 'easting', 'l', 'dong', 'đông', 'đ', 'lon', 'lng', 'long', 'longitude', 'kinhdo', 'kinhđộ', 'w'].includes(lbl);

  let explicitMode: 'auto' | 'ne_order' | 'en_order' | 'latlon_order' | 'lonlat_order' = 'auto';
  const hasExplicitLabel = Boolean(rawLabel1 || rawLabel2);

  if (
    (rawLabel1 && isNorthLabel(rawLabel1) && (!rawLabel2 || isEastLabel(rawLabel2))) ||
    (!rawLabel1 && rawLabel2 && isEastLabel(rawLabel2))
  ) {
    explicitMode = ['lat', 'latitude', 'vido', 'vĩđộ', 'b'].includes(rawLabel1) ? 'latlon_order' : 'ne_order';
  } else if (
    (rawLabel1 && isEastLabel(rawLabel1) && (!rawLabel2 || isNorthLabel(rawLabel2))) ||
    (!rawLabel1 && rawLabel2 && isNorthLabel(rawLabel2))
  ) {
    explicitMode = ['lon', 'lng', 'long', 'longitude', 'kinhdo', 'kinhđộ', 'l'].includes(rawLabel1)
      ? 'lonlat_order'
      : 'en_order';
  }

  const hasDecimal = /[.,]/.test(rawNum1) || /[.,]/.test(rawNum2);

  return classifyPair(
    signed1,
    signed2,
    explicitMode,
    hasDecimal,
    hasExplicitLabel,
    raw,
    centralMeridian,
    zone
  );
}

export function loadRecentCoords(): RecentSearchedCoord[] {
  try {
    const raw = localStorage.getItem(RECENT_COORDS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is RecentSearchedCoord =>
          Boolean(item) &&
          typeof item.lat === 'number' &&
          typeof item.lon === 'number' &&
          Number.isFinite(item.lat) &&
          Number.isFinite(item.lon)
      )
      .slice(0, MAX_RECENT_COORDS);
  } catch {
    return [];
  }
}

export function saveRecentCoord(pin: TempCoordinatePin): RecentSearchedCoord[] {
  const existing = loadRecentCoords();
  // Deduplicate if within ~0.5m
  const deduped = existing.filter(
    (item) => Math.abs(item.lat - pin.lat) > 0.000005 || Math.abs(item.lon - pin.lon) > 0.000005
  );
  const entry: RecentSearchedCoord = {
    id: `rc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    lat: pin.lat,
    lon: pin.lon,
    northing: pin.northing,
    easting: pin.easting,
    kindLabel: pin.kindLabel,
    displayText:
      pin.inputText.trim().length <= 42
        ? pin.inputText.trim()
        : `${formatCoordVN(pin.northing, 2)}, ${formatCoordVN(pin.easting, 2)}`,
    timestamp: Date.now(),
  };
  const next = [entry, ...deduped].slice(0, MAX_RECENT_COORDS);
  try {
    localStorage.setItem(RECENT_COORDS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

export function clearRecentCoords(): void {
  try {
    localStorage.removeItem(RECENT_COORDS_KEY);
  } catch {
    // ignore storage errors
  }
}

export function formatTempPinSummary(pin: Pick<TempCoordinatePin, 'lat' | 'lon' | 'northing' | 'easting'>): {
  vn2000: string;
  wgs84: string;
} {
  return {
    vn2000: `X/N ${formatCoordVN(pin.northing, 2)} · Y/E ${formatCoordVN(pin.easting, 2)}`,
    wgs84: `${formatLatLon(pin.lat, 6)}, ${formatLatLon(pin.lon, 6)}`,
  };
}

/** Shared Google-Maps-style pulsing red temporary pin (36x40px, tip anchored at bottom center x=18, y=40) */
export const TEMP_PIN_MARKER_HTML = `
  <div style="position:relative;width:36px;height:40px;cursor:pointer;overflow:visible;">
    <span class="animate-ping" style="position:absolute;left:10px;bottom:-8px;width:16px;height:16px;border-radius:9999px;background:rgba(234,67,53,0.45);pointer-events:none;"></span>
    <span style="position:absolute;left:14px;bottom:-4px;width:8px;height:8px;border-radius:9999px;background:#B91C1C;border:1.5px solid #FFFFFF;box-shadow:0 1px 3px rgba(0,0,0,0.45);pointer-events:none;"></span>
    <svg width="36" height="40" viewBox="0 0 36 40" fill="none" xmlns="http://www.w3.org/2000/svg" style="display:block;filter:drop-shadow(0 3px 4px rgba(15,23,42,0.45));">
      <path d="M18 2C10.268 2 4 8.268 4 16C4 25.5 15.5 36.2 17.35 38.05C17.71 38.41 18.29 38.41 18.65 38.05C20.5 36.2 32 25.5 32 16C32 8.268 25.732 2 18 2Z" fill="#EA4335" stroke="#FFFFFF" stroke-width="2.2"/>
      <circle cx="18" cy="15.5" r="5.2" fill="#991B1B" stroke="#FFFFFF" stroke-width="1.6"/>
    </svg>
  </div>
`;
