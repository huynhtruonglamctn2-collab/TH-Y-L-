import JSZip from 'jszip';
import {
  MapBounds,
  ReferenceFeature,
  ReferenceLayer,
  ReferenceSubLayerMeta,
} from '../types/survey';

export const REFERENCE_LAYER_COLORS = [
  '#EC4899', // pink
  '#A855F7', // purple
  '#14B8A6', // teal
  '#EAB308', // yellow
  '#F97316', // orange
  '#22C55E', // green
];

const MAX_REFERENCE_FEATURES = 5000;

function computeBounds(features: ReferenceFeature[]): MapBounds | null {
  let north = -90;
  let south = 90;
  let east = -180;
  let west = 180;
  let count = 0;

  for (const f of features) {
    for (const [lat, lon] of f.coordinates) {
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
      if (lat > north) north = lat;
      if (lat < south) south = lat;
      if (lon > east) east = lon;
      if (lon < west) west = lon;
      count += 1;
    }
  }
  if (count === 0) return null;
  return { north, south, east, west };
}

export function getReferenceLayersBounds(layers: ReferenceLayer[]): MapBounds | null {
  const allFeatures: ReferenceFeature[] = [];
  for (const layer of layers) {
    if (layer.visible) allFeatures.push(...layer.features);
  }
  return computeBounds(allFeatures);
}

function toLatLon(coord: unknown): [number, number] | null {
  if (!Array.isArray(coord) || coord.length < 2) return null;
  const lon = Number(coord[0]);
  const lat = Number(coord[1]);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
  return [lat, lon];
}

function pushGeometryFeatures(
  geom: Record<string, unknown> | null | undefined,
  name: string | undefined,
  out: ReferenceFeature[]
): void {
  if (!geom || typeof geom.type !== 'string') return;
  const type = geom.type;
  const coords = geom.coordinates;

  if (type === 'Point') {
    const pt = toLatLon(coords);
    if (pt) out.push({ name, geometryType: 'Point', coordinates: [pt] });
  } else if (type === 'MultiPoint' && Array.isArray(coords)) {
    for (const c of coords) {
      const pt = toLatLon(c);
      if (pt) out.push({ name, geometryType: 'Point', coordinates: [pt] });
    }
  } else if (type === 'LineString' && Array.isArray(coords)) {
    const pts = coords.map(toLatLon).filter((p): p is [number, number] => Boolean(p));
    if (pts.length >= 2) out.push({ name, geometryType: 'LineString', coordinates: pts });
  } else if (type === 'MultiLineString' && Array.isArray(coords)) {
    for (const line of coords) {
      if (!Array.isArray(line)) continue;
      const pts = line.map(toLatLon).filter((p): p is [number, number] => Boolean(p));
      if (pts.length >= 2) out.push({ name, geometryType: 'LineString', coordinates: pts });
    }
  } else if (type === 'Polygon' && Array.isArray(coords)) {
    const outer = coords[0];
    if (Array.isArray(outer)) {
      const pts = outer.map(toLatLon).filter((p): p is [number, number] => Boolean(p));
      if (pts.length >= 3) out.push({ name, geometryType: 'Polygon', coordinates: pts });
    }
  } else if (type === 'MultiPolygon' && Array.isArray(coords)) {
    for (const poly of coords) {
      if (!Array.isArray(poly) || !Array.isArray(poly[0])) continue;
      const pts = poly[0].map(toLatLon).filter((p): p is [number, number] => Boolean(p));
      if (pts.length >= 3) out.push({ name, geometryType: 'Polygon', coordinates: pts });
    }
  } else if (type === 'GeometryCollection' && Array.isArray(geom.geometries)) {
    for (const g of geom.geometries) {
      pushGeometryFeatures(g as Record<string, unknown>, name, out);
    }
  }
}

