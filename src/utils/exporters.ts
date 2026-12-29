import JSZip from 'jszip';
import * as XLSX from 'xlsx';
import { getProvinceById } from '../data/vnProvinces';
import {
  GeoPhoto,
  getPipeDiameterAci,
  getPipeDiameterMeta,
  PIPE_DIAMETER_META_LIST,
  SurveyPoint,
  SurveyProject,
} from '../types/survey';
import {
  computeExcavationStats,
  computeNetworkQuantitySummary,
  computePipeLinkLength,
  computeRouteStats,
  DEFAULT_BURIAL_DEPTH_M,
  getPipeLinkMidpoint,
  getPipeLinkVertices,
  planarDistance,
} from './geometry';
import { getNodeMeta, loadNodeTypes } from './nodeTypes';
import { resolveProjectPipeLinks } from './pipeMedia';
import { getAllSurfaces, getSurfaceMeta, resolveSurfaceLabel } from './surfaces';
import { formatCoordVN, formatMeridianLabel, getEffectiveCentralMeridian } from './vn2000';

export interface ExportOptions {
  dxfSwapAxes?: boolean; // true = E->X, N->Y (Chuẩn AutoCAD VN-2000)
  dxfTextHeight?: number;
}

export function sanitizeFileName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^a-zA-Z0-9-_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60) || 'tuyen_cap_nuoc';
}

function isIOSStandalonePWA(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent.toLowerCase();
  const isIOS =
    /iphone|ipad|ipod/.test(ua) ||
    (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1);
  const standalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true;
  return isIOS && standalone;
}

export function triggerDownload(blob: Blob, filename: string): void {
  // In iOS Home Screen PWA standalone mode, <a download> is ignored by Apple WebKit;
  // use native iOS Share Sheet when available so users can Save to Files / AirDrop / Zalo.
  if (isIOSStandalonePWA() && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      const file = new File([blob], filename, { type: blob.type || 'application/octet-stream' });
      const nav = navigator as Navigator & { canShare?: (data: ShareData) => boolean };
      if (!nav.canShare || nav.canShare({ files: [file] })) {
        void navigator.share({ files: [file], title: filename }).catch(() => {
          // User cancelled share or share rejected — do not force-open a blank page
        });
        return;
      }
    } catch {
      // Fall through to standard anchor download
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    if (a.parentNode) a.parentNode.removeChild(a);
  }, 500);
  // Keep Blob URL alive 60s so iOS Safari's "Do you want to download?" sheet completes reliably
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 60_000);
}

/** Tạo tên file ảnh JPG sạch, dễ tra cứu theo STT và mã điểm/nút */
export function buildPhotoFileName(photo: GeoPhoto, pointOrderMap: Map<string, number>, index: number): string {
  const order = pointOrderMap.get(photo.pointId) ?? index + 1;
  const orderStr = String(order).padStart(2, '0');
  const safePt = sanitizeFileName(photo.pointName).slice(0, 20);
  const shortId = photo.id.replace(/[^a-zA-Z0-9]/g, '').slice(-5) || String(index + 1);
  return `${orderStr}_${safePt}_${shortId}.jpg`;
}

