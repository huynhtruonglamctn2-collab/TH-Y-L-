import { jsPDF } from 'jspdf';
import { renderNodeMarkerSvgString } from '../components/NodeShapeIcon';
import { getProvinceById } from '../data/vnProvinces';
import { smartSaveFile } from './fileSave';
import {
  MapBounds,
  NodeMeta,
  PipeBendVertex,
  ReferenceLayer,
  SurveyBranch,
  SurveyPipeLink,
  SurveyPoint,
  SurveyProject,
  getPipeDiameterColor,
} from '../types/survey';
import {
  computeNetworkQuantitySummary,
  computePipeLinkLength,
  computePolygonAreaMeters2,
  formatArea,
  formatDistance,
  haversineDistance,
} from './geometry';
import { getNodeMeta } from './nodeTypes';
import { formatCoordVN, formatMeridianLabel, wgs84ToVN2000 } from './vn2000';

export interface MapViewportCapture {
  width: number;
  height: number;
  bounds: MapBounds;
  zoom: number;
  bearing: number;
  /** Data URL of the captured basemap (Leaflet tiles / locked snapshot / Mapbox GL canvas) */
  basemapDataUrl: string | null;
  /** True when basemapDataUrl already contains Mapbox GL vector layers (DXF + pipes) */
  basemapIncludesVectorLayers: boolean;
  /** True if the user currently hid the basemap for pure DXF/CAD mode */
  basemapHidden: boolean;
  /** Exact screen coordinate projection (0..width, 0..height) for any WGS-84 coordinate */
  project: (lat: number, lon: number) => { x: number; y: number };
}

export interface ViewportPrintOptions {
  paperSize: 'a4' | 'a3';
  orientation: 'landscape' | 'portrait';
  backgroundMode: 'map' | 'white_cad';
  includeTitleBlock: boolean;
  includeDxf: boolean;
  includeObjects: boolean;
  showPointLabels: boolean;
  showPipeLabels: boolean;
}

export interface ViewportPrintContext {
  capture: MapViewportCapture;
  project: SurveyProject;
  referenceLayers: ReferenceLayer[];
  nodeTypes: NodeMeta[];
  routeColor: string;
  rulerActive?: boolean;
  rulerPoints?: { lat: number; lon: number }[];
}

function loadImageSafe(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function parseHexColor(hex: string): [number, number, number] | null {
  const clean = hex.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    return [
      parseInt(clean[0] + clean[0], 16),
      parseInt(clean[1] + clean[1], 16),
      parseInt(clean[2] + clean[2], 16),
    ];
  }
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }
  return null;
}

/** Darken very bright CAD colors (white, yellow, cyan, lime) when printing on white paper */
function adjustColorForBackground(color: string | undefined, onWhitePaper: boolean, fallback: string): string {
  const raw = (color || fallback).trim();
  if (!onWhitePaper) return raw;
  const rgb = parseHexColor(raw);
  if (!rgb) return raw;
  const [r, g, b] = rgb;
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  if (lum > 0.72) {
    // Pure/near white -> dark slate ink; bright yellow/cyan/lime -> deepened saturated ink
    if (Math.max(r, g, b) - Math.min(r, g, b) < 28) {
      return '#1E293B';
    }
    const factor = 0.52;
    return `rgb(${Math.round(r * factor)}, ${Math.round(g * factor)}, ${Math.round(b * factor)})`;
  }
  return raw;
}

function pickNiceScaleMeters(maxMeters: number): number {
  const steps = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000, 10000, 20000];
  let chosen = steps[0];
  for (const s of steps) {
    if (s <= maxMeters) chosen = s;
  }
  return chosen;
}

