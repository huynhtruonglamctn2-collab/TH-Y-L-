export type ProjectionZone = 3 | 6;

export type BasemapType =
  | 'hybrid'
  | 'hybrid_carto'
  | 'wayback'
  | 'satellite'
  | 'carto'
  | 'street'
  | 'mapbox_hybrid'
  | 'mapbox_satellite';

export interface BasemapMeta {
  id: BasemapType;
  label: string;
  shortLabel: string;
  provider: 'free' | 'mapbox';
  description: string;
  recommended?: boolean;
}

export const BASEMAP_META_LIST: BasemapMeta[] = [
  {
    id: 'mapbox_hybrid',
    label: 'Mapbox Hỗn hợp',
    shortLabel: 'MB HH',
    provider: 'mapbox',
    description: 'GL JS · 1 phiên/12h · tên đường VN',
    recommended: true,
  },
  {
    id: 'mapbox_satellite',
    label: 'Mapbox Vệ tinh',
    shortLabel: 'MB VT',
    provider: 'mapbox',
    description: 'GL JS · ảnh Maxar/Airbus mượt',
    recommended: true,
  },
  {
    id: 'hybrid_carto',
    label: 'Vệ tinh + Carto',
    shortLabel: 'VT + Carto',
    provider: 'free',
    description: 'Ảnh Esri + nhãn OSM rõ nét',
  },
  {
    id: 'wayback',
    label: 'Esri Wayback',
    shortLabel: 'Wayback',
    provider: 'free',
    description: 'Chọn năm chụp ảnh vệ tinh',
  },
  {
    id: 'hybrid',
    label: 'Esri Hỗn hợp',
    shortLabel: 'Esri HH',
    provider: 'free',
    description: 'Ảnh vệ tinh + đường ArcGIS',
  },
  {
    id: 'satellite',
    label: 'Esri Vệ tinh',
    shortLabel: 'Vệ tinh',
    provider: 'free',
    description: 'Ảnh vệ tinh thuần không nhãn',
  },
  {
    id: 'carto',
    label: 'Đường phố Carto',
    shortLabel: 'Carto',
    provider: 'free',
    description: 'Bản đồ đường phố sắc nét',
  },
  {
    id: 'street',
    label: 'Đường phố OSM',
    shortLabel: 'OSM',
    provider: 'free',
    description: 'OpenStreetMap cộng đồng',
  },
];

export function isMapboxBasemap(type: BasemapType): boolean {
  return type === 'mapbox_hybrid' || type === 'mapbox_satellite';
}

export type SurveyMode = 'crosshair' | 'auto';

export const STANDALONE_ROUTE_ID = '__standalone__' as const;

export type RecordingState = 'idle' | 'recording' | 'paused';

export type BuiltInNodeType =
  | 'normal'
  | 'dau_noi'
  | 'dau_tam'
  | 'van_chan'
  | 'van_xa_khi'
  | 'van_xa_can'
  | 'tru_cuu_hoa'
  | 'ho_dong_ho'
  | 'cut_goc'
  | 'giao_cat';

export type NodeType = string;

export type NodeShape =
  | 'circle'
  | 'square'
  | 'diamond'
  | 'triangle'
  | 'triangle_down'
  | 'pentagon'
  | 'hexagon'
  | 'star'
  | 'cross'
  | 'ring'
  | 'pin'
  | 'bowtie'
  | 'temp_tiein'
  | 'flowmeter';

export type PipeDiameter =
  | ''
  | 'D20'
  | 'D25'
  | 'D32'
  | 'D40'
  | 'D50'
  | 'D63'
  | 'D75'
  | 'D90'
  | 'D100'
  | 'D110'
  | 'D125'
  | 'D140'
  | 'D160'
  | 'D180'
  | 'D200'
  | 'D225'
  | 'D250'
  | 'D280'
  | 'D300'
  | 'D315'
  | 'D355'
  | 'D400'
  | 'D450'
  | 'D500'
  | 'D560'
  | 'D630';

