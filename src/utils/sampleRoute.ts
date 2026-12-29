import { getProvinceById } from '../data/vnProvinces';
import {
  GeoPhoto,
  NodeType,
  PipeDiameter,
  PipeMaterial,
  ReferenceFeature,
  ReferenceLayer,
  SurfaceType,
  SurveyPoint,
  SurveyProject,
} from '../types/survey';
import { getNodeMeta } from './nodeTypes';
import { formatCoordVN, formatMeridianLabel, getEffectiveCentralMeridian, wgs84ToVN2000 } from './vn2000';

interface SeedWaypoint {
  lat: number;
  lon: number;
  name: string;
  nodeType: NodeType;
  diameter: PipeDiameter;
  material: PipeMaterial;
  surface: SurfaceType;
  elevation: number;
  note: string;
}

function buildWatermarkedSamplePhotoDataUrl(
  title: string,
  subtitle: string,
  accentHex: string,
  point: SurveyPoint,
  centralMeridian: number,
  zone: 3 | 6
): string {
  if (typeof document === 'undefined') return '';
  const w = 960;
  const h = 720;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // Clean architectural sky-to-site backdrop
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#0f172a');
  bg.addColorStop(0.55, '#1e293b');
  bg.addColorStop(1, '#334155');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Subtle technical grid
  ctx.strokeStyle = 'rgba(148,163,184,0.12)';
  ctx.lineWidth = 1;
  for (let gx = 40; gx < w; gx += 40) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, h);
    ctx.stroke();
  }
  for (let gy = 40; gy < h; gy += 40) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(w, gy);
    ctx.stroke();
  }

  // Schematic illustration of pipe trench & fitting in center
  const cy = 285;
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 22;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(150, cy);
  ctx.lineTo(w - 150, cy);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(160, cy - 5);
  ctx.lineTo(w - 160, cy - 5);
  ctx.stroke();

  // Center node emblem
  ctx.fillStyle = accentHex;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(w / 2, cy, 48, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  const meta = getNodeMeta(point.nodeType);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 30px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(meta.code, w / 2, cy + 1);

  // Top badge
  ctx.fillStyle = 'rgba(15,23,42,0.78)';
  ctx.fillRect(36, 36, 250, 44);
  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('ẢNH MINH HỌA MẪU', 54, 58);

  // Main title above watermark bar
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 36px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(title, w / 2, 415);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '22px system-ui, sans-serif';
  ctx.fillText(subtitle, w / 2, 458);

  // Bottom field watermark strip matching ThủyLộ GIS format
  ctx.fillStyle = 'rgba(2,6,23,0.88)';
  ctx.fillRect(0, h - 178, w, 178);
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, h - 178, w, 5);

  const effMeridian = getEffectiveCentralMeridian(centralMeridian, zone);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 24px system-ui, sans-serif';
  ctx.fillText(`ThủyLộ GIS · ${point.name} (${meta.shortLabel})`, 36, h - 134);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '20px "JetBrains Mono", monospace';
  ctx.fillText(
    `VN-2000 (${formatMeridianLabel(effMeridian)} múi ${zone}°): X ${formatCoordVN(point.northing)} | Y ${formatCoordVN(point.easting)}`,
    36,
    h - 94
  );

  ctx.fillStyle = '#94a3b8';
  ctx.font = '19px "JetBrains Mono", monospace';
  ctx.fillText(
    `WGS-84: ${point.lat.toFixed(6)}, ${point.lon.toFixed(6)}   ·   ${point.diameter} ${point.material}   ·   Cao độ ${point.elevation?.toFixed(1) ?? '—'} m`,
    36,
    h - 56
  );

  return canvas.toDataURL('image/jpeg', 0.84);
}

/**
 * Dữ liệu mẫu đầy đủ tính năng tại TP. Phan Thiết, Bình Thuận
 * Bao gồm: cả 9 loại nút, cả 4 vật liệu ống, nhiều đường kính & lớp phủ hạ tầng,
 * cao độ trắc dọc (có đỉnh VXK & đáy VXC), 2 tuyến nhánh, 1 lớp tham chiếu GeoJSON và 2 ảnh mẫu đóng dấu tọa độ.
 */