function formatScaleLabel(meters: number): string {
  return meters >= 1000 ? `${meters / 1000} km` : `${meters} m`;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawPillLabel(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  cy: number,
  opts: {
    fontSize: number;
    bg: string;
    fg: string;
    border?: string;
    padX?: number;
    padY?: number;
    bold?: boolean;
  }
) {
  ctx.save();
  ctx.font = `${opts.bold ? '700' : '600'} ${opts.fontSize}px "JetBrains Mono", "Plus Jakarta Sans", sans-serif`;
  const metrics = ctx.measureText(text);
  const padX = opts.padX ?? 6;
  const padY = opts.padY ?? 3;
  const w = metrics.width + padX * 2;
  const h = opts.fontSize + padY * 2;
  drawRoundedRect(ctx, cx - w / 2, cy - h / 2, w, h, 4);
  ctx.fillStyle = opts.bg;
  ctx.fill();
  if (opts.border) {
    ctx.strokeStyle = opts.border;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  ctx.fillStyle = opts.fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, cx, cy + 0.5);
  ctx.restore();
}

function formatPipeLabelText(
  diameter?: string,
  material?: string,
  lengthMeters?: number
): string {
  const dm = [diameter, material].filter(Boolean).join(' ');
  const len = typeof lengthMeters === 'number' && lengthMeters > 0 ? formatDistance(lengthMeters) : '';
  return [dm, len].filter(Boolean).join(' · ');
}

function getPaperCanvasSize(paperSize: 'a4' | 'a3', orientation: 'landscape' | 'portrait'): {
  width: number;
  height: number;
} {
  // High-resolution crisp print canvas (~200 DPI for A4, ~175 DPI for A3)
  const shortSide = paperSize === 'a3' ? 2040 : 1654;
  const longSide = paperSize === 'a3' ? 2886 : 2339;
  return orientation === 'landscape'
    ? { width: longSide, height: shortSide }
    : { width: shortSide, height: longSide };
}

function buildAllPointsLookup(project: SurveyProject): Map<string, SurveyPoint> {
  const map = new Map<string, SurveyPoint>();
  for (const pt of project.points) map.set(pt.id, pt);
  for (const br of project.branches || []) {
    for (const pt of br.points) map.set(pt.id, pt);
  }
  for (const pt of project.standalonePoints || []) map.set(pt.id, pt);
  return map;
}

/**
 * Compose a high-resolution print sheet canvas containing the active working viewport:
 * basemap (or white CAD sheet), visible DXF/KML/GeoJSON layers, drawn pipes/bends/nodes/labels,
 * active ruler, scale bar, north arrow, VN-2000 corner coordinates, and engineering title block.
 */
export async function composeViewportPrintCanvas(
  ctxData: ViewportPrintContext,
  options: ViewportPrintOptions
): Promise<HTMLCanvasElement> {
  const { capture, project, referenceLayers, nodeTypes, routeColor, rulerActive, rulerPoints } = ctxData;
  const { width: pageW, height: pageH } = getPaperCanvasSize(options.paperSize, options.orientation);

  const canvas = document.createElement('canvas');
  canvas.width = pageW;
  canvas.height = pageH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const showBasemapImage =
    options.backgroundMode !== 'white_cad' && !capture.basemapHidden && Boolean(capture.basemapDataUrl);
  const isWhiteCad = !showBasemapImage;

  // Outer white paper sheet
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, pageW, pageH);

  const margin = Math.round(Math.min(pageW, pageH) * 0.028);
  const headerH = options.includeTitleBlock ? Math.round(Math.min(pageW, pageH) * 0.068) : 0;
  const footerH = options.includeTitleBlock ? Math.round(Math.min(pageW, pageH) * 0.072) : 0;

  const frameX = margin;
  const frameY = margin;
  const frameW = pageW - margin * 2;
  const frameH = pageH - margin * 2;

  const mapBoxX = frameX + 2;
  const mapBoxY = frameY + headerH + (headerH > 0 ? 6 : 2);
  const mapBoxW = frameW - 4;
  const mapBoxH = frameH - headerH - footerH - (headerH > 0 ? 6 : 2) - (footerH > 0 ? 6 : 2);

  // Outer engineering border
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(frameX, frameY, frameW, frameH);

  const province = getProvinceById(project.provinceId);
  const isUnified = Boolean(project.unifiedGraph);
  const netQty = computeNetworkQuantitySummary(
    project.points,
    project.branches || [],
    project.pipeLinks || [],
    project.standalonePoints || [],
    isUnified
  );
  const totalNodeCount =
    project.points.length +
    (isUnified ? 0 : (project.branches || []).reduce((s, b) => s + b.points.length, 0) + (project.standalonePoints || []).length);
  const totalPipeCount = isUnified
    ? (project.pipeLinks || []).length
    : Math.max(0, project.points.length - 1) +
      (project.branches || []).reduce((s, b) => s + Math.max(0, b.points.length - 1), 0) +
      (project.pipeLinks || []).length;

  // Title Header strip (clean white paper background for crisp ink-saving printing)
  if (options.includeTitleBlock && headerH > 0) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(frameX + 1, frameY + 1, frameW - 2, headerH - 1);
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(frameX, frameY + headerH);
    ctx.lineTo(frameX + frameW, frameY + headerH);
    ctx.stroke();

    const titleSize = Math.round(headerH * 0.34);
    const subSize = Math.round(headerH * 0.21);
    ctx.fillStyle = '#0F172A';
    ctx.font = `700 ${titleSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const titleText = `BẢN VẼ KHẢO SÁT: ${project.name.toUpperCase()}`;
    ctx.fillText(titleText, frameX + 22, frameY + headerH * 0.36, frameW * 0.68);

    ctx.fillStyle = '#475569';
    ctx.font = `500 ${subSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
    const subParts = [
      project.investor ? `CĐT: ${project.investor}` : null,
      `Hệ tọa độ VN-2000 · ${province.name} (${formatMeridianLabel(province.centralMeridian)}, múi ${project.zone}°)`,
    ].filter(Boolean);
    ctx.fillText(subParts.join('  |  '), frameX + 22, frameY + headerH * 0.74, frameW * 0.68);

    // Right stats summary
    const nowStr = new Intl.DateTimeFormat('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date());
    ctx.fillStyle = '#0369A1';
    ctx.font = `700 ${Math.round(headerH * 0.27)}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'right';
    ctx.fillText(
      `L = ${formatDistance(netQty.totalLength)}  ·  ${totalNodeCount} nút  ·  ${totalPipeCount} đoạn ống`,
      frameX + frameW - 22,
      frameY + headerH * 0.36
    );
    ctx.fillStyle = '#475569';
    ctx.font = `500 ${subSize}px "JetBrains Mono", monospace`;
    ctx.fillText(
      `ThủyLộ GIS · In lúc ${nowStr} · ${options.paperSize.toUpperCase()} ${options.orientation === 'landscape' ? 'Ngang' : 'Dọc'}`,
      frameX + frameW - 22,
      frameY + headerH * 0.74
    );
  }

  // Compute exact aspect-preserving mapping from live viewport (0..capture.width, 0..capture.height) to mapBox
  const capW = Math.max(1, capture.width);
  const capH = Math.max(1, capture.height);
  const scale = Math.min(mapBoxW / capW, mapBoxH / capH);
  const drawW = capW * scale;
  const drawH = capH * scale;
  const offsetX = mapBoxX + (mapBoxW - drawW) / 2;
  const offsetY = mapBoxY + (mapBoxH - drawH) / 2;

  const projectToCanvas = (lat: number, lon: number): { x: number; y: number } => {
    const p = capture.project(lat, lon);
    return {
      x: offsetX + p.x * scale,
      y: offsetY + p.y * scale,
    };
  };

  // Always keep empty sheet margins pure white (never fill empty margins with dark navy ink)
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(mapBoxX, mapBoxY, mapBoxW, mapBoxH);

  // Clip everything inside the exact viewport map area
  ctx.save();
  ctx.beginPath();
  ctx.rect(offsetX, offsetY, drawW, drawH);
  ctx.clip();

  // 1. Draw Basemap Image (if keeping live map)
  const useMapboxBakedVectors = showBasemapImage && capture.basemapIncludesVectorLayers && options.includeDxf && options.includeObjects;
  if (showBasemapImage && capture.basemapDataUrl) {
    const bgImg = await loadImageSafe(capture.basemapDataUrl);
    if (bgImg) {
      ctx.drawImage(bgImg, offsetX, offsetY, drawW, drawH);
    }
  } else if (isWhiteCad) {
    // Subtle CAD grid on white paper
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
    ctx.lineWidth = 1;
    const gridStep = Math.round(Math.min(drawW, drawH) / 8);
    if (gridStep > 30) {
      for (let gx = offsetX + gridStep; gx < offsetX + drawW; gx += gridStep) {
        ctx.beginPath();
        ctx.moveTo(gx, offsetY);
        ctx.lineTo(gx, offsetY + drawH);
        ctx.stroke();
      }
      for (let gy = offsetY + gridStep; gy < offsetY + drawH; gy += gridStep) {
        ctx.beginPath();
        ctx.moveTo(offsetX, gy);
        ctx.lineTo(offsetX + drawW, gy);
        ctx.stroke();
      }
    }
  }

  // 2. Draw visible Reference / DXF Layers (always drawn on Leaflet, or on white_cad / custom layer toggle)
  if (options.includeDxf && !useMapboxBakedVectors) {
    const visibleRefLayers = referenceLayers.filter((l) => l.visible);
    const padCull = 80;
    const minX = offsetX - padCull;
    const maxX = offsetX + drawW + padCull;
    const minY = offsetY - padCull;
    const maxY = offsetY + drawH + padCull;

    for (const layer of visibleRefLayers) {
      const hiddenSet = new Set(layer.hiddenSubLayers || []);
      const layerAlpha = typeof layer.opacity === 'number' ? Math.max(0.15, Math.min(1, layer.opacity)) : 0.92;
      const baseWeight = (typeof layer.lineWeight === 'number' ? layer.lineWeight : 1.8) * Math.max(1, scale * 0.72);
      const useOrig =
        layer.format === 'dxf' ? layer.useOriginalColors !== false : Boolean(layer.useOriginalColors);

      ctx.save();
      ctx.globalAlpha = layerAlpha;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      for (const feat of layer.features) {
        if (feat.layerName && hiddenSet.has(feat.layerName)) continue;
        if (!feat.coordinates || feat.coordinates.length === 0) continue;

        const featColorRaw = useOrig && feat.color ? feat.color : layer.color;
        const strokeColor = adjustColorForBackground(featColorRaw, isWhiteCad, '#0F172A');

        if (feat.geometryType === 'Point') {
          const [lat, lon] = feat.coordinates[0];
          const p = projectToCanvas(lat, lon);
          if (p.x < minX || p.x > maxX || p.y < minY || p.y > maxY) continue;

          if (feat.isTextLabel && feat.name) {
            const fontSize = Math.max(11, Math.round(11 * Math.max(1, scale * 0.75)));
            ctx.font = `600 ${fontSize}px "Plus Jakarta Sans", sans-serif`;
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            if (!isWhiteCad) {
              ctx.lineWidth = 3;
              ctx.strokeStyle = 'rgba(2, 6, 23, 0.78)';
              ctx.strokeText(feat.name, p.x + 3, p.y);
            }
            ctx.fillStyle = strokeColor;
            ctx.fillText(feat.name, p.x + 3, p.y);
          } else {
            ctx.fillStyle = strokeColor;
            ctx.beginPath();
            ctx.arc(p.x, p.y, Math.max(2.5, baseWeight * 1.3), 0, Math.PI * 2);
            ctx.fill();
            if (feat.name) {
              const fontSize = Math.max(10, Math.round(10 * Math.max(1, scale * 0.72)));
              ctx.font = `600 ${fontSize}px "Plus Jakarta Sans", sans-serif`;
              ctx.textAlign = 'left';
              ctx.textBaseline = 'middle';
              if (!isWhiteCad) {
                ctx.lineWidth = 2.5;
                ctx.strokeStyle = 'rgba(2, 6, 23, 0.75)';
                ctx.strokeText(feat.name, p.x + 6, p.y);
              }
              ctx.fillStyle = strokeColor;
              ctx.fillText(feat.name, p.x + 6, p.y);
            }
          }
          continue;
        }

        const projected = feat.coordinates.map(([lat, lon]) => projectToCanvas(lat, lon));
        let inView = false;
        for (const p of projected) {
          if (p.x >= minX && p.x <= maxX && p.y >= minY && p.y <= maxY) {
            inView = true;
            break;
          }
        }
        // Still draw long lines spanning across the viewport
        if (!inView && projected.length >= 2) {
          let fMinX = Infinity, fMaxX = -Infinity, fMinY = Infinity, fMaxY = -Infinity;
          for (const p of projected) {
            if (p.x < fMinX) fMinX = p.x;
            if (p.x > fMaxX) fMaxX = p.x;
            if (p.y < fMinY) fMinY = p.y;
            if (p.y > fMaxY) fMaxY = p.y;
          }
          inView = !(fMaxX < minX || fMinX > maxX || fMaxY < minY || fMinY > maxY);
        }
        if (!inView) continue;

        ctx.beginPath();
        ctx.moveTo(projected[0].x, projected[0].y);
        for (let i = 1; i < projected.length; i++) {
          ctx.lineTo(projected[i].x, projected[i].y);
        }
        if (feat.geometryType === 'Polygon') {
          ctx.closePath();
          ctx.fillStyle = strokeColor;
          ctx.globalAlpha = layerAlpha * (isWhiteCad ? 0.08 : 0.14);
          ctx.fill();
          ctx.globalAlpha = layerAlpha;
        }
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = baseWeight;
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  // 3. Draw Survey Pipes & Routes
  const allPointsById = buildAllPointsLookup(project);
  const pipeScale = Math.max(1, scale * 0.85);

  const drawPipePolyline = (
    coords: { lat: number; lon: number }[],
    color: string,
    labelText: string,
    dashed = false
  ) => {
    if (coords.length < 2) return;
    const pts = coords.map((c) => projectToCanvas(c.lat, c.lon));
    const adjustedColor = adjustColorForBackground(color, isWhiteCad, routeColor);

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (dashed) {
      ctx.setLineDash([8 * pipeScale, 5 * pipeScale]);
    }

    // Contrast halo
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.strokeStyle = isWhiteCad ? 'rgba(255,255,255,0.92)' : 'rgba(15,23,42,0.85)';
    ctx.lineWidth = 6.2 * pipeScale;
    ctx.stroke();

    // Main pipe stroke
    ctx.strokeStyle = adjustedColor;
    ctx.lineWidth = 3.6 * pipeScale;
    ctx.stroke();
    ctx.restore();

    if (options.showPipeLabels && labelText) {
      // Midpoint along polyline
      let totalPx = 0;
      const segLens: number[] = [];
      for (let i = 1; i < pts.length; i++) {
        const d = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
        segLens.push(d);
        totalPx += d;
      }
      if (totalPx >= 42 * pipeScale) {
        let target = totalPx / 2;
        let mx = pts[0].x;
        let my = pts[0].y;
        for (let i = 0; i < segLens.length; i++) {
          if (target <= segLens[i] && segLens[i] > 0) {
            const t = target / segLens[i];
            mx = pts[i].x + (pts[i + 1].x - pts[i].x) * t;
            my = pts[i].y + (pts[i + 1].y - pts[i].y) * t;
            break;
          }
          target -= segLens[i];
        }
        drawPillLabel(ctx, labelText, mx, my, {
          fontSize: Math.max(11, Math.round(10.5 * pipeScale)),
          bg: isWhiteCad ? 'rgba(255, 255, 255, 0.94)' : 'rgba(15, 23, 42, 0.88)',
          fg: isWhiteCad ? '#0F172A' : '#F8FAFC',
          border: adjustedColor,
          padX: 6,
          padY: 3,
          bold: true,
        });
      }
    }
  };

  if (options.includeObjects && !useMapboxBakedVectors) {
    // Legacy sequential routes when not unifiedGraph
    if (!isUnified) {
      const drawSeqRoute = (pts: SurveyPoint[], fallbackColor: string) => {
        for (let i = 1; i < pts.length; i++) {
          const from = pts[i - 1];
          const to = pts[i];
          const segColor = getPipeDiameterColor(to.diameter) || fallbackColor;
          const dist = haversineDistance(from.lat, from.lon, to.lat, to.lon);
          const lbl = formatPipeLabelText(to.diameter, to.material, dist);
          drawPipePolyline([from, to], segColor, lbl);
        }
      };
      drawSeqRoute(project.points, routeColor);
      for (const br of project.branches || []) {
        drawSeqRoute(br.points, br.color || routeColor);
      }
    }

    // All pipeLinks (unifiedGraph primary pipes + legacy extra links)
    for (const lk of project.pipeLinks || []) {
      const fromPt = allPointsById.get(lk.fromPointId);
      const toPt = allPointsById.get(lk.toPointId);
      if (!fromPt || !toPt) continue;
      const chain: { lat: number; lon: number }[] = [
        { lat: fromPt.lat, lon: fromPt.lon },
        ...((lk.waypoints || []) as PipeBendVertex[]).map((wp) => ({ lat: wp.lat, lon: wp.lon })),
        { lat: toPt.lat, lon: toPt.lon },
      ];
      const lkColor = getPipeDiameterColor(lk.diameter) || routeColor;
      const lkLen = computePipeLinkLength(fromPt, toPt, lk.waypoints);
      const lbl = formatPipeLabelText(lk.diameter, lk.material, lkLen);
      drawPipePolyline(chain, lkColor, lbl);
    }

    // Active Ruler overlay (if measuring on screen)
    if (rulerActive && rulerPoints && rulerPoints.length >= 2) {
      const rPts = rulerPoints.map((rp) => projectToCanvas(rp.lat, rp.lon));
      ctx.save();
      if (rPts.length >= 3) {
        ctx.beginPath();
        ctx.moveTo(rPts[0].x, rPts[0].y);
        for (let i = 1; i < rPts.length; i++) ctx.lineTo(rPts[i].x, rPts[i].y);
        ctx.closePath();
        ctx.fillStyle = 'rgba(245, 158, 11, 0.18)';
        ctx.fill();
      }
      ctx.beginPath();
      ctx.moveTo(rPts[0].x, rPts[0].y);
      for (let i = 1; i < rPts.length; i++) ctx.lineTo(rPts[i].x, rPts[i].y);
      ctx.strokeStyle = '#D97706';
      ctx.lineWidth = 3 * pipeScale;
      ctx.setLineDash([7 * pipeScale, 5 * pipeScale]);
      ctx.stroke();
      ctx.setLineDash([]);
      let totalRuler = 0;
      for (let i = 0; i < rulerPoints.length; i++) {
        if (i > 0) {
          totalRuler += haversineDistance(
            rulerPoints[i - 1].lat,
            rulerPoints[i - 1].lon,
            rulerPoints[i].lat,
            rulerPoints[i].lon
          );
        }
        ctx.beginPath();
        ctx.arc(rPts[i].x, rPts[i].y, 4.5 * pipeScale, 0, Math.PI * 2);
        ctx.fillStyle = '#F59E0B';
        ctx.fill();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1.8;
        ctx.stroke();
      }
      const lastP = rPts[rPts.length - 1];
      const areaM2 = rulerPoints.length >= 3 ? computePolygonAreaMeters2(rulerPoints) : 0;
      const rulerText =
        areaM2 > 0
          ? `${formatDistance(totalRuler)} · S=${formatArea(areaM2)}`
          : formatDistance(totalRuler);
      drawPillLabel(ctx, rulerText, lastP.x, lastP.y - 18 * pipeScale, {
        fontSize: Math.max(11, Math.round(11 * pipeScale)),
        bg: '#FEF3C7',
        fg: '#78350F',
        border: '#F59E0B',
        bold: true,
      });
      ctx.restore();
    }
  }

  // 4. Draw All Survey Nodes (always drawn on both Leaflet & Mapbox since Mapbox markers are DOM overlays!)
  if (options.includeObjects) {
    const allNodes: Array<{ pt: SurveyPoint; isStandalone: boolean }> = [];
    for (const pt of project.points) allNodes.push({ pt, isStandalone: false });
    if (!isUnified) {
      for (const br of project.branches || ([] as SurveyBranch[])) {
        for (const pt of br.points) allNodes.push({ pt, isStandalone: false });
      }
      for (const pt of project.standalonePoints || []) {
        allNodes.push({ pt, isStandalone: true });
      }
    }

    // Cache SVG data URLs by (shape|color|label|size) to render fast
    const svgImgCache = new Map<string, HTMLImageElement | null>();
    const nodeRenderList: Array<{
      pt: SurveyPoint;
      px: number;
      py: number;
      size: number;
      cacheKey: string;
      svg: string;
    }> = [];

    for (const { pt, isStandalone } of allNodes) {
      const p = projectToCanvas(pt.lat, pt.lon);
      if (p.x < offsetX - 40 || p.x > offsetX + drawW + 40 || p.y < offsetY - 40 || p.y > offsetY + drawH + 40) {
        continue;
      }
      const meta = getNodeMeta(pt.nodeType, nodeTypes);
      const isSpecial = pt.nodeType !== 'normal';
      const baseSize = isSpecial ? 30 : isStandalone ? 26 : 22;
      const size = Math.round(baseSize * Math.max(0.95, scale * 0.82));
      const bg = isStandalone && !isSpecial ? '#7C3AED' : meta.color;
      const shape = isStandalone && !isSpecial && meta.shape === 'circle' ? 'square' : meta.shape;
      const innerLabel = isSpecial ? meta.code : pt.name;
      const cacheKey = `${shape}|${bg}|${innerLabel}|${size}`;
      const svg = renderNodeMarkerSvgString({
        shape,
        color: bg,
        strokeColor: '#FFFFFF',
        strokeWidth: 2.3,
        size,
        label: innerLabel,
      });
      nodeRenderList.push({ pt, px: p.x, py: p.y, size, cacheKey, svg });
    }

    const uniqueKeys = new Map<string, string>();
    for (const item of nodeRenderList) {
      if (!uniqueKeys.has(item.cacheKey)) uniqueKeys.set(item.cacheKey, item.svg);
    }

    await Promise.all(
      Array.from(uniqueKeys.entries()).map(async ([key, svg]) => {
        const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
        const img = await loadImageSafe(url);
        svgImgCache.set(key, img);
      })
    );

    for (const item of nodeRenderList) {
      const img = svgImgCache.get(item.cacheKey);
      if (img) {
        ctx.drawImage(img, item.px - item.size / 2, item.py - item.size / 2, item.size, item.size);
      } else {
        ctx.beginPath();
        ctx.arc(item.px, item.py, item.size / 2.4, 0, Math.PI * 2);
        ctx.fillStyle = '#0284C7';
        ctx.fill();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      if (options.showPointLabels && item.pt.name) {
        drawPillLabel(ctx, item.pt.name, item.px, item.py + item.size / 2 + 11 * Math.max(0.9, scale * 0.7), {
          fontSize: Math.max(10, Math.round(10 * Math.max(0.95, scale * 0.75))),
          bg: isWhiteCad ? 'rgba(255, 255, 255, 0.92)' : 'rgba(15, 23, 42, 0.84)',
          fg: isWhiteCad ? '#0F172A' : '#F8FAFC',
          border: isWhiteCad ? '#CBD5E1' : 'rgba(255,255,255,0.28)',
          padX: 5,
          padY: 2,
          bold: true,
        });
      }
    }
  }

  // 5. North Arrow & Graphic Scale Bar inside map frame
  const hudPad = 18;
  // North Arrow (top-right inside map frame)
  const naSize = 54;
  const naCx = offsetX + drawW - hudPad - naSize / 2;
  const naCy = offsetY + hudPad + naSize / 2;
  ctx.save();
  ctx.fillStyle = 'rgba(15, 23, 42, 0.84)';
  drawRoundedRect(ctx, naCx - naSize / 2, naCy - naSize / 2, naSize, naSize, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  ctx.translate(naCx, naCy);
  if (capture.bearing) {
    ctx.rotate((-capture.bearing * Math.PI) / 180);
  }
  ctx.fillStyle = '#38BDF8';
  ctx.font = '800 12px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('B', 0, -16);
  ctx.beginPath();
  ctx.moveTo(0, -8);
  ctx.lineTo(10, 16);
  ctx.lineTo(0, 10);
  ctx.lineTo(-10, 16);
  ctx.closePath();
  ctx.fillStyle = '#F8FAFC';
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(0, -8);
  ctx.lineTo(10, 16);
  ctx.lineTo(0, 10);
  ctx.closePath();
  ctx.fillStyle = '#0EA5E9';
  ctx.fill();
  ctx.restore();

  // Dynamic Scale Bar (bottom-left inside map frame)
  const midLat = (capture.bounds.north + capture.bounds.south) / 2;
  const mapWidthMeters = haversineDistance(midLat, capture.bounds.west, midLat, capture.bounds.east);
  const metersPerCanvasPx = mapWidthMeters / Math.max(1, drawW);
  const maxBarPx = Math.min(240, drawW * 0.24);
  const niceMeters = pickNiceScaleMeters(maxBarPx * metersPerCanvasPx);
  const barPx = Math.max(40, Math.round(niceMeters / Math.max(1e-6, metersPerCanvasPx)));
  const sbX = offsetX + hudPad;
  const sbY = offsetY + drawH - hudPad - 34;

  ctx.save();
  drawRoundedRect(ctx, sbX - 8, sbY - 6, barPx + 28, 40, 8);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.84)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.3)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = '#F8FAFC';
  ctx.font = '700 12px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('0', sbX, sbY);
  ctx.textAlign = 'right';
  ctx.fillText(formatScaleLabel(niceMeters), sbX + barPx + 10, sbY);

  const halfBar = Math.round(barPx / 2);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(sbX, sbY + 18, halfBar, 7);
  ctx.fillStyle = '#38BDF8';
  ctx.fillRect(sbX + halfBar, sbY + 18, barPx - halfBar, 7);
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(sbX, sbY + 18, barPx, 7);
  ctx.restore();

  // End map clip
  ctx.restore();

  // Crisp border around map viewport frame
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 1.8;
  ctx.strokeRect(offsetX, offsetY, drawW, drawH);

  // 6. Footer strip: VN-2000 corner bounds + Pipe Diameter Legend + DXF layers info
  if (options.includeTitleBlock && footerH > 0) {
    const footY = frameY + frameH - footerH;
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(frameX + 1, footY, frameW - 2, footerH - 1);
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(frameX, footY);
    ctx.lineTo(frameX + frameW, footY);
    ctx.stroke();

    const nwVN = wgs84ToVN2000(capture.bounds.north, capture.bounds.west, province.centralMeridian, project.zone);
    const seVN = wgs84ToVN2000(capture.bounds.south, capture.bounds.east, province.centralMeridian, project.zone);

    const fSize = Math.max(13, Math.round(footerH * 0.2));
    ctx.fillStyle = '#0F172A';
    ctx.font = `700 ${fSize}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      `Góc TB: X ${formatCoordVN(nwVN.northing, 2)} · Y ${formatCoordVN(nwVN.easting, 2)}   |   Góc ĐN: X ${formatCoordVN(seVN.northing, 2)} · Y ${formatCoordVN(seVN.easting, 2)}`,
      frameX + 18,
      footY + footerH * 0.3
    );

    // Diameter legend pills + active DXF names
    const usedDiameters = Object.entries(netQty.byDiameter)
      .filter(([, len]) => len > 0)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8);

    let cursorX = frameX + 18;
    const row2Y = footY + footerH * 0.72;
    ctx.font = `700 ${Math.max(12, Math.round(footerH * 0.19))}px "Plus Jakarta Sans", sans-serif`;

    if (usedDiameters.length > 0) {
      ctx.fillStyle = '#475569';
      ctx.fillText('Chú giải ống:', cursorX, row2Y);
      cursorX += ctx.measureText('Chú giải ống:').width + 12;

      for (const [diam, len] of usedDiameters) {
        const col = adjustColorForBackground(getPipeDiameterColor(diam) || routeColor, true, routeColor);
        const label = `${diam} (${formatDistance(len)})`;
        const w = ctx.measureText(label).width + 26;
        if (cursorX + w > frameX + frameW - 220) break;
        ctx.fillStyle = col;
        ctx.fillRect(cursorX, row2Y - 4, 16, 8);
        ctx.strokeStyle = '#0F172A';
        ctx.lineWidth = 0.8;
        ctx.strokeRect(cursorX, row2Y - 4, 16, 8);
        ctx.fillStyle = '#0F172A';
        ctx.fillText(label, cursorX + 21, row2Y);
        cursorX += w + 8;
      }
    } else {
      ctx.fillStyle = '#64748B';
      const activeDxfNames = referenceLayers.filter((l) => l.visible).map((l) => l.name);
      const dxfText =
        activeDxfNames.length > 0
          ? `Lớp DXF/tham chiếu đang hiển thị: ${activeDxfNames.join(', ')}`
          : 'Chế độ in trực tiếp khung màn hình làm việc (bản đồ + DXF + đối tượng khảo sát)';
      ctx.fillText(dxfText, cursorX, row2Y, frameW - 36);
    }

    // Active DXF count badge on bottom-right
    const visDxfCount = referenceLayers.filter((l) => l.visible).length;
    ctx.textAlign = 'right';
    ctx.fillStyle = '#334155';
    ctx.font = `600 ${Math.max(12, Math.round(footerH * 0.18))}px "JetBrains Mono", monospace`;
    ctx.fillText(
      `Zoom ${capture.zoom.toFixed(1)} · ${visDxfCount} lớp DXF`,
      frameX + frameW - 18,
      row2Y
    );
  }

  return canvas;
}