export interface PipeDiameterMeta {
  diameter: Exclude<PipeDiameter, ''>;
  pnLabel: string;
  innerDiameterMm: number;
  aci: number;
  aciLabel: string;
  color: string;
}

export type PipeMaterial = '' | 'HDPE' | 'uPVC' | 'Gang' | 'Thép';

export type SurfaceType = string;

export interface NodeMeta {
  type: NodeType;
  label: string;
  shortLabel: string;
  code: string;
  color: string;
  shape: NodeShape;
  dxfColor: number;
  isCustom?: boolean;
}

export interface SurfaceMeta {
  type: SurfaceType;
  label: string;
  shortLabel: string;
  color: string;
  kmlColor: string;
}

export interface ProvinceZone {
  id: string;
  name: string;
  region: 'Bắc' | 'Trung' | 'Nam';
  centralMeridian: number;
  epsg3Deg?: number;
  defaultLat: number;
  defaultLon: number;
}

export interface PipeAttributes {
  diameter: PipeDiameter;
  material: PipeMaterial;
  surface: SurfaceType;
  burialDepth?: number; // Độ sâu chôn ống (m)
}

export interface PipeBendVertex {
  lat: number;
  lon: number;
  northing: number; // VN-2000 X (Bắc)
  easting: number; // VN-2000 Y (Đông)
}

export interface PipeSegmentTarget {
  routeId: 'main' | string;
  routeLabel: string;
  fromPoint: SurveyPoint;
  toPoint: SurveyPoint;
  lengthMeters: number;
  /** Set when editing a pipe link (SurveyPipeLink) */
  linkId?: string;
  /** Number of intermediate bend vertices on this pipe */
  bendCount?: number;
  /** Stable key used to attach photos & videos to this pipe */
  pipeKey: string;
}

/** Đoạn ống nối giữa 2 nút/cọc bất kỳ, có thể đi qua các điểm uốn trung gian */
export interface SurveyPipeLink {
  id: string;
  fromPointId: string;
  toPointId: string;
  /** Các điểm uốn trung gian trước khi đấu vào nút đích */
  waypoints?: PipeBendVertex[];
  name?: string;
  diameter: PipeDiameter;
  material: PipeMaterial;
  surface: SurfaceType;
  burialDepth?: number;
  note?: string;
  color?: string;
  createdAt: number;
  updatedAt: number;
}

export type PipeMediaKind = 'image' | 'video';

/** Ảnh hoặc video đính kèm vào đoạn ống hoặc ống nối 2 nút */
export interface PipeMediaItem {
  id: string;
  projectId: string;
  /** `seg:${routeId}:${toPointId}` cho đoạn trên tuyến hoặc `link:${linkId}` cho ống nối 2 nút */
  pipeKey: string;
  pipeLabel: string;
  kind: PipeMediaKind;
  mimeType: string;
  fileName: string;
  blob?: Blob;
  dataUrl?: string;
  thumbnailUrl?: string;
  durationSec?: number;
  sizeBytes: number;
  note: string;
  createdAt: number;
}

export interface SurveyPoint {
  id: string;
  order: number;
  name: string;
  nodeType: NodeType;
  lat: number;
  lon: number;
  northing: number; // VN-2000 X (Bắc)
  easting: number; // VN-2000 Y (Đông)
  elevation?: number;
  accuracy?: number; // meters
  diameter: PipeDiameter;
  material: PipeMaterial;
  surface: SurfaceType;
  burialDepth?: number; // Độ sâu chôn ống (m)
  offsetRef?: string; // Định vị / khoảng cách tới mép đường, tường nhà...
  note: string;
  timestamp: number;
  source: 'crosshair' | 'auto_gps' | 'sim_gps' | 'manual_node';
}

export interface GeoPhoto {
  id: string;
  projectId: string;
  pointId: string;
  pointName: string;
  nodeLabel: string;
  dataUrl: string; // JPEG watermarked
  note: string;
  lat: number;
  lon: number;
  northing: number;
  easting: number;
  centralMeridian: number;
  zone: ProjectionZone;
  diameter: PipeDiameter;
  material: PipeMaterial;
  surface: SurfaceType;
  createdAt: number;
}

