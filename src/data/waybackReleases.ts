export interface WaybackRelease {
  id: string;
  date: string; // YYYY-MM-DD
  label: string;
}

// Danh sách dự phòng khi ngoại tuyến (đã xác minh từ config.maptiles.arcgis.com)
export const FALLBACK_WAYBACK_RELEASES: WaybackRelease[] = [
  { id: '12718', date: '2026-12-17', label: '17/12/2026 (Mới nhất)' },
  { id: '3692', date: '2026-11-18', label: '18/11/2026' },
  { id: '43291', date: '2026-10-29', label: '29/10/2026' },
  { id: '32246', date: '2026-06-30', label: '30/06/2026' },
  { id: '49059', date: '2026-04-30', label: '30/04/2026' },
  { id: '64776', date: '2023-08-31', label: '31/08/2023' },
];

export const DEFAULT_WAYBACK_RELEASE_ID = FALLBACK_WAYBACK_RELEASES[0].id;

function formatDateVi(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export async function fetchLatestWaybackReleases(): Promise<WaybackRelease[]> {
  try {
    const res = await fetch(
      'https://s3-us-west-2.amazonaws.com/config.maptiles.arcgis.com/waybackconfig.json'
    );
    if (!res.ok) return FALLBACK_WAYBACK_RELEASES;
    const data = (await res.json()) as Record<string, { itemTitle?: string }>;
    const parsed = Object.entries(data)
      .map(([id, meta]) => {
        const title = meta?.itemTitle || '';
        const match = title.match(/\d{4}-\d{2}-\d{2}/);
        const date = match ? match[0] : '';
        return { id, date, label: date ? formatDateVi(date) : id };
      })
      .filter((item) => Boolean(item.date))
      .sort((a, b) => b.date.localeCompare(a.date));

    if (parsed.length === 0) return FALLBACK_WAYBACK_RELEASES;

    // Lấy 8 mốc gần nhất + thêm vài mốc năm trước để dễ so sánh thay đổi địa hình
    const recent = parsed.slice(0, 6).map((item, idx) =>
      idx === 0 ? { ...item, label: `${item.label} (Mới nhất)` } : item
    );
    const seenYears = new Set(recent.map((r) => r.date.slice(0, 4)));
    const older: WaybackRelease[] = [];
    for (const item of parsed.slice(6)) {
      const year = item.date.slice(0, 4);
      if (!seenYears.has(year)) {
        seenYears.add(year);
        older.push(item);
      }
      if (older.length >= 4) break;
    }
    return [...recent, ...older];
  } catch {
    return FALLBACK_WAYBACK_RELEASES;
  }
}

export function getWaybackTileUrl(releaseId: string): string {
  const safeId = releaseId || DEFAULT_WAYBACK_RELEASE_ID;
  return `https://wayback.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/WMTS/1.0.0/default028mm/MapServer/tile/${safeId}/{z}/{y}/{x}`;
}
