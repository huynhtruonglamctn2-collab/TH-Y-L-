export interface LatLonCoord {
  lat: number;
  lon: number;
}

const OPEN_METEO_BATCH = 80;

async function fetchOpenMeteoBatch(coords: LatLonCoord[]): Promise<(number | null)[]> {
  const lats = coords.map((c) => c.lat.toFixed(6)).join(',');
  const lons = coords.map((c) => c.lon.toFixed(6)).join(',');
  const url = `https://api.open-meteo.com/v1/elevation?latitude=${lats}&longitude=${lons}`;
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error(`Open-Meteo HTTP ${res.status}`);
  const data = (await res.json()) as { elevation?: unknown };
  if (!Array.isArray(data.elevation) || data.elevation.length !== coords.length) {
    throw new Error('Dữ liệu cao độ không hợp lệ');
  }
  return data.elevation.map((v) =>
    typeof v === 'number' && Number.isFinite(v) ? Number(v.toFixed(1)) : null
  );
}

async function fetchOpenElevationBatch(coords: LatLonCoord[]): Promise<(number | null)[]> {
  const res = await fetch('https://api.open-elevation.com/api/v1/lookup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      locations: coords.map((c) => ({ latitude: c.lat, longitude: c.lon })),
    }),
  });
  if (!res.ok) throw new Error(`Open-Elevation HTTP ${res.status}`);
  const data = (await res.json()) as { results?: Array<{ elevation?: unknown }> };
  if (!Array.isArray(data.results) || data.results.length !== coords.length) {
    throw new Error('Dữ liệu cao độ dự phòng không hợp lệ');
  }
  return data.results.map((item) =>
    typeof item?.elevation === 'number' && Number.isFinite(item.elevation)
      ? Number(item.elevation.toFixed(1))
      : null
  );
}

/**
 * Lấy cao độ địa hình DEM vệ tinh miễn phí (ưu tiên Open-Elevation SRTM mượt hơn vùng ven sông/đô thị, dự phòng Open-Meteo).
 * Lưu ý: sai số tham khảo khoảng ±2–5m ở khu đô thị, dùng cho lập trắc dọc sơ bộ.
 */
export async function fetchElevations(coords: LatLonCoord[]): Promise<(number | null)[]> {
  if (coords.length === 0) return [];
  const results: (number | null)[] = [];

  for (let i = 0; i < coords.length; i += OPEN_METEO_BATCH) {
    const chunk = coords.slice(i, i + OPEN_METEO_BATCH);
    try {
      const vals = await fetchOpenElevationBatch(chunk);
      results.push(...vals);
    } catch {
      try {
        const fallbackVals = await fetchOpenMeteoBatch(chunk);
        results.push(...fallbackVals);
      } catch {
        throw new Error('Không lấy được cao độ DEM. Hãy kiểm tra kết nối mạng.');
      }
    }
  }

  return results;
}