export interface MapBounds {
  north: number;
  south: number;
  east: number;
  west: number;
}

export interface SurveyBranch {
  id: string;
  name: string;
  parentPointId?: string; // ID of main-route node where this branch splits off
  color: string;
  points: SurveyPoint[];
  createdAt: number;
  updatedAt: number;
}

export type ReferenceGeometryType = 'LineString' | 'Polygon' | 'Point';

export interface ReferenceFeature {
  name?: string;
  geometryType: ReferenceGeometryType;
  /** [lat, lon] pairs for LineString/Polygon ring, or single [lat, lon] for Point */
  coordinates: [number, number][];
  /** Màu gốc của đối tượng/layer trong file DXF (hex) */
  color?: string;
  /** Tên layer CAD gốc trong DXF */
  layerName?: string;
  /** Đánh dấu điểm nhãn chữ (TEXT/MTEXT) từ DXF */
  isTextLabel?: boolean;
}

export interface ReferenceSubLayerMeta {
  name: string;
  color: string;
  count: number;
  /** True nếu layer đang bị tắt (OFF) hoặc đóng băng (FROZEN) trong file CAD gốc */
  defaultOff?: boolean;
  /** True nếu layer chưa được chọn lúc nạp và quá nặng vượt ngân sách bộ nhớ nên chưa nạp sẵn nét */
  omittedFromCache?: boolean;
}

export interface ReferenceLayer {
  id: string;
  name: string;
  format: 'kml' | 'kmz' | 'geojson' | 'dxf';
  color: string;
  /** Khi true (DXF), hiển thị màu CAD gốc từng layer; khi false, dùng 1 màu thống nhất `color` */
  useOriginalColors?: boolean;
  /** Độ mờ hiển thị 0.2 - 1.0 */
  opacity?: number;
  /** Độ dày nét vẽ 1 - 4 */
  lineWeight?: number;
  /** Danh sách layer con trong DXF (nếu có) */
  subLayers?: ReferenceSubLayerMeta[];
  /** Các layer con đang bị ẩn */
  hiddenSubLayers?: string[];
  visible: boolean;
  features: ReferenceFeature[];
  bounds: MapBounds;
  createdAt: number;
}

export interface SurveyProject {
  id: string;
  name: string;
  investor?: string;
  notes: string;
  provinceId: string;
  zone: ProjectionZone;
  points: SurveyPoint[];
  branches?: SurveyBranch[];
  standalonePoints?: SurveyPoint[];
  /** Các đoạn ống nối giữa 2 nút (có thể kèm điểm uốn trung gian) */
  pipeLinks?: SurveyPipeLink[];
  /** Đánh dấu dự án đã dùng mô hình Nút – Ống thống nhất (chấm nút trước, vẽ ống sau) */
  unifiedGraph?: boolean;
  referenceLayers?: ReferenceLayer[];
  customNodeTypes?: NodeMeta[];
  createdAt: number;
  updatedAt: number;
  isSample?: boolean;
}

export interface GPSFilterConfig {
  minDistanceMeters: number; // e.g., 5 or 10m
  maxAccuracyMeters: number; // e.g., 15m
  minSpeedMps: number; // stationary drift filter threshold
  rdpToleranceMeters: number; // default RDP epsilon
}

