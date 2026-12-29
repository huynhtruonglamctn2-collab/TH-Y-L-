import proj4 from 'proj4';
import { ProjectionZone } from '../types/survey';

/**
 * Tham số chuyển đổi WGS-84 ↔ VN-2000 chuẩn (QĐ 05/2007/QĐ-BTNMT).
 * Quy ước Việt Nam:
 *   - X (Northing / Bắc): ~1.000.000 – 2.600.000 m
 *   - Y (Easting / Đông): ~400.000 – 700.000 m
 * Trong proj4: output [easting, northing] -> ta ánh xạ rõ ràng northing = X, easting = Y.
 */
const WGS84_DEF = '+proj=longlat +datum=WGS84 +no_defs';

const projCache = new Map<string, string>();

export function getEffectiveCentralMeridian(provinceMeridian: number, zone: ProjectionZone): number {
  if (zone === 3) return provinceMeridian;
  // Múi 6° toàn quốc: Việt Nam chủ yếu thuộc múi 48 (105°) và múi 49 (111°)
  return provinceMeridian < 108 ? 105.0 : 111.0;
}

export function getVN2000Proj4String(centralMeridian: number, zone: ProjectionZone): string {
  const effectiveMeridian = getEffectiveCentralMeridian(centralMeridian, zone);
  const scaleFactor = zone === 3 ? 0.9999 : 0.9996;
  const key = `${effectiveMeridian}_${zone}`;
  const cached = projCache.get(key);
  if (cached) return cached;

  const def =
    `+proj=tmerc +lat_0=0 +lon_0=${effectiveMeridian} +k=${scaleFactor} ` +
    `+x_0=500000 +y_0=0 +ellps=WGS84 ` +
    `+towgs84=-191.90441429,-39.30318279,-111.45032835,0.00928836,-0.01975479,0.00427372,0.252906278 ` +
    `+units=m +no_defs`;
  projCache.set(key, def);
  return def;
}

export interface VN2000Coord {
  northing: number; // X (Bắc)
  easting: number; // Y (Đông)
  effectiveMeridian: number;
  zone: ProjectionZone;
}

export function wgs84ToVN2000(
  lat: number,
  lon: number,
  provinceMeridian: number,
  zone: ProjectionZone
): VN2000Coord {
  const effectiveMeridian = getEffectiveCentralMeridian(provinceMeridian, zone);
  const vn2000Def = getVN2000Proj4String(provinceMeridian, zone);
  const [easting, northing] = proj4(WGS84_DEF, vn2000Def, [lon, lat]);
  return {
    northing,
    easting,
    effectiveMeridian,
    zone,
  };
}

export function vn2000ToWGS84(
  northing: number,
  easting: number,
  provinceMeridian: number,
  zone: ProjectionZone
): { lat: number; lon: number } {
  const vn2000Def = getVN2000Proj4String(provinceMeridian, zone);
  const [lon, lat] = proj4(vn2000Def, WGS84_DEF, [easting, northing]);
  return { lat, lon };
}

export function formatCoordVN(value: number, decimals = 2): string {
  return value.toFixed(decimals);
}

export function formatLatLon(value: number, decimals = 6): string {
  return value.toFixed(decimals);
}

export function formatMeridianLabel(meridian: number): string {
  const deg = Math.floor(meridian);
  const min = Math.round((meridian - deg) * 60);
  return min === 0 ? `${deg}°00'` : `${deg}°${String(min).padStart(2, '0')}'`;
}