function sanitizeFileSlug(name: string): string {
  return (
    name
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 48) || 'ThuyLo_GIS'
  );
}

/** Open the browser / OS native print dialog (PC printer, iOS AirPrint, Android Print) */
export async function triggerNativeViewportPrint(
  dataUrl: string,
  paperSize: 'a4' | 'a3',
  orientation: 'landscape' | 'portrait'
): Promise<void> {
  const existingSheet = document.getElementById('thuylo-print-sheet');
  existingSheet?.remove();
  const existingStyle = document.getElementById('thuylo-print-page-style');
  existingStyle?.remove();

  const pageStyle = document.createElement('style');
  pageStyle.id = 'thuylo-print-page-style';
  pageStyle.textContent = `@page { size: ${paperSize.toUpperCase()} ${orientation}; margin: 4mm; }`;
  document.head.appendChild(pageStyle);

  const sheet = document.createElement('div');
  sheet.id = 'thuylo-print-sheet';
  const img = document.createElement('img');
  img.alt = 'ThủyLộ GIS — Bản in khung làm việc';
  img.src = dataUrl;
  sheet.appendChild(img);
  document.body.appendChild(sheet);

  await new Promise<void>((resolve) => {
    if (img.complete) {
      resolve();
      return;
    }
    img.onload = () => resolve();
    img.onerror = () => resolve();
  });

  const cleanup = () => {
    sheet.remove();
    pageStyle.remove();
    window.removeEventListener('afterprint', cleanup);
  };
  window.addEventListener('afterprint', cleanup);
  window.setTimeout(cleanup, 60_000);

  window.print();
}