function parseGeoJsonText(text: string): ReferenceFeature[] {
  const data = JSON.parse(text) as Record<string, unknown>;
  const features: ReferenceFeature[] = [];

  if (data.type === 'FeatureCollection' && Array.isArray(data.features)) {
    for (const f of data.features) {
      const feat = f as { geometry?: Record<string, unknown>; properties?: Record<string, unknown> };
      const name =
        typeof feat.properties?.name === 'string'
          ? feat.properties.name
          : typeof feat.properties?.Name === 'string'
            ? feat.properties.Name
            : typeof feat.properties?.title === 'string'
              ? feat.properties.title
              : undefined;
      pushGeometryFeatures(feat.geometry, name, features);
    }
  } else if (data.type === 'Feature') {
    const feat = data as { geometry?: Record<string, unknown>; properties?: Record<string, unknown> };
    const name = typeof feat.properties?.name === 'string' ? feat.properties.name : undefined;
    pushGeometryFeatures(feat.geometry, name, features);
  } else {
    pushGeometryFeatures(data, undefined, features);
  }

  return features;
}

/** Convert KML aabbggrr color string to CSS #rrggbb */
function kmlColorToHex(raw: string | null | undefined): string | undefined {
  if (!raw) return undefined;
  const cleaned = raw.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6,8}$/.test(cleaned)) return undefined;
  if (cleaned.length === 8) {
    const bb = cleaned.slice(2, 4);
    const gg = cleaned.slice(4, 6);
    const rr = cleaned.slice(6, 8);
    return `#${rr}${gg}${bb}`.toUpperCase();
  }
  return `#${cleaned}`.toUpperCase();
}

function getDirectChildText(el: Element, localName: string): string | undefined {
  for (let i = 0; i < el.children.length; i++) {
    const child = el.children[i];
    if (child.localName === localName || child.tagName === localName) {
      const txt = child.textContent?.trim();
      if (txt) return txt;
    }
  }
  return undefined;
}

function extractColorFromStyleEl(styleEl: Element): string | undefined {
  const lineStyle = styleEl.getElementsByTagName('LineStyle')[0];
  const lineColor = lineStyle ? kmlColorToHex(lineStyle.getElementsByTagName('color')[0]?.textContent) : undefined;
  if (lineColor) return lineColor;

  const polyStyle = styleEl.getElementsByTagName('PolyStyle')[0];
  const polyColor = polyStyle ? kmlColorToHex(polyStyle.getElementsByTagName('color')[0]?.textContent) : undefined;
  if (polyColor) return polyColor;

  const iconStyle = styleEl.getElementsByTagName('IconStyle')[0];
  const iconColor = iconStyle ? kmlColorToHex(iconStyle.getElementsByTagName('color')[0]?.textContent) : undefined;
  if (iconColor) return iconColor;

  return undefined;
}