export function createSamplePhanThietProject(): SurveyProject {
  const province = getProvinceById('binh-thuan');
  const zone: 3 | 6 = 3;
  const now = Date.now();

  const seeds: SeedWaypoint[] = [
    { lat: 10.92895, lon: 108.1001, name: 'C1', nodeType: 'dau_noi', diameter: 'D200', material: 'Gang', surface: '', elevation: 6.4, note: 'Đấu nối từ khu vực Tháp Nước Phan Thiết' },
    { lat: 10.92815, lon: 108.1005, name: 'C2', nodeType: 'van_chan', diameter: 'D200', material: 'HDPE', surface: 'via_he', elevation: 5.7, note: 'Van chặn DN200 kèm hố van đường Nguyễn Tất Thành' },
    { lat: 10.9275, lon: 108.10072, name: 'C3', nodeType: 'normal', diameter: 'D200', material: 'HDPE', surface: 'via_he', elevation: 5.2, note: 'Cọc tuyến thẳng dọc vỉa hè phía Đông' },
    { lat: 10.92695, lon: 108.10088, name: 'C4', nodeType: 'giao_cat', diameter: 'D200', material: 'Thép', surface: 'da_dam', elevation: 4.8, note: 'Ống lồng thép giao cắt tuyến thoát nước mưa D600' },
    { lat: 10.9262, lon: 108.10105, name: 'C5', nodeType: 'tru_cuu_hoa', diameter: 'D160', material: 'HDPE', surface: 'via_he', elevation: 5.4, note: 'Trụ cứu hỏa đầu Bắc Cầu Trần Hưng Đạo' },
    { lat: 10.92578, lon: 108.10108, name: 'C6', nodeType: 'cut_goc', diameter: 'D160', material: 'HDPE', surface: 'via_he', elevation: 6.3, note: 'Cút 90° giảm cỡ D200/D160, rẽ theo bờ kè sông Cà Ty' },
    { lat: 10.92522, lon: 108.09988, name: 'C7', nodeType: 'van_xa_khi', diameter: 'D160', material: 'HDPE', surface: 'hanh_lang', elevation: 8.4, note: 'Đỉnh cao cục bộ trên biểu đồ trắc dọc — bố trí van xả khí kép' },
    { lat: 10.92465, lon: 108.09875, name: 'C8', nodeType: 'ho_dong_ho', diameter: 'D110', material: 'uPVC', surface: 'be_tong', elevation: 4.6, note: 'Hố đồng hồ tổng khu dân cư ven sông' },
    { lat: 10.92425, lon: 108.09815, name: 'C9', nodeType: 'van_xa_can', diameter: 'D110', material: 'uPVC', surface: 'be_tong', elevation: 2.6, note: 'Đáy trũng cục bộ trên trắc dọc — lắp van xả cặn' },
    { lat: 10.92395, lon: 108.09755, name: 'C10', nodeType: 'normal', diameter: 'D90', material: 'uPVC', surface: 'dat', elevation: 3.4, note: 'Cuối tuyến chính gần Cầu Lê Hồng Phong' },
  ];

  const points: SurveyPoint[] = seeds.map((s, idx) => {
    const vn = wgs84ToVN2000(s.lat, s.lon, province.centralMeridian, zone);
    return {
      id: `sample_pt_${idx + 1}`,
      order: idx + 1,
      name: s.name,
      nodeType: s.nodeType,
      lat: s.lat,
      lon: s.lon,
      northing: vn.northing,
      easting: vn.easting,
      elevation: s.elevation,
      accuracy: 2.4,
      diameter: s.diameter,
      material: s.material,
      surface: s.surface,
      note: s.note,
      timestamp: now - (seeds.length - idx) * 60000,
      source: 'crosshair',
    };
  });

  const makeBend = (lat: number, lon: number) => {
    const vn = wgs84ToVN2000(lat, lon, province.centralMeridian, zone);
    return { lat, lon, northing: vn.northing, easting: vn.easting };
  };

  // Các nút thuộc 2 nhánh khu dân cư (gộp chung vào tập nút thống nhất)
  const extraSeeds: SeedWaypoint[] = [
    { lat: 10.92832, lon: 108.10142, name: 'N1-1', nodeType: 'normal', diameter: 'D90', material: 'HDPE', surface: 'hanh_lang', elevation: 5.1, note: 'Đi qua hành lang kỹ thuật phía Đông' },
    { lat: 10.92845, lon: 108.10225, name: 'N1-2', nodeType: 'ho_dong_ho', diameter: 'D63', material: 'HDPE', surface: 'be_tong', elevation: 4.5, note: 'Đồng hồ nhánh khu dân cư phía Đông' },
    { lat: 10.92528, lon: 108.09835, name: 'N2-1', nodeType: 'normal', diameter: 'D63', material: 'HDPE', surface: 'be_tong', elevation: 4.3, note: 'Hẻm dân cư ven bờ sông' },
    { lat: 10.92572, lon: 108.09785, name: 'N2-2', nodeType: 'ho_dong_ho', diameter: 'D50', material: 'HDPE', surface: 'dat', elevation: 3.9, note: 'Cuối nhánh hộ tiêu thụ' },
  ];

  const extraPoints: SurveyPoint[] = extraSeeds.map((s, idx) => {
    const vn = wgs84ToVN2000(s.lat, s.lon, province.centralMeridian, zone);
    return {
      id: `sample_extra_${idx + 1}`,
      order: points.length + idx + 1,
      name: s.name,
      nodeType: s.nodeType,
      lat: s.lat,
      lon: s.lon,
      northing: vn.northing,
      easting: vn.easting,
      elevation: s.elevation,
      accuracy: 2.7,
      diameter: s.diameter,
      material: s.material,
      surface: s.surface,
      note: s.note,
      timestamp: now - (extraSeeds.length - idx) * 25000,
      source: 'crosshair',
    };
  });

  const allPoints: SurveyPoint[] = [...points, ...extraPoints];

  // Các đoạn ống nối nút (có minh họa đoạn ống có điểm uốn cong bám theo bờ kè & hẻm)
  const pipeLinks = [
    ...points.slice(1).map((toPt, idx) => {
      const fromPt = points[idx];
      const waypoints =
        fromPt.id === 'sample_pt_6' && toPt.id === 'sample_pt_7'
          ? [makeBend(10.92556, 108.10052), makeBend(10.92538, 108.10018)]
          : undefined;
      return {
        id: `sample_link_main_${idx + 1}`,
        fromPointId: fromPt.id,
        toPointId: toPt.id,
        waypoints,
        diameter: toPt.diameter,
        material: toPt.material,
        surface: toPt.surface,
        createdAt: now - (points.length - idx) * 50000,
        updatedAt: now,
      };
    }),
    // Nhánh 1 rẽ từ van chặn C2 -> N1-1 -> N1-2
    {
      id: 'sample_link_b1_1',
      fromPointId: 'sample_pt_2',
      toPointId: 'sample_extra_1',
      name: 'Nhánh 1 (C2)',
      diameter: 'D90' as PipeDiameter,
      material: 'HDPE' as PipeMaterial,
      surface: 'hanh_lang',
      createdAt: now - 35000,
      updatedAt: now,
    },
    {
      id: 'sample_link_b1_2',
      fromPointId: 'sample_extra_1',
      toPointId: 'sample_extra_2',
      name: 'Nhánh 1 (C2)',
      diameter: 'D63' as PipeDiameter,
      material: 'HDPE' as PipeMaterial,
      surface: 'be_tong',
      createdAt: now - 30000,
      updatedAt: now,
    },
    // Nhánh 2 rẽ từ hố đồng hồ C8 -> N2-1 (có 1 điểm uốn) -> N2-2
    {
      id: 'sample_link_b2_1',
      fromPointId: 'sample_pt_8',
      toPointId: 'sample_extra_3',
      name: 'Nhánh 2 (C8)',
      waypoints: [makeBend(10.92498, 108.09862)],
      diameter: 'D63' as PipeDiameter,
      material: 'HDPE' as PipeMaterial,
      surface: 'be_tong',
      createdAt: now - 25000,
      updatedAt: now,
    },
    {
      id: 'sample_link_b2_2',
      fromPointId: 'sample_extra_3',
      toPointId: 'sample_extra_4',
      name: 'Nhánh 2 (C8)',
      diameter: 'D50' as PipeDiameter,
      material: 'HDPE' as PipeMaterial,
      surface: 'dat',
      createdAt: now - 20000,
      updatedAt: now,
    },
  ];

  // Lớp tham chiếu GeoJSON minh họa (ranh quy hoạch + tuyến hiện hữu + mốc tham chiếu)
  const refFeatures: ReferenceFeature[] = [
    {
      name: 'Ranh khu quy hoạch mẫu',
      geometryType: 'Polygon',
      coordinates: [
        [10.9277, 108.1016],
        [10.9277, 108.1029],
        [10.9265, 108.1029],
        [10.9265, 108.1016],
        [10.9277, 108.1016],
      ],
    },
    {
      name: 'Tuyến ống hiện hữu D300',
      geometryType: 'LineString',
      coordinates: [
        [10.92935, 108.0992],
        [10.92895, 108.1001],
        [10.92865, 108.1015],
      ],
    },
    {
      name: 'Mốc chuẩn khảo sát mẫu',
      geometryType: 'Point',
      coordinates: [[10.9271, 108.10225]],
    },
  ];

  const refLayer: ReferenceLayer = {
    id: 'sample_ref_layer_1',
    name: 'Lớp tham chiếu mẫu (Khu QH & D300)',
    format: 'geojson',
    color: '#F59E0B',
    visible: true,
    features: refFeatures,
    bounds: {
      north: 10.92935,
      south: 10.9265,
      east: 108.1029,
      west: 108.0992,
    },
    createdAt: now,
  };

  return {
    id: `proj_sample_phanthiet_${now}`,
    name: 'Mạng lưới mẫu đầy đủ (Phan Thiết)',
    investor: 'Dữ liệu mẫu hướng dẫn',
    notes: 'Gồm đủ 9 loại nút, 4 vật liệu ống, ống nối có điểm uốn cong tự tính chiều dài, lớp tham chiếu GeoJSON và 2 ảnh đóng dấu tọa độ.',
    provinceId: 'binh-thuan',
    zone,
    points: allPoints,
    branches: [],
    standalonePoints: [],
    pipeLinks,
    unifiedGraph: true,
    referenceLayers: [refLayer],
    createdAt: now,
    updatedAt: now,
    isSample: true,
  };
}

