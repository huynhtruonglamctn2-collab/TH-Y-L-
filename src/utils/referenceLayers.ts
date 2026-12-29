import { MapBounds, ReferenceFeature, ReferenceLayer } from '../types/survey';

export const REFERENCE_LAYER_COLORS = [
  '#EC4899', // pink
  '#A855F7', // purple
  '#14B8A6', // teal
  '#EAB308', // yellow
  '#F97316', // orange
  '#22C55E', // green
];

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

function parseKmlText(text: string): ReferenceFeature[] {
  const parser = new DOMParser();
  const doc = parser.parseFromString(text, 'application/xml');
  const parseErr = doc.querySelector('parsererror');
  if (parseErr) {
    throw new Error('Tệp KML không đúng cú pháp XML.');
  }

  const features: ReferenceFeature[] = [];
  const placemarks = Array.from(doc.getElementsByTagName('Placemark'));

  for (const pm of placemarks) {
    const nameEl = pm.getElementsByTagName('name')[0];
    const name = nameEl?.textContent?.trim() || undefined;

    const lineStrings = Array.from(pm.getElementsByTagName('LineString'));
    for (const ls of lineStrings) {
      const coordEl = ls.getElementsByTagName('coordinates')[0];
      if (!coordEl?.textContent) continue;
      const pts = parseKmlCoordString(coordEl.textContent);
      if (pts.length >= 2) {
        features.push({ name, geometryType: 'LineString', coordinates: pts });
      }
    }

    const polygons = Array.from(pm.getElementsByTagName('Polygon'));
    for (const poly of polygons) {
      const outer = poly.getElementsByTagName('outerBoundaryIs')[0] || poly;
      const coordEl = outer.getElementsByTagName('coordinates')[0];
      if (!coordEl?.textContent) continue;
      const pts = parseKmlCoordString(coordEl.textContent);
      if (pts.length >= 3) {
        features.push({ name, geometryType: 'Polygon', coordinates: pts });
      }
    }

    const points = Array.from(pm.getElementsByTagName('Point'));
    for (const p of points) {
      const coordEl = p.getElementsByTagName('coordinates')[0];
      if (!coordEl?.textContent) continue;
      const pts = parseKmlCoordString(coordEl.textContent);
      if (pts.length >= 1) {
        features.push({ name, geometryType: 'Point', coordinates: [pts[0]] });
      }
    }
  }

  return features;
}

export async function parseReferenceLayerFile(
  file: File,
  existingCount = 0
): Promise<ReferenceLayer> {
  const lower = file.name.toLowerCase();
  const text = await file.text();
  const isKml = lower.endsWith('.kml') || text.trimStart().startsWith('<?xml') || text.includes('<kml');

  let features: ReferenceFeature[];
  let format: 'kml' | 'geojson';
  if (isKml) {
    format = 'kml';
    features = parseKmlText(text);
  } else {
    format = 'geojson';
    features = parseGeoJsonText(text);
  }

  if (features.length === 0) {
    throw new Error('Không tìm thấy hình học hợp lệ (LineString, Polygon, Point) trong tệp.');
  }

  // Cap extreme feature counts slightly so mobile maps stay smooth
  const capped = features.slice(0, 1000);
  const bounds = computeBounds(capped);
  if (!bounds) {
    throw new Error('Tọa độ trong tệp nằm ngoài phạm vi hợp lệ.');
  }

  const baseName = file.name.replace(/\.(kml|geojson|json)$/i, '').slice(0, 48) || 'Lớp tham chiếu';
  return {
    id: `ref_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: baseName,
    format,
    color: REFERENCE_LAYER_COLORS[existingCount % REFERENCE_LAYER_COLORS.length],
    visible: true,
    features: capped,
    bounds,
    createdAt: Date.now(),
  };
}