function buildKmlStyleColorMap(doc: Document): Map<string, string> {
  const styleColors = new Map<string, string>();
  const styleEls = Array.from(doc.getElementsByTagName('Style'));
  for (const st of styleEls) {
    const id = st.getAttribute('id')?.trim();
    if (!id) continue;
    const hex = extractColorFromStyleEl(st);
    if (hex) styleColors.set(id, hex);
  }

  // Resolve StyleMap -> normal Style reference
  const styleMaps = Array.from(doc.getElementsByTagName('StyleMap'));
  for (const sm of styleMaps) {
    const id = sm.getAttribute('id')?.trim();
    if (!id) continue;
    const pairs = Array.from(sm.getElementsByTagName('Pair'));
    let normalUrl = '';
    for (const pair of pairs) {
      const key = pair.getElementsByTagName('key')[0]?.textContent?.trim();
      const url = pair.getElementsByTagName('styleUrl')[0]?.textContent?.trim();
      if (key === 'normal' && url) {
        normalUrl = url;
        break;
      }
      if (!normalUrl && url) normalUrl = url;
    }
    const refId = normalUrl.replace(/^#/, '');
    const resolved = styleColors.get(refId);
    if (resolved) styleColors.set(id, resolved);
  }

  return styleColors;
}

function resolvePlacemarkFolderName(pm: Element): string | undefined {
  let cur: Element | null = pm.parentElement;
  while (cur) {
    const tag = cur.localName || cur.tagName;
    if (tag === 'Folder') {
      const folderName = getDirectChildText(cur, 'name');
      if (folderName) return folderName.slice(0, 48);
    }
    cur = cur.parentElement;
  }
  return undefined;
}

function parseKmlCoordString(raw: string): [number, number][] {
  const tokens = raw.trim().split(/\s+/).filter(Boolean);
  const pts: [number, number][] = [];
  for (const tok of tokens) {
    const parts = tok.split(',');
    if (parts.length < 2) continue;
    const lon = Number(parts[0]);
    const lat = Number(parts[1]);
    if (Number.isFinite(lat) && Number.isFinite(lon) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180) {
      pts.push([lat, lon]);
    }
  }
  return pts;
}

function parseGxTrackCoords(trackEl: Element): [number, number][] {
  const pts: [number, number][] = [];
  const children = Array.from(trackEl.getElementsByTagName('*'));
  for (const el of children) {
    if (el.localName !== 'coord' && el.tagName !== 'gx:coord') continue;
    const raw = el.textContent?.trim();
    if (!raw) continue;
    const parts = raw.split(/\s+/);
    if (parts.length < 2) continue;
    const lon = Number(parts[0]);
    const lat = Number(parts[1]);
    if (Number.isFinite(lat) && Number.isFinite(lon) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180) {
      pts.push([lat, lon]);
    }
  }
  return pts;
}

export function parseKmlText(text: string): ReferenceFeature[] {
  const parser = new DOMParser();
  const doc = parser.parseFromString(text, 'application/xml');
  const parseErr = doc.querySelector('parsererror');
  if (parseErr) {
    throw new Error('Tệp KML không đúng cú pháp XML.');
  }

  const styleColors = buildKmlStyleColorMap(doc);
  const features: ReferenceFeature[] = [];
  const placemarks = Array.from(doc.getElementsByTagName('Placemark'));

  for (const pm of placemarks) {
    const name = getDirectChildText(pm, 'name');
    const layerName = resolvePlacemarkFolderName(pm);

    // Resolve color: inline <Style> first, then <styleUrl>
    const inlineStyle = Array.from(pm.children).find(
      (c) => c.localName === 'Style' || c.tagName === 'Style'
    );
    let color = inlineStyle ? extractColorFromStyleEl(inlineStyle) : undefined;
    if (!color) {
      const styleUrl = getDirectChildText(pm, 'styleUrl');
      if (styleUrl) {
        const refId = styleUrl.split('#').pop()?.trim() || '';
        color = styleColors.get(refId);
      }
    }

    const lineStrings = Array.from(pm.getElementsByTagName('LineString'));
    for (const ls of lineStrings) {
      const coordEl = ls.getElementsByTagName('coordinates')[0];
      if (!coordEl?.textContent) continue;
      const pts = parseKmlCoordString(coordEl.textContent);
      if (pts.length >= 2) {
        features.push({ name, layerName, color, geometryType: 'LineString', coordinates: pts });
      }
    }

    // Google Earth GPS tracks (<gx:Track>)
    const allDescendants = Array.from(pm.getElementsByTagName('*'));
    for (const el of allDescendants) {
      if (el.localName === 'Track' || el.tagName === 'gx:Track') {
        const pts = parseGxTrackCoords(el);
        if (pts.length >= 2) {
          features.push({ name, layerName, color, geometryType: 'LineString', coordinates: pts });
        }
      }
    }

    const polygons = Array.from(pm.getElementsByTagName('Polygon'));
    for (const poly of polygons) {
      const outer = poly.getElementsByTagName('outerBoundaryIs')[0] || poly;
      const coordEl = outer.getElementsByTagName('coordinates')[0];
      if (!coordEl?.textContent) continue;
      const pts = parseKmlCoordString(coordEl.textContent);
      if (pts.length >= 3) {
        features.push({ name, layerName, color, geometryType: 'Polygon', coordinates: pts });
      }
    }

    const points = Array.from(pm.getElementsByTagName('Point'));
    for (const p of points) {
      const coordEl = p.getElementsByTagName('coordinates')[0];
      if (!coordEl?.textContent) continue;
      const pts = parseKmlCoordString(coordEl.textContent);
      if (pts.length >= 1) {
        features.push({ name, layerName, color, geometryType: 'Point', coordinates: [pts[0]] });
      }
    }
  }

  return features;
}

async function extractKmlTextsFromKmz(buffer: ArrayBuffer): Promise<string[]> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    throw new Error('Không giải nén được tệp KMZ (tệp bị lỗi hoặc không đúng định dạng KMZ).');
  }

  const kmlEntries = Object.values(zip.files).filter(
    (entry) => !entry.dir && entry.name.toLowerCase().endsWith('.kml')
  );
  if (kmlEntries.length === 0) {
    throw new Error('Không tìm thấy tệp .kml bên trong gói KMZ.');
  }

  // Prefer root doc.kml first, then other .kml entries
  kmlEntries.sort((a, b) => {
    const aIsDoc = a.name.toLowerCase() === 'doc.kml' ? 0 : a.name.toLowerCase().endsWith('/doc.kml') ? 1 : 2;
    const bIsDoc = b.name.toLowerCase() === 'doc.kml' ? 0 : b.name.toLowerCase().endsWith('/doc.kml') ? 1 : 2;
    if (aIsDoc !== bIsDoc) return aIsDoc - bIsDoc;
    return a.name.localeCompare(b.name);
  });

  const texts: string[] = [];
  for (const entry of kmlEntries) {
    const text = await entry.async('string');
    if (text.trim()) texts.push(text);
  }
  return texts;
}