export const NODE_META_LIST: NodeMeta[] = [
  { type: 'normal', label: 'Điểm tuyến (Cọc)', shortLabel: 'Cọc tuyến', code: 'C', color: '#0284C7', shape: 'circle', dxfColor: 5 },
  { type: 'dau_noi', label: 'Điểm đấu nối', shortLabel: 'Đấu nối', code: 'DN', color: '#7C3AED', shape: 'ring', dxfColor: 6 },
  { type: 'dau_tam', label: 'Đấu tạm', shortLabel: 'Đấu tạm', code: 'DT', color: '#D97706', shape: 'temp_tiein', dxfColor: 2 },
  { type: 'van_chan', label: 'Van chặn', shortLabel: 'Van chặn', code: 'VC', color: '#DC2626', shape: 'bowtie', dxfColor: 1 },
  { type: 'van_xa_khi', label: 'Van xả khí', shortLabel: 'Xả khí', code: 'VXK', color: '#0891B2', shape: 'triangle', dxfColor: 4 },
  { type: 'van_xa_can', label: 'Van xả cặn', shortLabel: 'Xả cặn', code: 'VXC', color: '#B45309', shape: 'triangle_down', dxfColor: 30 },
  { type: 'tru_cuu_hoa', label: 'Trụ cứu hỏa', shortLabel: 'Cứu hỏa', code: 'TCH', color: '#E11D48', shape: 'star', dxfColor: 1 },
  { type: 'ho_dong_ho', label: 'Hố đồng hồ', shortLabel: 'Đồng hồ', code: 'DH', color: '#059669', shape: 'flowmeter', dxfColor: 3 },
  { type: 'cut_goc', label: 'Cút / Góc ngoặt', shortLabel: 'Cút/Góc', code: 'G', color: '#EA580C', shape: 'diamond', dxfColor: 30 },
  { type: 'giao_cat', label: 'Giao cắt hạ tầng', shortLabel: 'Giao cắt', code: 'GC', color: '#475569', shape: 'cross', dxfColor: 8 },
];

export const NODE_META_MAP: Record<string, NodeMeta> = NODE_META_LIST.reduce(
  (acc, item) => {
    acc[item.type] = item;
    return acc;
  },
  {} as Record<string, NodeMeta>
);

export const PIPE_DIAMETER_META_LIST: PipeDiameterMeta[] = [
  { diameter: 'D20', pnLabel: 'PN 12.5 bar', innerDiameterMm: 16.4, aci: 21, aciLabel: 'ACI 21', color: '#FF9F7F' },
  { diameter: 'D25', pnLabel: 'PN 12.5 bar', innerDiameterMm: 21.0, aci: 51, aciLabel: 'ACI 51', color: '#FFFF7F' },
  { diameter: 'D32', pnLabel: 'PN 10 bar', innerDiameterMm: 28.0, aci: 40, aciLabel: 'ACI 40', color: '#FFBF00' },
  { diameter: 'D40', pnLabel: 'PN 10 bar', innerDiameterMm: 35.2, aci: 30, aciLabel: 'ACI 30', color: '#FF7F00' },
  { diameter: 'D50', pnLabel: 'PN 10 bar', innerDiameterMm: 44.0, aci: 4, aciLabel: 'ACI 4 (CYAN)', color: '#00FFFF' },
  { diameter: 'D63', pnLabel: 'PN 10 bar', innerDiameterMm: 55.4, aci: 3, aciLabel: 'ACI 3 (GREEN)', color: '#00FF00' },
  { diameter: 'D75', pnLabel: 'PN 10 bar', innerDiameterMm: 66.0, aci: 140, aciLabel: 'ACI 140', color: '#00BFFF' },
  { diameter: 'D90', pnLabel: 'PN 10 bar', innerDiameterMm: 79.2, aci: 200, aciLabel: 'ACI 200', color: '#BF00FF' },
  { diameter: 'D110', pnLabel: 'PN 8 bar', innerDiameterMm: 99.4, aci: 1, aciLabel: 'ACI 1 (RED)', color: '#FF0000' },
  { diameter: 'D125', pnLabel: 'PN 8 bar', innerDiameterMm: 113.0, aci: 42, aciLabel: 'ACI 42', color: '#CC9900' },
  { diameter: 'D160', pnLabel: 'PN 8 bar', innerDiameterMm: 144.6, aci: 6, aciLabel: 'ACI 6 (MAGENTA)', color: '#FF00FF' },
  { diameter: 'D180', pnLabel: 'PN 8 bar', innerDiameterMm: 162.8, aci: 81, aciLabel: 'ACI 81', color: '#9FFF7F' },
  { diameter: 'D200', pnLabel: 'PN 8 bar', innerDiameterMm: 180.8, aci: 52, aciLabel: 'ACI 52', color: '#CCCC00' },
  { diameter: 'D225', pnLabel: 'PN 8 bar', innerDiameterMm: 203.4, aci: 2, aciLabel: 'ACI 2 (YELLOW)', color: '#FFFF00' },
  { diameter: 'D250', pnLabel: 'PN 8 bar', innerDiameterMm: 226.2, aci: 241, aciLabel: 'ACI 241', color: '#FF7F9F' },
  { diameter: 'D280', pnLabel: 'PN 8 bar', innerDiameterMm: 253.2, aci: 33, aciLabel: 'ACI 33', color: '#CC9966' },
  { diameter: 'D315', pnLabel: 'PN 8 bar', innerDiameterMm: 285.0, aci: 5, aciLabel: 'ACI 5 (BLUE)', color: '#0000FF' },
  { diameter: 'D355', pnLabel: 'PN 8 bar', innerDiameterMm: 321.2, aci: 111, aciLabel: 'ACI 111', color: '#7FFFBF' },
  { diameter: 'D400', pnLabel: 'PN 8 bar', innerDiameterMm: 361.8, aci: 73, aciLabel: 'ACI 73', color: '#99CC66' },
  { diameter: 'D450', pnLabel: 'PN 8 bar', innerDiameterMm: 407.0, aci: 45, aciLabel: 'ACI 45', color: '#99864C' },
  { diameter: 'D500', pnLabel: 'PN 8 bar', innerDiameterMm: 452.2, aci: 213, aciLabel: 'ACI 213', color: '#CC66CC' },
  { diameter: 'D560', pnLabel: 'PN 8 bar', innerDiameterMm: 506.6, aci: 20, aciLabel: 'ACI 20', color: '#FF3F00' },
  { diameter: 'D630', pnLabel: 'PN 8 bar', innerDiameterMm: 570.0, aci: 25, aciLabel: 'ACI 25', color: '#99604C' },
];