export function createSampleDemoBundle(): { project: SurveyProject; photos: GeoPhoto[] } {
  const project = createSamplePhanThietProject();
  const province = getProvinceById(project.provinceId);
  const now = project.createdAt;
  const photos: GeoPhoto[] = [];

  const targetDefs: Array<{ pointIdx: number; title: string; subtitle: string; note: string }> = [
    {
      pointIdx: 1,
      title: 'Hố van chặn DN200',
      subtitle: 'Minh họa vị trí rẽ Nhánh 1 dọc Nguyễn Tất Thành',
      note: 'Ảnh mẫu đóng dấu tọa độ VN-2000 tại van chặn C2',
    },
    {
      pointIdx: 4,
      title: 'Trụ cứu hỏa DN160',
      subtitle: 'Minh họa nút trụ cứu hỏa đầu Bắc Cầu Trần Hưng Đạo',
      note: 'Ảnh mẫu đóng dấu tọa độ VN-2000 tại trụ cứu hỏa C5',
    },
  ];

  for (const def of targetDefs) {
    const pt = project.points[def.pointIdx];
    if (!pt) continue;
    const meta = getNodeMeta(pt.nodeType);
    const dataUrl = buildWatermarkedSamplePhotoDataUrl(
      def.title,
      def.subtitle,
      meta.color,
      pt,
      province.centralMeridian,
      project.zone
    );
    if (!dataUrl) continue;
    photos.push({
      id: `sample_photo_${def.pointIdx}_${now}`,
      projectId: project.id,
      pointId: pt.id,
      pointName: pt.name,
      nodeLabel: meta.label,
      dataUrl,
      note: def.note,
      lat: pt.lat,
      lon: pt.lon,
      northing: pt.northing,
      easting: pt.easting,
      centralMeridian: province.centralMeridian,
      zone: project.zone,
      diameter: pt.diameter,
      material: pt.material,
      surface: pt.surface,
      createdAt: now - (def.pointIdx === 1 ? 40000 : 15000),
    });
  }

  return { project, photos };
}