export function buildPhotoFileMap(project: SurveyProject, photos: GeoPhoto[]): {
  byPhotoId: Map<string, string>;
  byPointId: Map<string, string[]>;
} {
  const pointOrderMap = new Map<string, number>();
  project.points.forEach((pt, idx) => pointOrderMap.set(pt.id, idx + 1));
  let branchSeq = project.points.length;
  for (const br of project.branches || []) {
    br.points.forEach((pt) => {
      if (!pointOrderMap.has(pt.id)) {
        branchSeq += 1;
        pointOrderMap.set(pt.id, branchSeq);
      }
    });
  }
  for (const pt of project.standalonePoints || []) {
    if (!pointOrderMap.has(pt.id)) {
      branchSeq += 1;
      pointOrderMap.set(pt.id, branchSeq);
    }
  }

  const byPhotoId = new Map<string, string>();
  const byPointId = new Map<string, string[]>();

  photos.forEach((ph, idx) => {
    const fileName = buildPhotoFileName(ph, pointOrderMap, idx);
    byPhotoId.set(ph.id, fileName);
    const list = byPointId.get(ph.pointId) || [];
    list.push(fileName);
    byPointId.set(ph.pointId, list);
  });

  return { byPhotoId, byPointId };
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array | null {
  const parts = dataUrl.split(',');
  if (parts.length < 2) return null;
  try {
    const bin = atob(parts[1]);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

function buildRows(project: SurveyProject, photos: GeoPhoto[] = []) {
  const { perPoint } = computeRouteStats(project.points);
  const { byPointId } = buildPhotoFileMap(project, photos);
  const nodeTypes = loadNodeTypes();
  return project.points.map((pt, i) => {
    const st = perPoint.get(pt.id);
    const ptPhotos = byPointId.get(pt.id) || [];
    const nodeMeta = getNodeMeta(pt.nodeType, nodeTypes);
    return {
      STT: i + 1,
      'Tên điểm': pt.name,
      'Loại nút': nodeMeta.label,
      'Mã nút': nodeMeta.code,
      'Lý trình': st ? st.stationLabel : 'Km0+000.0',
      'X (VN-2000 Bắc)': Number(pt.northing.toFixed(3)),
      'Y (VN-2000 Đông)': Number(pt.easting.toFixed(3)),
      'Lat (WGS-84)': Number(pt.lat.toFixed(7)),
      'Lon (WGS-84)': Number(pt.lon.toFixed(7)),
      'Cao độ (m)': typeof pt.elevation === 'number' && Number.isFinite(pt.elevation) ? Number(pt.elevation.toFixed(2)) : '',
      'Độ sâu chôn (m)': typeof pt.burialDepth === 'number' && Number.isFinite(pt.burialDepth) ? Number(pt.burialDepth.toFixed(2)) : '',
      'Định vị (Offset)': pt.offsetRef || '',
      'Sai số GPS (m)': pt.accuracy ? Number(pt.accuracy.toFixed(1)) : '',
      'Ảnh hiện trường': ptPhotos.join('; '),
      'Ghi chú': pt.note || '',
    };
  });
}

function buildStandaloneRows(project: SurveyProject, photos: GeoPhoto[] = []) {
  const { byPointId } = buildPhotoFileMap(project, photos);
  const nodeTypes = loadNodeTypes();
  return (project.standalonePoints || []).map((pt, i) => {
    const ptPhotos = byPointId.get(pt.id) || [];
    const nodeMeta = getNodeMeta(pt.nodeType, nodeTypes);
    return {
      STT: i + 1,
      'Tên điểm': pt.name,
      'Loại nút': nodeMeta.label,
      'Mã nút': nodeMeta.code,
      'Lý trình': 'Độc lập',
      'X (VN-2000 Bắc)': Number(pt.northing.toFixed(3)),
      'Y (VN-2000 Đông)': Number(pt.easting.toFixed(3)),
      'Lat (WGS-84)': Number(pt.lat.toFixed(7)),
      'Lon (WGS-84)': Number(pt.lon.toFixed(7)),
      'Cao độ (m)': typeof pt.elevation === 'number' && Number.isFinite(pt.elevation) ? Number(pt.elevation.toFixed(2)) : '',
      'Độ sâu chôn (m)': typeof pt.burialDepth === 'number' && Number.isFinite(pt.burialDepth) ? Number(pt.burialDepth.toFixed(2)) : '',
      'Định vị (Offset)': pt.offsetRef || '',
      'Sai số GPS (m)': pt.accuracy ? Number(pt.accuracy.toFixed(1)) : '',
      'Ảnh hiện trường': ptPhotos.join('; '),
      'Ghi chú': pt.note || '',
    };
  });
}

function buildPipeSegmentRows(project: SurveyProject) {
  const rows: {
    STT: number;
    Tuyến: string;
    'Từ nút': string;
    'Đến nút': string;
    'Điểm uốn': number;
    'Chiều dài (m)': number;
    'Đường kính': string;
    'Vật liệu': string;
    'Lớp phủ hạ tầng': string;
    'Độ sâu chôn (m)': number;
    'Cắt mặt đường (m²)': number;
    'Đào đất ước tính (m³)': number;
  }[] = [];

  if (!project.unifiedGraph) {
    const appendRoute = (pts: SurveyPoint[], routeLabel: string) => {
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1];
        const b = pts[i];
        const len = planarDistance(a, b);
        const depth =
          typeof b.burialDepth === 'number' && Number.isFinite(b.burialDepth) && b.burialDepth > 0
            ? b.burialDepth
            : DEFAULT_BURIAL_DEPTH_M;
        const exc = computeExcavationStats(len, b.diameter, depth);
        rows.push({
          STT: rows.length + 1,
          Tuyến: routeLabel,
          'Từ nút': a.name,
          'Đến nút': b.name,
          'Điểm uốn': 0,
          'Chiều dài (m)': Number(len.toFixed(2)),
          'Đường kính': b.diameter || '',
          'Vật liệu': b.material || '',
          'Lớp phủ hạ tầng': resolveSurfaceLabel(b.surface),
          'Độ sâu chôn (m)': Number(depth.toFixed(2)),
          'Cắt mặt đường (m²)': Number(exc.surfaceAreaM2.toFixed(2)),
          'Đào đất ước tính (m³)': Number(exc.excavationVolumeM3.toFixed(2)),
        });
      }
    };

    appendRoute(project.points, 'Tuyến chính');
    for (const br of project.branches || []) {
      appendRoute(br.points, br.name);
    }
  }

  for (const { link, fromPoint, toPoint } of resolveProjectPipeLinks(project)) {
    const len = computePipeLinkLength(fromPoint, toPoint, link.waypoints);
    const depth =
      typeof link.burialDepth === 'number' && Number.isFinite(link.burialDepth) && link.burialDepth > 0
        ? link.burialDepth
        : DEFAULT_BURIAL_DEPTH_M;
    const exc = computeExcavationStats(len, link.diameter, depth);
    rows.push({
      STT: rows.length + 1,
      Tuyến: link.name || (project.unifiedGraph ? 'Mạng lưới ống' : 'Ống nối 2 nút'),
      'Từ nút': fromPoint.name,
      'Đến nút': toPoint.name,
      'Điểm uốn': link.waypoints?.length || 0,
      'Chiều dài (m)': Number(len.toFixed(2)),
      'Đường kính': link.diameter || '',
      'Vật liệu': link.material || '',
      'Lớp phủ hạ tầng': resolveSurfaceLabel(link.surface),
      'Độ sâu chôn (m)': Number(depth.toFixed(2)),
      'Cắt mặt đường (m²)': Number(exc.surfaceAreaM2.toFixed(2)),
      'Đào đất ước tính (m³)': Number(exc.excavationVolumeM3.toFixed(2)),
    });
  }
  return rows;
}

/** 1. Xuất CSV UTF-8 BOM */
export function exportProjectCSV(project: SurveyProject, photos: GeoPhoto[] = []): void {
  const mainRows = buildRows(project, photos);
  const standaloneRows = buildStandaloneRows(project, photos).map((r, idx) => ({
    ...r,
    STT: mainRows.length + idx + 1,
  }));
  const rows = [...mainRows, ...standaloneRows];
  const headers = [
    'STT', 'Tên điểm', 'Loại nút', 'Mã nút', 'Lý trình',
    'X (VN-2000 Bắc)', 'Y (VN-2000 Đông)', 'Lat (WGS-84)', 'Lon (WGS-84)',
    'Cao độ (m)', 'Độ sâu chôn (m)', 'Định vị (Offset)', 'Sai số GPS (m)', 'Ảnh hiện trường', 'Ghi chú',
  ];

  const escapeCsv = (v: unknown) => {
    const s = String(v ?? '');
    if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };

  const lines = [
    headers.join(','),
    ...rows.map((r) => headers.map((h) => escapeCsv(r[h as keyof typeof r])).join(',')),
  ];

  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  triggerDownload(blob, `${sanitizeFileName(project.name)}_VN2000.csv`);
}

export function buildExcelArrayBuffer(project: SurveyProject, photos: GeoPhoto[] = []): ArrayBuffer {
  const province = getProvinceById(project.provinceId);
  const effMeridian = getEffectiveCentralMeridian(province.centralMeridian, project.zone);
  const rows = buildRows(project, photos);
  const segmentRows = buildPipeSegmentRows(project);
  const summary = computeNetworkQuantitySummary(
    project.points,
    project.branches || [],
    project.pipeLinks || [],
    project.standalonePoints || [],
    Boolean(project.unifiedGraph)
  );

  const wb = XLSX.utils.book_new();

  if (project.unifiedGraph) {
    const unifiedNodeRows = rows.map((r) => ({
      STT: r.STT,
      'Tên nút': r['Tên điểm'],
      'Loại nút': r['Loại nút'],
      'Mã nút': r['Mã nút'],
      'X (VN-2000 Bắc)': r['X (VN-2000 Bắc)'],
      'Y (VN-2000 Đông)': r['Y (VN-2000 Đông)'],
      'Lat (WGS-84)': r['Lat (WGS-84)'],
      'Lon (WGS-84)': r['Lon (WGS-84)'],
      'Cao độ (m)': r['Cao độ (m)'],
      'Độ sâu chôn (m)': r['Độ sâu chôn (m)'],
      'Định vị (Offset)': r['Định vị (Offset)'],
      'Sai số GPS (m)': r['Sai số GPS (m)'],
      'Ảnh hiện trường': r['Ảnh hiện trường'],
      'Ghi chú': r['Ghi chú'],
    }));
    const wsPoints = XLSX.utils.json_to_sheet(unifiedNodeRows);
    wsPoints['!cols'] = [
      { wch: 5 }, { wch: 12 }, { wch: 20 }, { wch: 8 },
      { wch: 16 }, { wch: 16 }, { wch: 14 }, { wch: 14 },
      { wch: 12 }, { wch: 14 }, { wch: 24 }, { wch: 13 }, { wch: 28 }, { wch: 28 },
    ];
    XLSX.utils.book_append_sheet(wb, wsPoints, 'DanhSach_Nut');
  } else {
    const wsPoints = XLSX.utils.json_to_sheet(rows);
    wsPoints['!cols'] = [
      { wch: 5 }, { wch: 12 }, { wch: 20 }, { wch: 8 }, { wch: 12 },
      { wch: 16 }, { wch: 16 }, { wch: 14 }, { wch: 14 },
      { wch: 12 }, { wch: 14 }, { wch: 24 }, { wch: 13 }, { wch: 28 }, { wch: 28 },
    ];
    XLSX.utils.book_append_sheet(wb, wsPoints, 'ChiTiet_DiemCoc');
  }

  if (segmentRows.length > 0) {
    const wsSegments = XLSX.utils.json_to_sheet(segmentRows);
    wsSegments['!cols'] = [
      { wch: 5 }, { wch: 18 }, { wch: 12 }, { wch: 12 }, { wch: 10 },
      { wch: 15 }, { wch: 12 }, { wch: 10 }, { wch: 22 },
      { wch: 15 }, { wch: 18 }, { wch: 20 },
    ];
    XLSX.utils.book_append_sheet(wb, wsSegments, project.unifiedGraph ? 'DanhSach_Ong' : 'Doan_Ong');
  }

  const summaryRows = summary.byCombo.map((item, idx) => ({
    STT: idx + 1,
    'Đường kính': item.diameter || 'Chưa chọn',
    'Vật liệu': item.material || '',
    'Lớp phủ hạ tầng': resolveSurfaceLabel(item.surface),
    'Số đoạn': item.segmentCount,
    'Chiều dài (m)': Number(item.lengthMeters.toFixed(2)),
    'Cắt mặt đường (m²)': Number(item.surfaceAreaM2.toFixed(2)),
    'Đào đất ước tính (m³)': Number(item.excavationVolumeM3.toFixed(2)),
    'Tỷ trọng (%)': summary.totalLength > 0 ? Number(((item.lengthMeters / summary.totalLength) * 100).toFixed(1)) : 0,
  }));

  summaryRows.push({
    STT: summaryRows.length + 1,
    'Đường kính': 'TỔNG CỘNG',
    'Vật liệu': '',
    'Lớp phủ hạ tầng': '',
    'Số đoạn': segmentRows.length,
    'Chiều dài (m)': Number(summary.totalLength.toFixed(2)),
    'Cắt mặt đường (m²)': Number(summary.totalSurfaceAreaM2.toFixed(2)),
    'Đào đất ước tính (m³)': Number(summary.totalExcavationVolumeM3.toFixed(2)),
    'Tỷ trọng (%)': 100,
  });

  const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
  wsSummary['!cols'] = [
    { wch: 5 }, { wch: 14 }, { wch: 12 }, { wch: 24 }, { wch: 10 },
    { wch: 16 }, { wch: 19 }, { wch: 21 }, { wch: 14 },
  ];
  XLSX.utils.book_append_sheet(wb, wsSummary, 'TongHop_KhoiLuong');

  if (!project.unifiedGraph) {
    const standaloneRows = buildStandaloneRows(project, photos);
    if (standaloneRows.length > 0) {
      const sheetRows = standaloneRows.map((r) => ({
        STT: r.STT,
        'Tên điểm': r['Tên điểm'],
        'Loại nút': r['Loại nút'],
        'Mã nút': r['Mã nút'],
        'X (VN-2000 Bắc)': r['X (VN-2000 Bắc)'],
        'Y (VN-2000 Đông)': r['Y (VN-2000 Đông)'],
        'Lat (WGS-84)': r['Lat (WGS-84)'],
        'Lon (WGS-84)': r['Lon (WGS-84)'],
        'Cao độ (m)': r['Cao độ (m)'],
        'Độ sâu chôn (m)': r['Độ sâu chôn (m)'],
        'Định vị (Offset)': r['Định vị (Offset)'],
        'Sai số GPS (m)': r['Sai số GPS (m)'],
        'Ảnh hiện trường': r['Ảnh hiện trường'],
        'Ghi chú': r['Ghi chú'],
      }));
      const wsStandalone = XLSX.utils.json_to_sheet(sheetRows);
      wsStandalone['!cols'] = [
        { wch: 5 }, { wch: 12 }, { wch: 20 }, { wch: 8 },
        { wch: 16 }, { wch: 16 }, { wch: 14 }, { wch: 14 }, { wch: 12 },
        { wch: 14 }, { wch: 24 }, { wch: 13 }, { wch: 28 }, { wch: 28 },
      ];
      XLSX.utils.book_append_sheet(wb, wsStandalone, 'Diem_DocLap');
    }
  }

  const metaRows = [
    { 'Thông tin dự án': 'Tên dự án', 'Giá trị': project.name },
    { 'Thông tin dự án': 'Tỉnh / Thành phố', 'Giá trị': province.name },
    { 'Thông tin dự án': 'Kinh tuyến trục VN-2000', 'Giá trị': formatMeridianLabel(effMeridian) },
    { 'Thông tin dự án': 'Múi chiếu', 'Giá trị': `Múi ${project.zone}°` },
    { 'Thông tin dự án': 'Tổng số nút khảo sát', 'Giá trị': project.points.length },
    { 'Thông tin dự án': 'Tổng số đoạn ống', 'Giá trị': segmentRows.length },
    { 'Thông tin dự án': 'Tổng số ảnh hiện trường', 'Giá trị': photos.length },
    { 'Thông tin dự án': 'Tổng chiều dài ống (m)', 'Giá trị': Number(summary.totalLength.toFixed(2)) },
    { 'Thông tin dự án': 'Ước tính cắt mặt đường (m²)', 'Giá trị': Number(summary.totalSurfaceAreaM2.toFixed(2)) },
    { 'Thông tin dự án': 'Ước tính đào đất mương ống (m³)', 'Giá trị': Number(summary.totalExcavationVolumeM3.toFixed(2)) },
    { 'Thông tin dự án': 'Ghi chú', 'Giá trị': project.notes || '' },
    { 'Thông tin dự án': 'Ngày xuất tệp', 'Giá trị': new Date().toLocaleString('vi-VN') },
  ];
  const wsMeta = XLSX.utils.json_to_sheet(metaRows);
  wsMeta['!cols'] = [{ wch: 30 }, { wch: 42 }];
  XLSX.utils.book_append_sheet(wb, wsMeta, 'ThongTin_HeToaDo');

  return XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
}

/** 2. Xuất Excel .xlsx */
export function exportProjectExcel(project: SurveyProject, photos: GeoPhoto[] = []): void {
  const buf = buildExcelArrayBuffer(project, photos);
  const blob = new Blob([buf], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerDownload(blob, `${sanitizeFileName(project.name)}_VN2000.xlsx`);
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function hexToKmlColor(hex: string, alpha = 'ff'): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `${alpha}ffffff`;
  const r = clean.slice(0, 2);
  const g = clean.slice(2, 4);
  const b = clean.slice(4, 6);
  return `${alpha}${b}${g}${r}`;
}

function buildExtendedData(fields: Record<string, string | number>): string {
  const items = Object.entries(fields)
    .map(
      ([k, v]) =>
        `        <Data name="${escapeXml(k)}"><value>${escapeXml(String(v))}</value></Data>`
    )
    .join('\n');
  return `<ExtendedData>\n${items}\n      </ExtendedData>`;
}

export function buildKmlString(
  project: SurveyProject,
  photos: GeoPhoto[] = [],
  embedImageFolder?: string,
  routeColor = '#0EA5E9'
): string {
  const province = getProvinceById(project.provinceId);
  const effMeridian = getEffectiveCentralMeridian(province.centralMeridian, project.zone);
  const { perPoint } = computeRouteStats(project.points);
  const { byPointId } = buildPhotoFileMap(project, photos);

  const allSurfaces = getAllSurfaces();
  const lineStyles = `
    <Style id="line_default">
      <LineStyle>
        <color>${hexToKmlColor(routeColor, 'ff')}</color>
        <width>4</width>
      </LineStyle>
    </Style>
    <Style id="line_pipe_link">
      <LineStyle>
        <color>${hexToKmlColor('#14B8A6', 'ff')}</color>
        <width>4</width>
      </LineStyle>
    </Style>
` +
    PIPE_DIAMETER_META_LIST.map(
      (d) => `
    <Style id="line_diam_${escapeXml(d.diameter)}">
      <LineStyle>
        <color>${hexToKmlColor(d.color, 'ff')}</color>
        <width>4</width>
      </LineStyle>
    </Style>`
    ).join('\n') +
    allSurfaces
      .map(
        (s) => `
    <Style id="line_${escapeXml(s.type)}">
      <LineStyle>
        <color>${hexToKmlColor(s.color, 'ff')}</color>
        <width>4</width>
      </LineStyle>
    </Style>`
      )
      .join('\n');

  const activeNodeTypes = loadNodeTypes();
  const nodeStyles = activeNodeTypes
    .map(
      (n) => `
    <Style id="node_${escapeXml(n.type)}">
      <IconStyle>
        <color>${hexToKmlColor(n.color, 'ff')}</color>
        <scale>${n.type === 'normal' ? '0.8' : '1.05'}</scale>
        <Icon>
          <href>https://maps.google.com/mapfiles/kml/shapes/placemark_circle.png</href>
        </Icon>
      </IconStyle>
      <LabelStyle>
        <scale>${n.type === 'normal' ? '0.75' : '0.9'}</scale>
      </LabelStyle>
    </Style>`
    )
    .join('\n') + `
    <Style id="node_standalone_normal">
      <IconStyle>
        <color>${hexToKmlColor('#7C3AED', 'ff')}</color>
        <scale>0.95</scale>
        <Icon>
          <href>https://maps.google.com/mapfiles/kml/shapes/placemark_square.png</href>
        </Icon>
      </IconStyle>
      <LabelStyle>
        <scale>0.85</scale>
      </LabelStyle>
    </Style>`;

  const knownNodeTypes = new Set(activeNodeTypes.map((n) => n.type));
  const knownSurfaceTypes = new Set(allSurfaces.map((s) => s.type));

  const buildRouteSegmentPlacemarks = (
    routePts: SurveyPoint[],
    routeLabel: string
  ): string[] => {
    const out: string[] = [];
    for (let i = 1; i < routePts.length; i++) {
      const a = routePts[i - 1];
      const b = routePts[i];
      const segLen = Number(planarDistance(a, b).toFixed(2));
      const spec = [b.diameter, b.material].filter(Boolean).join(' ');
      const surfLabel = resolveSurfaceLabel(b.surface);
      const styleRef = getPipeDiameterMeta(b.diameter)
        ? `line_diam_${b.diameter}`
        : b.surface && knownSurfaceTypes.has(b.surface)
          ? `line_${b.surface}`
          : 'line_default';
      const title = `${routeLabel}: ${a.name} → ${b.name}${spec ? ` (${spec})` : ''}`;
      const ext: Record<string, string | number> = {
        'Tuyến': routeLabel,
        'Đầu → Cuối': `${a.name} → ${b.name}`,
        'Chiều dài (m)': segLen,
        ...(b.diameter ? { 'Đường kính': b.diameter } : {}),
        ...(b.material ? { 'Vật liệu': b.material } : {}),
        ...(surfLabel ? { 'Lớp phủ hạ tầng': surfLabel } : {}),
      };
      out.push(`
    <Placemark>
      <name>${escapeXml(title)}</name>
      <styleUrl>#${styleRef}</styleUrl>
      ${buildExtendedData(ext)}
      <LineString>
        <tessellate>1</tessellate>
        <coordinates>
          ${a.lon.toFixed(7)},${a.lat.toFixed(7)},0
          ${b.lon.toFixed(7)},${b.lat.toFixed(7)},0
        </coordinates>
      </LineString>
    </Placemark>`);
    }
    return out;
  };

  const pipeLinkPlacemarks: string[] = resolveProjectPipeLinks(project).map(({ link, fromPoint, toPoint }) => {
    const segLen = Number(computePipeLinkLength(fromPoint, toPoint, link.waypoints).toFixed(2));
    const verts = getPipeLinkVertices(fromPoint, toPoint, link.waypoints);
    const spec = [link.diameter, link.material].filter(Boolean).join(' ');
    const surfLabel = resolveSurfaceLabel(link.surface);
    const styleRef = getPipeDiameterMeta(link.diameter)
      ? `line_diam_${link.diameter}`
      : link.surface && knownSurfaceTypes.has(link.surface)
        ? `line_${link.surface}`
        : project.unifiedGraph
          ? 'line_default'
          : 'line_pipe_link';
    const title = `${link.name ? `${link.name}: ` : ''}${fromPoint.name} → ${toPoint.name}${spec ? ` (${spec})` : ''}`;
    const bendCount = link.waypoints?.length || 0;
    const ext: Record<string, string | number> = {
      'Đầu → Cuối': `${fromPoint.name} → ${toPoint.name}`,
      'Chiều dài (m)': segLen,
      ...(bendCount > 0 ? { 'Điểm uốn': bendCount } : {}),
      ...(link.diameter ? { 'Đường kính': link.diameter } : {}),
      ...(link.material ? { 'Vật liệu': link.material } : {}),
      ...(surfLabel ? { 'Lớp phủ hạ tầng': surfLabel } : {}),
    };
    const coordStr = verts
      .map((v) => `          ${v.lon.toFixed(7)},${v.lat.toFixed(7)},0`)
      .join('\n');
    return `
    <Placemark>
      <name>${escapeXml(title)}</name>
      <styleUrl>#${styleRef}</styleUrl>
      ${buildExtendedData(ext)}
      <LineString>
        <tessellate>1</tessellate>
        <coordinates>
${coordStr}
        </coordinates>
      </LineString>
    </Placemark>`;
  });

  const segmentPlacemarks: string[] = project.unifiedGraph
    ? pipeLinkPlacemarks
    : [
        ...buildRouteSegmentPlacemarks(project.points, 'Tuyến chính'),
        ...(project.branches || []).flatMap((br) =>
          buildRouteSegmentPlacemarks(br.points, br.name)
        ),
        ...pipeLinkPlacemarks,
      ];

  const buildPointPlacemark = (
    pt: SurveyPoint,
    station: string,
    routeLabel?: string,
    styleOverride?: string,
    isStandalone = false
  ): string => {
    const node = getNodeMeta(pt.nodeType, activeNodeTypes);
    const vnX = formatCoordVN(pt.northing, 2);
    const vnY = formatCoordVN(pt.easting, 2);
    const ptPhotos = byPointId.get(pt.id) || [];

    const imgHtml =
      embedImageFolder && ptPhotos.length > 0
        ? ptPhotos
            .map((f) => `<img src="${escapeXml(`${embedImageFolder}/${f}`)}" width="360" />`)
            .join('<br/>')
        : '';

    const descriptionTag = imgHtml
      ? `<description><![CDATA[${imgHtml}]]></description>`
      : '';

    const extFields: Record<string, string | number> = {
      'Loại nút': node.label,
      ...(!isStandalone ? { 'Lý trình': station } : {}),
      'VN-2000 X': vnX,
      'VN-2000 Y': vnY,
    };
    if (routeLabel) {
      extFields[isStandalone ? 'Nhóm' : 'Tuyến'] = routeLabel;
    }
    if (typeof pt.elevation === 'number' && Number.isFinite(pt.elevation)) {
      extFields['Cao độ (m)'] = Number(pt.elevation.toFixed(2));
    }
    if (typeof pt.burialDepth === 'number' && Number.isFinite(pt.burialDepth)) {
      extFields['Độ sâu chôn (m)'] = Number(pt.burialDepth.toFixed(2));
    }
    if (pt.offsetRef) {
      extFields['Định vị (Offset)'] = pt.offsetRef;
    }
    if (ptPhotos.length > 0) {
      extFields['Ảnh hiện trường'] = ptPhotos.join('; ');
    }
    if (pt.note) {
      extFields['Ghi chú'] = pt.note;
    }

    const styleRef =
      styleOverride || (knownNodeTypes.has(pt.nodeType) ? `node_${pt.nodeType}` : 'node_normal');

    return `
    <Placemark>
      <name>${escapeXml(pt.nodeType === 'normal' ? pt.name : `${pt.name} - ${node.shortLabel}`)}</name>
      ${descriptionTag}
      <styleUrl>#${styleRef}</styleUrl>
      ${buildExtendedData(extFields)}
      <Point>
        <coordinates>${pt.lon.toFixed(7)},${pt.lat.toFixed(7)},0</coordinates>
      </Point>
    </Placemark>`;
  };

  const pointPlacemarks: string[] = project.points.map((pt) => {
    const st = perPoint.get(pt.id);
    if (project.unifiedGraph) {
      return buildPointPlacemark(pt, '', undefined, undefined, true);
    }
    return buildPointPlacemark(pt, st?.stationLabel || 'Km0+000.0', 'Tuyến chính');
  });

  for (const br of project.branches || []) {
    const { perPoint: brPerPoint } = computeRouteStats(br.points);
    for (const pt of br.points) {
      const st = brPerPoint.get(pt.id);
      pointPlacemarks.push(buildPointPlacemark(pt, st?.stationLabel || 'Km0+000.0', br.name));
    }
  }

  const standalonePlacemarks: string[] = (project.standalonePoints || []).map((pt) =>
    buildPointPlacemark(
      pt,
      'Độc lập',
      'Điểm độc lập',
      pt.nodeType === 'normal' ? 'node_standalone_normal' : `node_${pt.nodeType}`,
      true
    )
  );

  const standaloneFolder =
    standalonePlacemarks.length > 0
      ? `
    <Folder>
      <name>Điểm độc lập</name>
      ${standalonePlacemarks.join('\n')}
    </Folder>`
      : '';

  return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>${escapeXml(project.name)}</name>
    <description>${escapeXml(`Khảo sát hướng tuyến cấp nước - ${province.name} (KT ${formatMeridianLabel(effMeridian)}, Múi ${project.zone}°)`)}</description>
    ${lineStyles}
    ${nodeStyles}
    <Folder>
      <name>Tuyến ống cấp nước</name>
      ${segmentPlacemarks.join('\n')}
    </Folder>
    <Folder>
      <name>Điểm cọc &amp; Phụ kiện</name>
      ${pointPlacemarks.join('\n')}
    </Folder>${standaloneFolder}
  </Document>
</kml>`;
}

/** 3. Xuất KML cho Google My Maps & Google Earth */
export function exportProjectKML(
  project: SurveyProject,
  photos: GeoPhoto[] = [],
  routeColor = '#0EA5E9'
): void {
  const kml = buildKmlString(project, photos, undefined, routeColor);
  const blob = new Blob([kml], { type: 'application/vnd.google-earth.kml+xml;charset=utf-8' });
  triggerDownload(blob, `${sanitizeFileName(project.name)}_MyMaps.kml`);
}

export async function buildKmzBlob(
  project: SurveyProject,
  photos: GeoPhoto[] = [],
  routeColor = '#0EA5E9'
): Promise<Blob> {
  const hasPhotos = photos.length > 0;
  const kml = buildKmlString(project, photos, hasPhotos ? 'images' : undefined, routeColor);
  const zip = new JSZip();
  zip.file('doc.kml', kml);

  if (hasPhotos) {
    const { byPhotoId } = buildPhotoFileMap(project, photos);
    const imgFolder = zip.folder('images');
    for (const ph of photos) {
      const fileName = byPhotoId.get(ph.id);
      const bytes = dataUrlToUint8Array(ph.dataUrl);
      if (fileName && bytes && imgFolder) {
        imgFolder.file(fileName, bytes);
      }
    }
  }

  return await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
}

/** 4. Xuất KMZ (tệp ZIP nhúng sẵn doc.kml + thư mục images/ xem ảnh trực tiếp trên Google Earth) */
export async function exportProjectKMZ(
  project: SurveyProject,
  photos: GeoPhoto[] = [],
  routeColor = '#0EA5E9'
): Promise<void> {
  const blob = await buildKmzBlob(project, photos, routeColor);
  triggerDownload(blob, `${sanitizeFileName(project.name)}_GoogleEarth.kmz`);
}

function dxfSafeText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[\r\n]+/g, ' ');
}

export function buildDxfString(project: SurveyProject, options: ExportOptions = {}): string {
  const swapAxes = options.dxfSwapAxes ?? true;
  const textH = options.dxfTextHeight ?? 2.2;
  const { perPoint } = computeRouteStats(project.points);

  const mapXY = (pt: { northing: number; easting: number }): [number, number] =>
    swapAxes ? [pt.easting, pt.northing] : [pt.northing, pt.easting];

  const standalonePts = project.standalonePoints || [];
  const resolvedLinks = resolveProjectPipeLinks(project);
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const expandBounds = (pt: { northing: number; easting: number }) => {
    const [cx, cy] = mapXY(pt);
    if (cx < minX) minX = cx;
    if (cy < minY) minY = cy;
    if (cx > maxX) maxX = cx;
    if (cy > maxY) maxY = cy;
  };
  for (const pt of [...project.points, ...standalonePts]) expandBounds(pt);
  for (const { link } of resolvedLinks) {
    for (const wp of link.waypoints || []) expandBounds(wp);
  }
  if (!isFinite(minX)) {
    minX = 0; minY = 0; maxX = 100; maxY = 100;
  }

  const out: string[] = [];
  const push = (...vals: (string | number)[]) => {
    for (const v of vals) out.push(String(v));
  };

  push(
    0, 'SECTION',
    2, 'HEADER',
    9, '$ACADVER', 1, 'AC1009',
    9, '$INSUNITS', 70, 6,
    9, '$EXTMIN', 10, minX.toFixed(3), 20, minY.toFixed(3), 30, '0.0',
    9, '$EXTMAX', 10, maxX.toFixed(3), 20, maxY.toFixed(3), 30, '0.0',
    0, 'ENDSEC'
  );

  // Collect distinct used pipe diameters to generate dedicated ONG_<diameter> AutoCAD layers with exact ACI color
  const diameterLayerMap = new Map<string, { layerName: string; aci: number }>();
  const registerDiameterLayer = (rawDiam?: string) => {
    const diam = rawDiam?.trim();
    if (!diam || diameterLayerMap.has(diam)) return;
    const safeToken = dxfSafeText(diam).replace(/[^A-Za-z0-9_]/g, '_');
    if (!safeToken) return;
    diameterLayerMap.set(diam, {
      layerName: `ONG_${safeToken}`,
      aci: getPipeDiameterAci(diam) ?? 5,
    });
  };
  if (!project.unifiedGraph) {
    for (let i = 1; i < project.points.length; i++) {
      registerDiameterLayer(project.points[i].diameter);
    }
  }
  for (const { link } of resolvedLinks) {
    registerDiameterLayer(link.diameter);
  }
  const sortedDiameterLayers = Array.from(diameterLayerMap.entries()).sort(([a], [b]) => {
    const na = parseInt(a.replace(/\D/g, ''), 10);
    const nb = parseInt(b.replace(/\D/g, ''), 10);
    if (!Number.isNaN(na) && !Number.isNaN(nb) && na !== nb) return na - nb;
    return a.localeCompare(b);
  });

  push(
    0, 'SECTION',
    2, 'TABLES',
    0, 'TABLE',
    2, 'LAYER',
    70, 5 + sortedDiameterLayers.length,
    0, 'LAYER', 2, '0', 70, 0, 62, 7, 6, 'CONTINUOUS',
    0, 'LAYER', 2, 'TUYEN_ONG', 70, 0, 62, 5, 6, 'CONTINUOUS',
    0, 'LAYER', 2, 'PHU_KIEN', 70, 0, 62, 1, 6, 'CONTINUOUS',
    0, 'LAYER', 2, 'TEXT_COC', 70, 0, 62, 2, 6, 'CONTINUOUS',
    0, 'LAYER', 2, 'DIEM_DOC_LAP', 70, 0, 62, 6, 6, 'CONTINUOUS'
  );
  for (const [, info] of sortedDiameterLayers) {
    push(0, 'LAYER', 2, info.layerName, 70, 0, 62, info.aci, 6, 'CONTINUOUS');
  }
  push(0, 'ENDTAB', 0, 'ENDSEC');

  push(0, 'SECTION', 2, 'ENTITIES');

  if (!project.unifiedGraph) {
    for (let i = 1; i < project.points.length; i++) {
      const a = project.points[i - 1];
      const b = project.points[i];
      const [ax, ay] = mapXY(a);
      const [bx, by] = mapXY(b);
      const surf = getSurfaceMeta(b.surface);
      const diamInfo = b.diameter?.trim() ? diameterLayerMap.get(b.diameter.trim()) : undefined;
      const pipeLayer = diamInfo ? diamInfo.layerName : 'TUYEN_ONG';
      const color = diamInfo
        ? 256 // BYLAYER
        : !surf.type
          ? 5
          : surf.type === 'be_tong'
            ? 2
            : surf.type === 'via_he'
              ? 3
              : surf.type === 'da_dam'
                ? 8
                : surf.type === 'hanh_lang'
                  ? 6
                  : 30;
      push(
        0, 'LINE',
        8, pipeLayer,
        62, color,
        10, ax.toFixed(3), 20, ay.toFixed(3), 30, '0.0',
        11, bx.toFixed(3), 21, by.toFixed(3), 31, '0.0'
      );
      const segLen = planarDistance(a, b);
      const spec = [b.diameter, b.material].filter(Boolean).join(' ');
      const segLabel = spec ? `${spec} L=${segLen.toFixed(1)}m` : `L=${segLen.toFixed(1)}m`;
      const mx = (ax + bx) / 2;
      const my = (ay + by) / 2;
      push(
        0, 'TEXT',
        8, 'TEXT_COC',
        62, 5,
        10, mx.toFixed(3),
        20, (my + textH * 0.35).toFixed(3),
        30, '0.0',
        40, (textH * 0.68).toFixed(2),
        1, dxfSafeText(segLabel)
      );
    }

    if (project.points.length >= 2) {
      push(0, 'POLYLINE', 8, 'TUYEN_ONG', 66, 1, 70, 0, 10, '0.0', 20, '0.0', 30, '0.0');
      for (const pt of project.points) {
        const [x, y] = mapXY(pt);
        push(0, 'VERTEX', 8, 'TUYEN_ONG', 10, x.toFixed(3), 20, y.toFixed(3), 30, '0.0');
      }
      push(0, 'SEQEND', 8, 'TUYEN_ONG');
    }
  }

  for (const { link, fromPoint, toPoint } of resolvedLinks) {
    const verts = getPipeLinkVertices(fromPoint, toPoint, link.waypoints);
    const surf = getSurfaceMeta(link.surface);
    const diamInfo = link.diameter?.trim() ? diameterLayerMap.get(link.diameter.trim()) : undefined;
    const pipeLayer = diamInfo ? diamInfo.layerName : 'TUYEN_ONG';
    const dxfColor = diamInfo
      ? 256 // BYLAYER
      : project.unifiedGraph
        ? !surf.type
          ? 5
          : surf.type === 'be_tong'
            ? 2
            : surf.type === 'via_he'
              ? 3
              : surf.type === 'da_dam'
                ? 8
                : surf.type === 'hanh_lang'
                  ? 6
                  : 30
        : 4;
    push(0, 'POLYLINE', 8, pipeLayer, 62, dxfColor, 66, 1, 70, 0, 10, '0.0', 20, '0.0', 30, '0.0');
    for (const v of verts) {
      const [vx, vy] = mapXY(v);
      push(0, 'VERTEX', 8, pipeLayer, 62, dxfColor, 10, vx.toFixed(3), 20, vy.toFixed(3), 30, '0.0');
    }
    push(0, 'SEQEND', 8, pipeLayer);

    const segLen = computePipeLinkLength(fromPoint, toPoint, link.waypoints);
    const spec = [link.diameter, link.material].filter(Boolean).join(' ');
    const segLabel = spec ? `${spec} L=${segLen.toFixed(1)}m` : `L=${segLen.toFixed(1)}m`;
    const mid = getPipeLinkMidpoint(fromPoint, toPoint, link.waypoints);
    const [mx, my] = mapXY(mid);
    push(
      0, 'TEXT',
      8, 'TEXT_COC',
      62, project.unifiedGraph ? 5 : 4,
      10, mx.toFixed(3),
      20, (my + textH * 0.35).toFixed(3),
      30, '0.0',
      40, (textH * 0.68).toFixed(2),
      1, dxfSafeText(segLabel)
    );
  }

  const dxfNodeTypes = loadNodeTypes();
  for (const pt of project.points) {
    const [x, y] = mapXY(pt);
    const node = getNodeMeta(pt.nodeType, dxfNodeTypes);
    const st = perPoint.get(pt.id);
    const isSpecial = pt.nodeType !== 'normal';
    const r = isSpecial ? textH * 0.95 : textH * 0.4;

    push(
      0, 'CIRCLE',
      8, 'PHU_KIEN',
      62, node.dxfColor,
      10, x.toFixed(3), 20, y.toFixed(3), 30, '0.0',
      40, r.toFixed(2)
    );

    if (isSpecial) {
      const arm = r * 1.4;
      push(
        0, 'LINE', 8, 'PHU_KIEN', 62, node.dxfColor,
        10, (x - arm).toFixed(3), 20, y.toFixed(3), 30, '0.0',
        11, (x + arm).toFixed(3), 21, y.toFixed(3), 31, '0.0'
      );
      push(
        0, 'LINE', 8, 'PHU_KIEN', 62, node.dxfColor,
        10, x.toFixed(3), 20, (y - arm).toFixed(3), 30, '0.0',
        11, x.toFixed(3), 21, (y + arm).toFixed(3), 31, '0.0'
      );
    }

    const labelLine1 = isSpecial ? `${pt.name} [${node.code}]` : pt.name;
    const labelLine2 = project.unifiedGraph
      ? typeof pt.elevation === 'number' && Number.isFinite(pt.elevation)
        ? `Z=${pt.elevation.toFixed(1)}m`
        : pt.note
          ? pt.note.slice(0, 24)
          : ''
      : typeof pt.elevation === 'number' && Number.isFinite(pt.elevation)
        ? `${st?.stationLabel || 'Km0+000.0'} | Z=${pt.elevation.toFixed(1)}m`
        : `${st?.stationLabel || 'Km0+000.0'}`;

    push(
      0, 'TEXT',
      8, 'TEXT_COC',
      62, isSpecial ? 1 : 2,
      10, (x + r + textH * 0.5).toFixed(3),
      20, (y + textH * 0.25).toFixed(3),
      30, '0.0',
      40, textH.toFixed(2),
      1, dxfSafeText(labelLine1)
    );

    if (labelLine2) {
      push(
        0, 'TEXT',
        8, 'TEXT_COC',
        62, 7,
        10, (x + r + textH * 0.5).toFixed(3),
        20, (y - textH * 1.05).toFixed(3),
        30, '0.0',
        40, (textH * 0.72).toFixed(2),
        1, dxfSafeText(labelLine2)
      );
    }
  }

  // Điểm độc lập (không nối đường ống) trên layer riêng DIEM_DOC_LAP
  for (const pt of standalonePts) {
    const [x, y] = mapXY(pt);
    const node = getNodeMeta(pt.nodeType, dxfNodeTypes);
    const isSpecial = pt.nodeType !== 'normal';
    const dxfColor = isSpecial ? node.dxfColor : 6;
    const r = textH * 0.85;
    const arm = r * 1.4;

    push(
      0, 'CIRCLE',
      8, 'DIEM_DOC_LAP',
      62, dxfColor,
      10, x.toFixed(3), 20, y.toFixed(3), 30, '0.0',
      40, r.toFixed(2)
    );
    push(
      0, 'LINE', 8, 'DIEM_DOC_LAP', 62, dxfColor,
      10, (x - arm).toFixed(3), 20, y.toFixed(3), 30, '0.0',
      11, (x + arm).toFixed(3), 21, y.toFixed(3), 31, '0.0'
    );
    push(
      0, 'LINE', 8, 'DIEM_DOC_LAP', 62, dxfColor,
      10, x.toFixed(3), 20, (y - arm).toFixed(3), 30, '0.0',
      11, x.toFixed(3), 21, (y + arm).toFixed(3), 31, '0.0'
    );

    const labelLine1 = isSpecial ? `${pt.name} [${node.code}]` : `${pt.name} [DL]`;
    const labelLine2 =
      typeof pt.elevation === 'number' && Number.isFinite(pt.elevation)
        ? `Doc lap | Z=${pt.elevation.toFixed(1)}m`
        : pt.note
          ? `Doc lap | ${pt.note.slice(0, 24)}`
          : 'Diem doc lap';

    push(
      0, 'TEXT',
      8, 'TEXT_COC',
      62, 6,
      10, (x + r + textH * 0.5).toFixed(3),
      20, (y + textH * 0.25).toFixed(3),
      30, '0.0',
      40, textH.toFixed(2),
      1, dxfSafeText(labelLine1)
    );
    push(
      0, 'TEXT',
      8, 'TEXT_COC',
      62, 7,
      10, (x + r + textH * 0.5).toFixed(3),
      20, (y - textH * 1.05).toFixed(3),
      30, '0.0',
      40, (textH * 0.72).toFixed(2),
      1, dxfSafeText(labelLine2)
    );
  }

  push(0, 'ENDSEC', 0, 'EOF');
  return out.join('\r\n');
}

/** 5. Xuất AutoCAD DXF */
export function exportProjectDXF(project: SurveyProject, options: ExportOptions = {}): void {
  const dxf = buildDxfString(project, options);
  const blob = new Blob([dxf], { type: 'application/dxf;charset=utf-8' });
  triggerDownload(blob, `${sanitizeFileName(project.name)}_VN2000.dxf`);
}

export interface EpanetExportOptions {
  /** 'vn2000' = X(Easting)/Y(Northing) mét (mặc định chuẩn EPANET), 'wgs84' = Lon/Lat độ */
  coordSystem?: 'vn2000' | 'wgs84';
  /** 'inner' = Đường kính trong theo cấp PN (mm), 'nominal' = Đường kính danh nghĩa DN (mm) */
  diameterMode?: 'inner' | 'nominal';
  /** true = trừ độ sâu chôn ống khỏi cao độ mặt đất (ra cao độ tim ống) */
  subtractBurialDepth?: boolean;
  /** 'H-W' = Hazen-Williams (C), 'D-W' = Darcy-Weisbach (mm) */
  headlossFormula?: 'H-W' | 'D-W';
}

export interface EpanetExportResult {
  content: string;
  junctionCount: number;
  pipeCount: number;
  vertexCount: number;
}

function sanitizeEpanetId(raw: string, fallback: string, usedUpper: Set<string>): string {
  const base = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 27);

  let candidate = base || fallback;
  let suffix = 2;
  while (usedUpper.has(candidate.toUpperCase())) {
    const tail = `_${suffix}`;
    candidate = `${(base || fallback).slice(0, Math.max(1, 31 - tail.length))}${tail}`;
    suffix += 1;
  }
  usedUpper.add(candidate.toUpperCase());
  return candidate;
}

function sanitizeInpComment(text: string): string {
  return text.replace(/[\r\n\t]+/g, ' ').replace(/;/g, ',').trim();
}

function resolvePipeDiameterMm(
  diameter: string | undefined,
  mode: 'inner' | 'nominal'
): number {
  const raw = (diameter || '').trim();
  const meta = getPipeDiameterMeta(raw);
  const nominalMatch = raw.match(/(\d+(?:\.\d+)?)/);
  const nominalMm = nominalMatch ? parseFloat(nominalMatch[1]) : NaN;

  if (mode === 'inner') {
    if (meta && Number.isFinite(meta.innerDiameterMm) && meta.innerDiameterMm > 0) {
      return meta.innerDiameterMm;
    }
    if (Number.isFinite(nominalMm) && nominalMm > 0) return nominalMm;
    return 100;
  }
  if (Number.isFinite(nominalMm) && nominalMm > 0) return nominalMm;
  if (meta && Number.isFinite(meta.innerDiameterMm) && meta.innerDiameterMm > 0) {
    return meta.innerDiameterMm;
  }
  return 100;
}

function resolvePipeRoughness(material: string | undefined, formula: 'H-W' | 'D-W'): number {
  const mat = (material || '').trim().toLowerCase();
  if (formula === 'D-W') {
    // Darcy-Weisbach roughness height e (mm)
    if (mat === 'hdpe' || mat === 'upvc') return 0.01;
    if (mat === 'gang') return 0.26;
    if (mat === 'thép' || mat === 'thep') return 0.15;
    return 0.05;
  }
  // Hazen-Williams C-factor
  if (mat === 'hdpe' || mat === 'upvc') return 150;
  if (mat === 'gang') return 130;
  if (mat === 'thép' || mat === 'thep') return 120;
  return 140;
}

/** Tạo nội dung tệp EPANET 2.2 (.INP) chuẩn từ toàn bộ nút, đoạn ống và điểm uốn */
export function buildEpanetInpData(
  project: SurveyProject,
  options: EpanetExportOptions = {}
): EpanetExportResult {
  const coordSystem = options.coordSystem ?? 'vn2000';
  const diameterMode = options.diameterMode ?? 'inner';
  const subtractBurialDepth = options.subtractBurialDepth ?? false;
  const headlossFormula = options.headlossFormula ?? 'H-W';

  const province = getProvinceById(project.provinceId);
  const effMeridian = getEffectiveCentralMeridian(province.centralMeridian, project.zone);
  const nodeTypes = loadNodeTypes();

  // 1. Gom toàn bộ cọc/nút duy nhất (tuyến chính + nhánh + cọc độc lập)
  const uniquePoints: SurveyPoint[] = [];
  const pointById = new Map<string, SurveyPoint>();
  const registerPoint = (pt: SurveyPoint) => {
    if (!pointById.has(pt.id)) {
      pointById.set(pt.id, pt);
      uniquePoints.push(pt);
    }
  };
  for (const pt of project.points) registerPoint(pt);
  for (const br of project.branches || []) {
    for (const pt of br.points) registerPoint(pt);
  }
  for (const pt of project.standalonePoints || []) registerPoint(pt);

  // Gán EPANET Node ID duy nhất (ASCII, tối đa 31 ký tự, không khoảng trắng)
  const usedNodeIds = new Set<string>();
  const nodeIdByPointId = new Map<string, string>();
  uniquePoints.forEach((pt, idx) => {
    const epanetId = sanitizeEpanetId(pt.name || `J${idx + 1}`, `J${idx + 1}`, usedNodeIds);
    nodeIdByPointId.set(pt.id, epanetId);
  });

  // 2. Gom toàn bộ đoạn ống (cả tuyến liên tiếp ở dự án cũ lẫn mạng Nút-Ống thống nhất)
  interface InpPipeRow {
    id: string;
    node1: string;
    node2: string;
    length: number;
    diameterMm: number;
    roughness: number;
    comment: string;
    vertices: Array<{ x: number; y: number }>;
  }

  const usedPipeIds = new Set<string>();
  const pipes: InpPipeRow[] = [];
  let pipeSeq = 0;

  const coordOfPoint = (pt: { easting: number; northing: number; lon: number; lat: number }) =>
    coordSystem === 'wgs84'
      ? { x: pt.lon, y: pt.lat }
      : { x: pt.easting, y: pt.northing };

  const pushPipe = (params: {
    preferredName?: string;
    fromPoint: SurveyPoint;
    toPoint: SurveyPoint;
    diameter?: string;
    material?: string;
    burialDepth?: number;
    waypoints?: Array<{ easting: number; northing: number; lon: number; lat: number }>;
    note?: string;
  }) => {
    const node1 = nodeIdByPointId.get(params.fromPoint.id);
    const node2 = nodeIdByPointId.get(params.toPoint.id);
    if (!node1 || !node2 || node1 === node2) return;

    pipeSeq += 1;
    const rawLen = computePipeLinkLength(
      params.fromPoint,
      params.toPoint,
      params.waypoints
    );
    const length = Math.max(0.1, Number.isFinite(rawLen) ? rawLen : 0.1);
    const diameterMm = resolvePipeDiameterMm(params.diameter, diameterMode);
    const roughness = resolvePipeRoughness(params.material, headlossFormula);
    const fallbackId = `P${pipeSeq}`;
    const id = params.preferredName
      ? sanitizeEpanetId(params.preferredName, fallbackId, usedPipeIds)
      : sanitizeEpanetId(fallbackId, fallbackId, usedPipeIds);

    const commentParts: string[] = [];
    if (params.diameter) commentParts.push(params.diameter);
    if (params.material) commentParts.push(params.material);
    if (typeof params.burialDepth === 'number' && Number.isFinite(params.burialDepth)) {
      commentParts.push(`H=${params.burialDepth.toFixed(2)}m`);
    }
    if (params.note) commentParts.push(params.note);

    const vertices = (params.waypoints || []).map((wp) => coordOfPoint(wp));
    pipes.push({
      id,
      node1,
      node2,
      length,
      diameterMm,
      roughness,
      comment: sanitizeInpComment(commentParts.join(' | ')),
      vertices,
    });
  };

  if (!project.unifiedGraph) {
    for (let i = 1; i < project.points.length; i++) {
      const a = project.points[i - 1];
      const b = project.points[i];
      pushPipe({
        fromPoint: a,
        toPoint: b,
        diameter: b.diameter,
        material: b.material,
        burialDepth: b.burialDepth,
      });
    }
    for (const br of project.branches || []) {
      if (br.parentPointId && br.points.length > 0) {
        const parentPt = pointById.get(br.parentPointId);
        if (parentPt && parentPt.id !== br.points[0].id) {
          pushPipe({
            fromPoint: parentPt,
            toPoint: br.points[0],
            diameter: br.points[0].diameter,
            material: br.points[0].material,
            burialDepth: br.points[0].burialDepth,
            note: br.name,
          });
        }
      }
      for (let i = 1; i < br.points.length; i++) {
        const a = br.points[i - 1];
        const b = br.points[i];
        pushPipe({
          fromPoint: a,
          toPoint: b,
          diameter: b.diameter,
          material: b.material,
          burialDepth: b.burialDepth,
          note: br.name,
        });
      }
    }
  }

  for (const { link, fromPoint, toPoint } of resolveProjectPipeLinks(project)) {
    pushPipe({
      preferredName: link.name,
      fromPoint,
      toPoint,
      diameter: link.diameter,
      material: link.material,
      burialDepth: link.burialDepth,
      waypoints: link.waypoints,
      note: link.note,
    });
  }

  // 3. Tính khung bao [BACKDROP] DIMENSIONS cho toàn bộ nút và điểm uốn
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const expandBounds = (x: number, y: number) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  };
  for (const pt of uniquePoints) {
    const c = coordOfPoint(pt);
    expandBounds(c.x, c.y);
  }
  for (const p of pipes) {
    for (const v of p.vertices) expandBounds(v.x, v.y);
  }
  if (!Number.isFinite(minX)) {
    minX = 0;
    minY = 0;
    maxX = 1000;
    maxY = 1000;
  } else {
    const spanX = Math.max(maxX - minX, coordSystem === 'wgs84' ? 0.001 : 50);
    const spanY = Math.max(maxY - minY, coordSystem === 'wgs84' ? 0.001 : 50);
    minX -= spanX * 0.05;
    maxX += spanX * 0.05;
    minY -= spanY * 0.05;
    maxY += spanY * 0.05;
  }

  const coordDecimals = coordSystem === 'wgs84' ? 7 : 3;
  const lines: string[] = [];

  lines.push('[TITLE]');
  lines.push(sanitizeInpComment(project.name || 'Mang luoi cap nuoc'));
  lines.push(
    sanitizeInpComment(
      `He toa do: ${
        coordSystem === 'wgs84'
          ? 'WGS-84 (Lon/Lat)'
          : `VN-2000 ${province.name} (${formatMeridianLabel(effMeridian)}, mui ${project.zone} do)`
      } | Duong kinh: ${diameterMode === 'inner' ? 'DK trong (PN)' : 'DN danh nghia'} | Cong thuc: ${headlossFormula}`
    )
  );
  lines.push('');

  // [JUNCTIONS]
  lines.push('[JUNCTIONS]');
  lines.push(';ID               Elev        Demand      Pattern');
  for (const pt of uniquePoints) {
    const id = nodeIdByPointId.get(pt.id)!;
    const rawElev =
      typeof pt.elevation === 'number' && Number.isFinite(pt.elevation) ? pt.elevation : 0;
    const burial =
      typeof pt.burialDepth === 'number' && Number.isFinite(pt.burialDepth) && pt.burialDepth > 0
        ? pt.burialDepth
        : DEFAULT_BURIAL_DEPTH_M;
    const elev = subtractBurialDepth ? rawElev - burial : rawElev;
    const nodeMeta = getNodeMeta(pt.nodeType, nodeTypes);
    const commentParts = [nodeMeta.shortLabel];
    if (pt.name && pt.name !== id) commentParts.push(`Ten:${pt.name}`);
    if (pt.note) commentParts.push(pt.note);
    const comment = sanitizeInpComment(commentParts.join(' | '));
    lines.push(
      ` ${id.padEnd(16)} ${elev.toFixed(2).padStart(10)}  ${'0'.padStart(10)}  ${''.padEnd(10)} ;${comment}`
    );
  }
  lines.push('');

  lines.push('[RESERVOIRS]');
  lines.push(';ID               Head        Pattern');
  lines.push('');

  lines.push('[TANKS]');
  lines.push(';ID               Elevation   InitLevel   MinLevel    MaxLevel    Diameter    MinVol      VolCurve');
  lines.push('');

  // [PIPES]
  lines.push('[PIPES]');
  lines.push(';ID               Node1             Node2             Length      Diameter    Roughness   MinorLoss   Status');
  for (const p of pipes) {
    const suffix = p.comment ? ` ;${p.comment}` : '';
    lines.push(
      ` ${p.id.padEnd(16)} ${p.node1.padEnd(16)} ${p.node2.padEnd(16)} ${p.length.toFixed(2).padStart(10)}  ${p.diameterMm.toFixed(1).padStart(10)}  ${p.roughness.toString().padStart(10)}  ${'0'.padStart(10)}  Open${suffix}`
    );
  }
  lines.push('');

  lines.push('[PUMPS]');
  lines.push(';ID               Node1             Node2             Parameters');
  lines.push('');

  lines.push('[VALVES]');
  lines.push(';ID               Node1             Node2             Diameter    Type    Setting     MinorLoss');
  lines.push('');

  lines.push('[TAGS]');
  lines.push('');

  lines.push('[DEMANDS]');
  lines.push(';Junction         Demand      Pattern     Category');
  lines.push('');

  lines.push('[STATUS]');
  lines.push(';ID               Status/Setting');
  lines.push('');

  lines.push('[PATTERNS]');
  lines.push(';ID               Multipliers');
  lines.push('');

  lines.push('[CURVES]');
  lines.push(';ID               X-Value     Y-Value');
  lines.push('');

  lines.push('[CONTROLS]');
  lines.push('');

  lines.push('[RULES]');
  lines.push('');

  lines.push('[ENERGY]');
  lines.push(' Global Efficiency   75');
  lines.push(' Global Price        0');
  lines.push(' Demand Charge       0');
  lines.push('');

  lines.push('[TIMES]');
  lines.push(' Duration            0:00');
  lines.push(' Hydraulic Timestep  1:00');
  lines.push(' Quality Timestep    0:05');
  lines.push(' Pattern Timestep    1:00');
  lines.push(' Pattern Start       0:00');
  lines.push(' Report Timestep     1:00');
  lines.push(' Report Start        0:00');
  lines.push(' Start ClockTime     12 am');
  lines.push(' Statistic           None');
  lines.push('');

  lines.push('[REPORT]');
  lines.push(' Status              No');
  lines.push(' Summary             No');
  lines.push(' Page                0');
  lines.push('');

  lines.push('[OPTIONS]');
  lines.push(' Units               LPS');
  lines.push(` Headloss            ${headlossFormula}`);
  lines.push(' Specific Gravity    1');
  lines.push(' Viscosity           1');
  lines.push(' Trials              40');
  lines.push(' Accuracy            0.001');
  lines.push(' CHECKFREQ           2');
  lines.push(' MAXCHECK            10');
  lines.push(' DAMPLIMIT           0');
  lines.push(' Unbalanced          Continue 10');
  lines.push(' Pattern             1');
  lines.push(' Demand Multiplier   1.0');
  lines.push(' Emitter Exponent    0.5');
  lines.push(' Quality             None mg/L');
  lines.push(' Diffusivity         1');
  lines.push(' Tolerance           0.01');
  lines.push('');

  // [COORDINATES]
  lines.push('[COORDINATES]');
  lines.push(';Node             X-Coord           Y-Coord');
  for (const pt of uniquePoints) {
    const id = nodeIdByPointId.get(pt.id)!;
    const c = coordOfPoint(pt);
    const safeX = Number.isFinite(c.x) ? c.x : 0;
    const safeY = Number.isFinite(c.y) ? c.y : 0;
    lines.push(
      ` ${id.padEnd(16)} ${safeX.toFixed(coordDecimals).padStart(16)}  ${safeY.toFixed(coordDecimals).padStart(16)}`
    );
  }
  lines.push('');

  // [VERTICES]
  lines.push('[VERTICES]');
  lines.push(';Link             X-Coord           Y-Coord');
  let vertexCount = 0;
  for (const p of pipes) {
    for (const v of p.vertices) {
      if (!Number.isFinite(v.x) || !Number.isFinite(v.y)) continue;
      vertexCount += 1;
      lines.push(
        ` ${p.id.padEnd(16)} ${v.x.toFixed(coordDecimals).padStart(16)}  ${v.y.toFixed(coordDecimals).padStart(16)}`
      );
    }
  }
  lines.push('');

  lines.push('[LABELS]');
  lines.push(';X-Coord          Y-Coord           Label & Anchor Node');
  lines.push('');

  lines.push('[BACKDROP]');
  lines.push(
    ` DIMENSIONS       ${minX.toFixed(coordDecimals)} ${minY.toFixed(coordDecimals)} ${maxX.toFixed(coordDecimals)} ${maxY.toFixed(coordDecimals)}`
  );
  lines.push(` UNITS            ${coordSystem === 'wgs84' ? 'Degrees' : 'Meters'}`);
  lines.push(' FILE             ');
  lines.push(' OFFSET           0.00 0.00');
  lines.push('');

  lines.push('[END]');

  return {
    content: lines.join('\r\n') + '\r\n',
    junctionCount: uniquePoints.length,
    pipeCount: pipes.length,
    vertexCount,
  };
}

export function buildEpanetInpString(
  project: SurveyProject,
  options: EpanetExportOptions = {}
): string {
  return buildEpanetInpData(project, options).content;
}

/** 6. Xuất tệp thủy lực EPANET 2.2 (.INP) */
export function exportProjectEpanetINP(
  project: SurveyProject,
  options: EpanetExportOptions = {}
): Omit<EpanetExportResult, 'content'> {
  const result = buildEpanetInpData(project, options);
  // Không chèn UTF-8 BOM để tương thích tuyệt đối với bộ đọc C của EPANET 2.2
  const blob = new Blob([result.content], { type: 'text/plain;charset=utf-8' });
  const suffix = options.coordSystem === 'wgs84' ? 'WGS84' : 'VN2000';
  triggerDownload(blob, `${sanitizeFileName(project.name)}_EPANET_${suffix}.inp`);
  return {
    junctionCount: result.junctionCount,
    pipeCount: result.pipeCount,
    vertexCount: result.vertexCount,
  };
}