/** Export the composed viewport sheet directly as a high-res A4/A3 PDF (with choose-save-location support) */
export async function downloadViewportPrintPdf(
  canvas: HTMLCanvasElement,
  options: Pick<ViewportPrintOptions, 'paperSize' | 'orientation'>,
  projectName: string
): Promise<void> {
  const pdf = new jsPDF({
    orientation: options.orientation,
    unit: 'mm',
    format: options.paperSize,
  });
  const pdfW = pdf.internal.pageSize.getWidth();
  const pdfH = pdf.internal.pageSize.getHeight();
  const imgData = canvas.toDataURL('image/jpeg', 0.94);
  pdf.addImage(imgData, 'JPEG', 0, 0, pdfW, pdfH, undefined, 'FAST');
  const stamp = new Date().toISOString().slice(0, 10);
  const filename = `${sanitizeFileSlug(projectName)}_ManHinh_${options.paperSize.toUpperCase()}_${stamp}.pdf`;
  const pdfBlob = pdf.output('blob');
  smartSaveFile(pdfBlob, filename);
}

/** Download the composed viewport sheet as a crisp PNG image (with choose-save-location support) */
export function downloadViewportPrintPng(canvas: HTMLCanvasElement, projectName: string): void {
  const stamp = new Date().toISOString().slice(0, 10);
  const filename = `${sanitizeFileSlug(projectName)}_ManHinh_${stamp}.png`;
  canvas.toBlob((blob) => {
    if (blob) {
      smartSaveFile(blob, filename);
    } else {
      const link = document.createElement('a');
      link.download = filename;
      link.href = canvas.toDataURL('image/png');
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }
  }, 'image/png');
}
