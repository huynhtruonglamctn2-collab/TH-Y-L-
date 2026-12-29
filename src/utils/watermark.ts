import { PipeDiameter, PipeMaterial, ProjectionZone, SurfaceType } from '../types/survey';
import { formatCoordVN, formatLatLon, formatMeridianLabel } from './vn2000';

export type AnnotationTool = 'arrow' | 'circle' | 'pen';

export interface PhotoAnnotationStroke {
  tool: AnnotationTool;
  color: string;
  /** Normalized coordinates [0..1] relative to image width/height */
  points: { x: number; y: number }[];
}

export interface WatermarkInput {
  imageSource: HTMLImageElement | HTMLCanvasElement;
  projectName: string;
  pointName: string;
  nodeLabel: string;
  provinceName: string;
  centralMeridian: number;
  zone: ProjectionZone;
  northing: number;
  easting: number;
  lat: number;
  lon: number;
  diameter?: PipeDiameter;
  material?: PipeMaterial;
  surface?: SurfaceType;
  isStandalone?: boolean;
  note: string;
  timestamp: number;
  annotations?: PhotoAnnotationStroke[];
}

export function drawPhotoAnnotations(
  ctx: CanvasRenderingContext2D,
  annotations: PhotoAnnotationStroke[],
  width: number,
  height: number
): void {
  if (!annotations || annotations.length === 0) return;
  const lineW = Math.max(3, Math.round(Math.min(width, height) * 0.0075));

  for (const stroke of annotations) {
    if (!stroke.points || stroke.points.length < 2) continue;
    ctx.save();
    ctx.strokeStyle = stroke.color;
    ctx.fillStyle = stroke.color;
    ctx.lineWidth = lineW;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.shadowColor = 'rgba(15, 23, 42, 0.55)';
    ctx.shadowBlur = Math.max(3, lineW * 0.9);

    if (stroke.tool === 'pen') {
      ctx.beginPath();
      stroke.points.forEach((p, idx) => {
        const px = p.x * width;
        const py = p.y * height;
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
    } else if (stroke.tool === 'circle') {
      const a = stroke.points[0];
      const b = stroke.points[stroke.points.length - 1];
      const cx = ((a.x + b.x) / 2) * width;
      const cy = ((a.y + b.y) / 2) * height;
      const rx = Math.max(4, Math.abs(b.x - a.x) * width * 0.5);
      const ry = Math.max(4, Math.abs(b.y - a.y) * height * 0.5);
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (stroke.tool === 'arrow') {
      const a = stroke.points[0];
      const b = stroke.points[stroke.points.length - 1];
      const x1 = a.x * width;
      const y1 = a.y * height;
      const x2 = b.x * width;
      const y2 = b.y * height;
      const angle = Math.atan2(y2 - y1, x2 - x1);
      const headLen = Math.max(lineW * 3.4, Math.min(width, height) * 0.032);

      // Shaft
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      // Arrowhead
      ctx.beginPath();
      ctx.moveTo(x2, y2);
      ctx.lineTo(
        x2 - headLen * Math.cos(angle - Math.PI / 6),
        y2 - headLen * Math.sin(angle - Math.PI / 6)
      );
      ctx.lineTo(
        x2 - headLen * Math.cos(angle + Math.PI / 6),
        y2 - headLen * Math.sin(angle + Math.PI / 6)
      );
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
}

function formatDateTimeVN(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export function renderWatermarkedPhoto(input: WatermarkInput): string {
  const maxDim = 1440;
  const imgEl = input.imageSource as HTMLImageElement;
  const srcW = (typeof imgEl.naturalWidth === 'number' && imgEl.naturalWidth > 0
    ? imgEl.naturalWidth
    : input.imageSource.width) || 1280;
  const srcH = (typeof imgEl.naturalHeight === 'number' && imgEl.naturalHeight > 0
    ? imgEl.naturalHeight
    : input.imageSource.height) || 960;
  const maxSide = Math.max(srcW, srcH);
  const scale = maxSide > maxDim ? maxDim / maxSide : 1;
  const width = Math.max(1, Math.round(srcW * scale));
  const height = Math.max(1, Math.round(srcH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // Draw original photo
  ctx.drawImage(input.imageSource, 0, 0, width, height);

  // Draw optional user field annotations (arrows, circles, freehand)
  if (input.annotations && input.annotations.length > 0) {
    drawPhotoAnnotations(ctx, input.annotations, width, height);
  }

  // Measure proportional font size
  const baseFont = Math.max(15, Math.round(width * 0.022));
  const pad = Math.round(baseFont * 1.1);
  const lineH = Math.round(baseFont * 1.38);

  const lines: string[] = [
    `Dự án: ${input.projectName}`,
    `${input.isStandalone ? 'Nút độc lập' : 'Điểm/Nút'}: ${input.pointName} — ${input.nodeLabel}`,
    `VN-2000 (${input.provinceName} · KT ${formatMeridianLabel(input.centralMeridian)} · Múi ${input.zone}°): X = ${formatCoordVN(input.northing, 2)} | Y = ${formatCoordVN(input.easting, 2)}`,
    `WGS-84: ${formatLatLon(input.lat, 6)}, ${formatLatLon(input.lon, 6)}`,
    `Thời gian: ${formatDateTimeVN(input.timestamp)}`,
  ];

  if (input.note.trim()) {
    lines.push(`Ghi chú: ${input.note.trim()}`);
  }

  const boxHeight = lines.length * lineH + pad * 1.5;
  const grad = ctx.createLinearGradient(0, height - boxHeight - 28, 0, height);
  grad.addColorStop(0, 'rgba(15, 23, 42, 0)');
  grad.addColorStop(0.28, 'rgba(15, 23, 42, 0.72)');
  grad.addColorStop(1, 'rgba(15, 23, 42, 0.92)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, height - boxHeight - 28, width, boxHeight + 28);

  // Subtle top bar accent inside stamp area
  ctx.fillStyle = '#0EA5E9';
  ctx.fillRect(pad, height - boxHeight + pad * 0.35, 4, lines.length * lineH - 6);

  // Top-right mini tag
  ctx.font = `600 ${Math.round(baseFont * 0.82)}px "Plus Jakarta Sans", sans-serif`;
  const brandText = 'THỦYLỘ GIS';
  const brandW = ctx.measureText(brandText).width;
  ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
  ctx.fillRect(width - brandW - pad * 1.6, pad * 0.65, brandW + pad, Math.round(baseFont * 1.55));
  ctx.fillStyle = '#38BDF8';
  ctx.textBaseline = 'middle';
  ctx.fillText(brandText, width - brandW - pad * 1.1, pad * 0.65 + Math.round(baseFont * 0.78));

  // Draw watermark metadata text lines
  ctx.textBaseline = 'top';
  lines.forEach((line, idx) => {
    const isTitle = idx === 0 || idx === 1;
    const isCoord = idx === 2 || idx === 3;
    ctx.font = `${isTitle ? '700' : '500'} ${isTitle ? Math.round(baseFont * 1.08) : baseFont}px ${
      isCoord ? '"JetBrains Mono", monospace' : '"Plus Jakarta Sans", sans-serif'
    }`;
    ctx.fillStyle = idx === 2 ? '#7DD3FC' : idx === 0 ? '#FFFFFF' : '#E2E8F0';
    ctx.fillText(line, pad + 14, height - boxHeight + pad * 0.35 + idx * lineH, width - pad * 2.4);
  });

  return canvas.toDataURL('image/jpeg', 0.86);
}

export function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

function loadImageFromDataUrl(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = dataUrl;
  });
}

/**
 * Đóng dấu lại dải chân chữ watermark (tên cọc, loại nút) trên ảnh JPEG đã chụp
 * mà không cần lưu thêm ảnh gốc và không làm thay đổi định dạng xuất/nhập.
 */
export async function reStampWatermarkedPhotoDataUrl(
  existingDataUrl: string,
  input: Omit<WatermarkInput, 'imageSource'>
): Promise<string> {
  const img = await loadImageFromDataUrl(existingDataUrl);
  const width = img.naturalWidth || img.width || 1280;
  const height = img.naturalHeight || img.height || 960;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return existingDataUrl;

  ctx.drawImage(img, 0, 0, width, height);

  const baseFont = Math.max(15, Math.round(width * 0.022));
  const pad = Math.round(baseFont * 1.1);
  const lineH = Math.round(baseFont * 1.38);

  const lines: string[] = [
    `Dự án: ${input.projectName}`,
    `${input.isStandalone ? 'Nút độc lập' : 'Điểm/Nút'}: ${input.pointName} — ${input.nodeLabel}`,
    `VN-2000 (${input.provinceName} · KT ${formatMeridianLabel(input.centralMeridian)} · Múi ${input.zone}°): X = ${formatCoordVN(input.northing, 2)} | Y = ${formatCoordVN(input.easting, 2)}`,
    `WGS-84: ${formatLatLon(input.lat, 6)}, ${formatLatLon(input.lon, 6)}`,
    `Thời gian: ${formatDateTimeVN(input.timestamp)}`,
  ];

  if (input.note.trim()) {
    lines.push(`Ghi chú: ${input.note.trim()}`);
  }

  const boxHeight = lines.length * lineH + pad * 1.5;

  // Solid opaque dark slate band over the exact old text area + smooth top feather so old text never ghosts through
  const featherH = 32;
  const solidTop = Math.max(0, height - boxHeight - 4);
  const gradTop = Math.max(0, solidTop - featherH);
  const feather = ctx.createLinearGradient(0, gradTop, 0, solidTop);
  feather.addColorStop(0, 'rgba(15, 23, 42, 0)');
  feather.addColorStop(1, 'rgba(15, 23, 42, 0.96)');
  ctx.fillStyle = feather;
  ctx.fillRect(0, gradTop, width, solidTop - gradTop);

  ctx.fillStyle = 'rgba(15, 23, 42, 0.96)';
  ctx.fillRect(0, solidTop, width, height - solidTop);

  // Accent bar
  ctx.fillStyle = '#0EA5E9';
  ctx.fillRect(pad, height - boxHeight + pad * 0.35, 4, lines.length * lineH - 6);

  // Fresh watermark text lines
  ctx.textBaseline = 'top';
  lines.forEach((line, idx) => {
    const isTitle = idx === 0 || idx === 1;
    const isCoord = idx === 2 || idx === 3;
    ctx.font = `${isTitle ? '700' : '500'} ${isTitle ? Math.round(baseFont * 1.08) : baseFont}px ${
      isCoord ? '"JetBrains Mono", monospace' : '"Plus Jakarta Sans", sans-serif'
    }`;
    ctx.fillStyle = idx === 2 ? '#7DD3FC' : idx === 0 ? '#FFFFFF' : '#E2E8F0';
    ctx.fillText(line, pad + 14, height - boxHeight + pad * 0.35 + idx * lineH, width - pad * 2.4);
  });

  return canvas.toDataURL('image/jpeg', 0.88);
}

/** Tạo ảnh minh họa trường hợp thiết bị không có camera (để test watermark ngay trên máy tính) */
export function createSampleFieldCanvas(pointName: string, note: string): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 1280;
  c.height = 960;
  const ctx = c.getContext('2d');
  if (!ctx) return c;

  // Sky & asphalt field backdrop simulation
  const sky = ctx.createLinearGradient(0, 0, 0, 420);
  sky.addColorStop(0, '#1e3a5f');
  sky.addColorStop(1, '#7aa4cc');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 1280, 420);

  const road = ctx.createLinearGradient(0, 420, 0, 960);
  road.addColorStop(0, '#475569');
  road.addColorStop(1, '#1e293b');
  ctx.fillStyle = road;
  ctx.fillRect(0, 420, 1280, 540);

  // Perspective curb lines
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(480, 420);
  ctx.lineTo(60, 960);
  ctx.moveTo(800, 420);
  ctx.lineTo(1220, 960);
  ctx.stroke();

  // Proposed pipeline spray paint line
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 10;
  ctx.setLineDash([28, 18]);
  ctx.beginPath();
  ctx.moveTo(640, 430);
  ctx.lineTo(640, 860);
  ctx.stroke();
  ctx.setLineDash([]);

  // Survey stake marker
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(628, 560, 24, 96);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 30px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`ẢNH MẪU HIỆN TRƯỜNG · ${pointName}`, 640, 210);
  if (note) {
    ctx.font = '500 22px "Plus Jakarta Sans", sans-serif';
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText(note, 640, 255);
  }
  ctx.textAlign = 'left';
  return c;
}