function isZipMagicBytes(buffer: ArrayBuffer): boolean {
  if (buffer.byteLength < 4) return false;
  const view = new Uint8Array(buffer, 0, 4);
  return view[0] === 0x50 && view[1] === 0x4b && (view[2] === 0x03 || view[2] === 0x05);
}

function buildSubLayersFromFeatures(
  features: ReferenceFeature[],
  fallbackColor: string
): ReferenceSubLayerMeta[] | undefined {
  const counts = new Map<string, { count: number; color: string }>();
  for (const f of features) {
    if (!f.layerName) continue;
    const prev = counts.get(f.layerName);
    if (prev) {
      prev.count += 1;
    } else {
      counts.set(f.layerName, { count: 1, color: f.color || fallbackColor });
    }
  }
  if (counts.size < 2) return undefined;
  return Array.from(counts.entries())
    .map(([name, meta]) => ({
      name,
      color: meta.color,
      count: meta.count,
    }))
    .sort((a, b) => b.count - a.count);
}

export async function parseReferenceLayerFile(
  file: File,
  existingCount = 0
): Promise<ReferenceLayer> {
  const lower = file.name.toLowerCase();
  const buffer = await file.arrayBuffer();
  const isKmz = lower.endsWith('.kmz') || isZipMagicBytes(buffer);

  let features: ReferenceFeature[] = [];
  let format: 'kml' | 'kmz' | 'geojson';

  if (isKmz) {
    format = 'kmz';
    const kmlTexts = await extractKmlTextsFromKmz(buffer);
    for (const kmlText of kmlTexts) {
      const parsed = parseKmlText(kmlText);
      features.push(...parsed);
    }
  } else {
    const text = new TextDecoder('utf-8').decode(buffer);
    const isKml = lower.endsWith('.kml') || text.trimStart().startsWith('<?xml') || text.includes('<kml');
    if (isKml) {
      format = 'kml';
      features = parseKmlText(text);
    } else {
      format = 'geojson';
      features = parseGeoJsonText(text);
    }
  }

  if (features.length === 0) {
    throw new Error('Không tìm thấy hình học hợp lệ (Điểm, Tuyến, Vùng) trong tệp.');
  }

  // Cap extreme feature counts so mobile maps stay smooth
  const capped = features.slice(0, MAX_REFERENCE_FEATURES);
  const bounds = computeBounds(capped);
  if (!bounds) {
    throw new Error('Tọa độ trong tệp nằm ngoài phạm vi hợp lệ.');
  }

  const defaultColor = REFERENCE_LAYER_COLORS[existingCount % REFERENCE_LAYER_COLORS.length];
  const hasOriginalColors = capped.some((f) => Boolean(f.color));
  const subLayers = buildSubLayersFromFeatures(capped, defaultColor);

  const baseName =
    file.name.replace(/\.(kmz|kml|geojson|json)$/i, '').slice(0, 48) || 'Lớp tham chiếu';

  return {
    id: `ref_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: baseName,
    format,
    color: defaultColor,
    useOriginalColors: hasOriginalColors ? true : undefined,
    subLayers,
    visible: true,
    features: capped,
    bounds,
    createdAt: Date.now(),
  };
}