export const PIPE_DIAMETER_META_MAP: Record<string, PipeDiameterMeta> = PIPE_DIAMETER_META_LIST.reduce(
  (acc, item) => {
    acc[item.diameter] = item;
    return acc;
  },
  {} as Record<string, PipeDiameterMeta>
);

export function getPipeDiameterMeta(diameter?: string): PipeDiameterMeta | undefined {
  if (!diameter) return undefined;
  return PIPE_DIAMETER_META_MAP[diameter.trim()];
}

export function getPipeDiameterColor(diameter?: string): string | undefined {
  return getPipeDiameterMeta(diameter)?.color;
}

export function getPipeDiameterAci(diameter?: string): number | undefined {
  return getPipeDiameterMeta(diameter)?.aci;
}

export const PIPE_DIAMETERS: PipeDiameter[] = PIPE_DIAMETER_META_LIST.map((m) => m.diameter);

export const PIPE_MATERIALS: PipeMaterial[] = ['HDPE', 'uPVC', 'Gang', 'Thép'];

export const SURFACE_META_LIST: SurfaceMeta[] = [
  { type: 'be_tong', label: 'Mặt đường bê tông', shortLabel: 'Bê tông', color: '#F59E0B', kmlColor: 'ff0B9EF5' },
  { type: 'via_he', label: 'Vỉa hè / Gạch lát', shortLabel: 'Vỉa hè', color: '#10B981', kmlColor: 'ff81B910' },
  { type: 'dat', label: 'Đất / Cỏ tự nhiên', shortLabel: 'Đất tự nhiên', color: '#A16207', kmlColor: 'ff0762A1' },
  { type: 'da_dam', label: 'Đường cấp phối / Đá dăm', shortLabel: 'Đá dăm', color: '#64748B', kmlColor: 'ff8B7464' },
  { type: 'hanh_lang', label: 'Hành lang kỹ thuật', shortLabel: 'Hành lang KT', color: '#8B5CF6', kmlColor: 'ffF65C8B' },
];

export const SURFACE_META_MAP: Record<string, SurfaceMeta> = SURFACE_META_LIST.reduce(
  (acc, item) => {
    acc[item.type] = item;
    return acc;
  },
  {} as Record<string, SurfaceMeta>
);
