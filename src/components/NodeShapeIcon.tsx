import React from 'react';
import { NodeShape } from '../types/survey';

function escapeSvgText(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getShapeSvgBody(
  shape: NodeShape,
  fill: string,
  stroke: string,
  strokeWidth: number
): string {
  switch (shape) {
    case 'square':
      return `<rect x="5" y="5" width="26" height="26" rx="4.5" fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth}" />`;
    case 'diamond':
      return `<polygon points="18,3 33,18 18,33 3,18" fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linejoin="round" />`;
    case 'triangle':
      return `<polygon points="18,3.5 33.5,31.5 2.5,31.5" fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linejoin="round" />`;
    case 'triangle_down':
      return `<polygon points="2.5,4.5 33.5,4.5 18,32.5" fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linejoin="round" />`;
    case 'pentagon':
      return `<polygon points="18,3 33,14 27.5,32 8.5,32 3,14" fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linejoin="round" />`;
    case 'hexagon':
      return `<polygon points="18,3 31,10.5 31,25.5 18,33 5,25.5 5,10.5" fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linejoin="round" />`;
    case 'star':
      return `<polygon points="18,2.5 22.6,12 33,13.5 25.5,20.8 27.3,31.2 18,26.2 8.7,31.2 10.5,20.8 3,13.5 13.4,12" fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linejoin="round" />`;
    case 'cross':
      return `<polygon points="13,3 23,3 23,13 33,13 33,23 23,23 23,33 13,33 13,23 3,23 3,13 13,13" fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linejoin="round" />`;
    case 'ring':
      return `
        <circle cx="18" cy="18" r="14.5" fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth}" />
        <circle cx="18" cy="18" r="10.2" fill="none" stroke="rgba(255,255,255,0.65)" stroke-width="1.6" />
      `;
    case 'pin':
      return `<path d="M18 3 C10.8 3 5 8.6 5 15.6 C5 23.4 15.2 31.6 18 34 C20.8 31.6 31 23.4 31 15.6 C31 8.6 25.2 3 18 3 Z" fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linejoin="round" />`;
    case 'bowtie':
      return `
        <polygon points="3.5,6.5 18,16.5 32.5,6.5 32.5,29.5 18,19.5 3.5,29.5" fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linejoin="round" />
        <circle cx="18" cy="18" r="5" fill="${fill}" stroke="${stroke}" stroke-width="${Math.max(1.4, strokeWidth - 0.6)}" />
      `;
    case 'temp_tiein': {
      const thinStroke = Math.max(1.4, strokeWidth - 0.5);
      return `
        <path d="M9.5 14 V8.2 C9.5 5.4 11.7 3.8 14.5 3.8 H21.5 C24.3 3.8 26.5 5.4 26.5 8.2 V14" fill="none" stroke="${stroke}" stroke-width="${strokeWidth + 4}" stroke-linecap="round" stroke-linejoin="round" />
        <path d="M9.5 14 V8.2 C9.5 5.4 11.7 3.8 14.5 3.8 H21.5 C24.3 3.8 26.5 5.4 26.5 8.2 V14" fill="none" stroke="${fill}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" />
        <path d="M9.5 12.2 V8.2 C9.5 5.4 11.7 3.8 14.5 3.8 H21.5 C24.3 3.8 26.5 5.4 26.5 8.2 V12.2" fill="none" stroke="rgba(255,255,255,0.85)" stroke-width="1.25" stroke-dasharray="2.4 1.8" stroke-linecap="round" />
        <polyline points="17.1,2.3 19.6,3.8 17.1,5.3" fill="none" stroke="rgba(255,255,255,0.96)" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round" />
        <rect x="2" y="18.8" width="5.5" height="6.8" rx="1.2" fill="${fill}" stroke="${stroke}" stroke-width="${thinStroke}" />
        <rect x="28.5" y="18.8" width="5.5" height="6.8" rx="1.2" fill="${fill}" stroke="${stroke}" stroke-width="${thinStroke}" />
        <rect x="6.5" y="12.5" width="23" height="19.5" rx="5" fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth}" />
        <line x1="9.8" y1="15.8" x2="9.8" y2="28.8" stroke="rgba(255,255,255,0.65)" stroke-width="1.3" stroke-dasharray="2.2 1.8" stroke-linecap="round" />
        <line x1="26.2" y1="15.8" x2="26.2" y2="28.8" stroke="rgba(255,255,255,0.85)" stroke-width="1.4" stroke-linecap="round" />
      `;
    }
    case 'flowmeter': {
      const thinStroke = Math.max(1.35, strokeWidth - 0.55);
      return `
        <rect x="4" y="20.6" width="28" height="6.8" rx="1" fill="${fill}" stroke="${stroke}" stroke-width="${thinStroke}" />
        <rect x="2.2" y="17.6" width="3.6" height="12.8" rx="1.2" fill="${fill}" stroke="${stroke}" stroke-width="${thinStroke}" />
        <rect x="30.2" y="17.6" width="3.6" height="12.8" rx="1.2" fill="${fill}" stroke="${stroke}" stroke-width="${thinStroke}" />
        <rect x="15.2" y="11" width="5.6" height="5.5" fill="${fill}" stroke="${stroke}" stroke-width="${thinStroke}" />
        <rect x="8.5" y="2.4" width="19" height="10" rx="2.4" fill="${fill}" stroke="${stroke}" stroke-width="${Math.max(1.5, strokeWidth - 0.4)}" />
        <rect x="11.2" y="4.6" width="13.6" height="4.4" rx="1" fill="rgba(255,255,255,0.94)" />
        <path d="M12.5 7.2 H15.1 L16.3 5.5 L18 8.1 L19.5 6.2 L20.8 7.2 H23.5" fill="none" stroke="${fill}" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" />
        <circle cx="14.2" cy="10.6" r="0.75" fill="rgba(255,255,255,0.85)" />
        <circle cx="18" cy="10.6" r="0.75" fill="rgba(255,255,255,0.85)" />
        <circle cx="21.8" cy="10.6" r="0.75" fill="rgba(255,255,255,0.85)" />
        <circle cx="18" cy="24" r="9.1" fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth}" />
        <path d="M12.8 19.6 A6.8 6.8 0 0 1 23.2 19.6" fill="none" stroke="rgba(255,255,255,0.55)" stroke-width="1.2" stroke-linecap="round" />
        <path d="M23.2 28.4 A6.8 6.8 0 0 1 12.8 28.4" fill="none" stroke="rgba(255,255,255,0.55)" stroke-width="1.2" stroke-linecap="round" />
      `;
    }
    case 'circle':
    default:
      return `<circle cx="18" cy="18" r="14.5" fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth}" />`;
  }
}

function getLabelTextY(shape: NodeShape): number {
  switch (shape) {
    case 'triangle':
      return 23.5;
    case 'triangle_down':
      return 14.5;
    case 'pin':
      return 16.5;
    case 'temp_tiein':
      return 22.4;
    case 'flowmeter':
      return 24.2;
    default:
      return 19;
  }
}

function getLabelFontSize(shape: NodeShape, label: string): number {
  const len = label.length;
  const compactShape =
    shape === 'triangle' ||
    shape === 'triangle_down' ||
    shape === 'star' ||
    shape === 'bowtie' ||
    shape === 'diamond' ||
    shape === 'temp_tiein' ||
    shape === 'flowmeter';
  if (len >= 5) return compactShape ? 6.4 : 7.4;
  if (len === 4) return compactShape ? 7.2 : 8.4;
  if (len === 3) return compactShape ? 8.2 : 9.8;
  return compactShape ? 9.4 : 11;
}

const SAFE_SVG_COLOR_RE =
  /^(?:#[0-9a-fA-F]{3,8}|(?:rgb|rgba|hsl|hsla)\(\s*[0-9.,%\s/]+\)|[a-zA-Z]{3,20})$/;

function sanitizeSvgColor(raw: string | undefined, fallback: string): string {
  const trimmed = (raw || '').trim();
  return SAFE_SVG_COLOR_RE.test(trimmed) ? trimmed : fallback;
}

/**
 * Generates a standalone SVG string for Leaflet & Mapbox custom map markers.
 */
export function renderNodeMarkerSvgString(opts: {
  shape: NodeShape;
  color: string;
  strokeColor?: string;
  strokeWidth?: number;
  size: number;
  label?: string;
}): string {
  const {
    shape,
    color,
    strokeColor = '#FFFFFF',
    strokeWidth = 2.4,
    size,
    label = '',
  } = opts;
  const safeColor = sanitizeSvgColor(color, '#0EA5E9');
  const safeStroke = sanitizeSvgColor(strokeColor, '#FFFFFF');
  const safeStrokeWidth =
    Number.isFinite(strokeWidth) && strokeWidth >= 0 && strokeWidth <= 10 ? strokeWidth : 2.4;
  const safeSize = Number.isFinite(size) && size > 0 && size <= 256 ? Math.round(size) : 28;
  const body = getShapeSvgBody(shape, safeColor, safeStroke, safeStrokeWidth);
  const trimmed = label.trim().slice(0, 6);
  const textSvg = trimmed
    ? `<text x="18" y="${getLabelTextY(shape)}" text-anchor="middle" dominant-baseline="central" fill="#FFFFFF" font-family="'JetBrains Mono',ui-monospace,monospace" font-size="${getLabelFontSize(shape, trimmed)}" font-weight="800" letter-spacing="-0.03em" style="paint-order:stroke;stroke:rgba(15,23,42,0.55);stroke-width:2.2px;stroke-linejoin:round;">${escapeSvgText(trimmed)}</text>`
    : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${safeSize}" height="${safeSize}" viewBox="0 0 36 36" style="display:block;overflow:visible;filter:drop-shadow(0 2px 4px rgba(15,23,42,0.45));">${body}${textSvg}</svg>`;
}

interface NodeShapeBadgeProps {
  shape: NodeShape;
  color: string;
  label?: string;
  size?: number;
  strokeColor?: string;
  strokeWidth?: number;
  className?: string;
}

export const NodeShapeBadge: React.FC<NodeShapeBadgeProps> = ({
  shape,
  color,
  label = '',
  size = 28,
  strokeColor = '#FFFFFF',
  strokeWidth = 2.2,
  className = '',
}) => {
  const trimmed = label.trim().slice(0, 5);
  const textY = getLabelTextY(shape);
  const fontSize = getLabelFontSize(shape, trimmed);

  const renderShapeEl = () => {
    switch (shape) {
      case 'square':
        return (
          <rect
            x="5"
            y="5"
            width="26"
            height="26"
            rx="4.5"
            fill={color}
            stroke={strokeColor}
            strokeWidth={strokeWidth}
          />
        );
      case 'diamond':
        return (
          <polygon
            points="18,3 33,18 18,33 3,18"
            fill={color}
            stroke={strokeColor}
            strokeWidth={strokeWidth}
            strokeLinejoin="round"
          />
        );
      case 'triangle':
        return (
          <polygon
            points="18,3.5 33.5,31.5 2.5,31.5"
            fill={color}
            stroke={strokeColor}
            strokeWidth={strokeWidth}
            strokeLinejoin="round"
          />
        );
      case 'triangle_down':
        return (
          <polygon
            points="2.5,4.5 33.5,4.5 18,32.5"
            fill={color}
            stroke={strokeColor}
            strokeWidth={strokeWidth}
            strokeLinejoin="round"
          />
        );
      case 'pentagon':
        return (
          <polygon
            points="18,3 33,14 27.5,32 8.5,32 3,14"
            fill={color}
            stroke={strokeColor}
            strokeWidth={strokeWidth}
            strokeLinejoin="round"
          />
        );
      case 'hexagon':
        return (
          <polygon
            points="18,3 31,10.5 31,25.5 18,33 5,25.5 5,10.5"
            fill={color}
            stroke={strokeColor}
            strokeWidth={strokeWidth}
            strokeLinejoin="round"
          />
        );
      case 'star':
        return (
          <polygon
            points="18,2.5 22.6,12 33,13.5 25.5,20.8 27.3,31.2 18,26.2 8.7,31.2 10.5,20.8 3,13.5 13.4,12"
            fill={color}
            stroke={strokeColor}
            strokeWidth={strokeWidth}
            strokeLinejoin="round"
          />
        );
      case 'cross':
        return (
          <polygon
            points="13,3 23,3 23,13 33,13 33,23 23,23 23,33 13,33 13,23 3,23 3,13 13,13"
            fill={color}
            stroke={strokeColor}
            strokeWidth={strokeWidth}
            strokeLinejoin="round"
          />
        );
      case 'ring':
        return (
          <>
            <circle
              cx="18"
              cy="18"
              r="14.5"
              fill={color}
              stroke={strokeColor}
              strokeWidth={strokeWidth}
            />
            <circle
              cx="18"
              cy="18"
              r="10.2"
              fill="none"
              stroke="rgba(255,255,255,0.65)"
              strokeWidth="1.6"
            />
          </>
        );
      case 'pin':
        return (
          <path
            d="M18 3 C10.8 3 5 8.6 5 15.6 C5 23.4 15.2 31.6 18 34 C20.8 31.6 31 23.4 31 15.6 C31 8.6 25.2 3 18 3 Z"
            fill={color}
            stroke={strokeColor}
            strokeWidth={strokeWidth}
            strokeLinejoin="round"
          />
        );
      case 'bowtie':
        return (
          <>
            <polygon
              points="3.5,6.5 18,16.5 32.5,6.5 32.5,29.5 18,19.5 3.5,29.5"
              fill={color}
              stroke={strokeColor}
              strokeWidth={strokeWidth}
              strokeLinejoin="round"
            />
            <circle
              cx="18"
              cy="18"
              r="5"
              fill={color}
              stroke={strokeColor}
              strokeWidth={Math.max(1.4, strokeWidth - 0.6)}
            />
          </>
        );
      case 'temp_tiein': {
        const thinStroke = Math.max(1.4, strokeWidth - 0.5);
        return (
          <>
            <path
              d="M9.5 14 V8.2 C9.5 5.4 11.7 3.8 14.5 3.8 H21.5 C24.3 3.8 26.5 5.4 26.5 8.2 V14"
              fill="none"
              stroke={strokeColor}
              strokeWidth={strokeWidth + 4}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M9.5 14 V8.2 C9.5 5.4 11.7 3.8 14.5 3.8 H21.5 C24.3 3.8 26.5 5.4 26.5 8.2 V14"
              fill="none"
              stroke={color}
              strokeWidth="4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M9.5 12.2 V8.2 C9.5 5.4 11.7 3.8 14.5 3.8 H21.5 C24.3 3.8 26.5 5.4 26.5 8.2 V12.2"
              fill="none"
              stroke="rgba(255,255,255,0.85)"
              strokeWidth="1.25"
              strokeDasharray="2.4 1.8"
              strokeLinecap="round"
            />
            <polyline
              points="17.1,2.3 19.6,3.8 17.1,5.3"
              fill="none"
              stroke="rgba(255,255,255,0.96)"
              strokeWidth="1.35"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <rect
              x="2"
              y="18.8"
              width="5.5"
              height="6.8"
              rx="1.2"
              fill={color}
              stroke={strokeColor}
              strokeWidth={thinStroke}
            />
            <rect
              x="28.5"
              y="18.8"
              width="5.5"
              height="6.8"
              rx="1.2"
              fill={color}
              stroke={strokeColor}
              strokeWidth={thinStroke}
            />
            <rect
              x="6.5"
              y="12.5"
              width="23"
              height="19.5"
              rx="5"
              fill={color}
              stroke={strokeColor}
              strokeWidth={strokeWidth}
            />
            <line
              x1="9.8"
              y1="15.8"
              x2="9.8"
              y2="28.8"
              stroke="rgba(255,255,255,0.65)"
              strokeWidth="1.3"
              strokeDasharray="2.2 1.8"
              strokeLinecap="round"
            />
            <line
              x1="26.2"
              y1="15.8"
              x2="26.2"
              y2="28.8"
              stroke="rgba(255,255,255,0.85)"
              strokeWidth="1.4"
              strokeLinecap="round"
            />
          </>
        );
      }
      case 'flowmeter': {
        const thinStroke = Math.max(1.35, strokeWidth - 0.55);
        return (
          <>
            <rect
              x="4"
              y="20.6"
              width="28"
              height="6.8"
              rx="1"
              fill={color}
              stroke={strokeColor}
              strokeWidth={thinStroke}
            />
            <rect
              x="2.2"
              y="17.6"
              width="3.6"
              height="12.8"
              rx="1.2"
              fill={color}
              stroke={strokeColor}
              strokeWidth={thinStroke}
            />
            <rect
              x="30.2"
              y="17.6"
              width="3.6"
              height="12.8"
              rx="1.2"
              fill={color}
              stroke={strokeColor}
              strokeWidth={thinStroke}
            />
            <rect
              x="15.2"
              y="11"
              width="5.6"
              height="5.5"
              fill={color}
              stroke={strokeColor}
              strokeWidth={thinStroke}
            />
            <rect
              x="8.5"
              y="2.4"
              width="19"
              height="10"
              rx="2.4"
              fill={color}
              stroke={strokeColor}
              strokeWidth={Math.max(1.5, strokeWidth - 0.4)}
            />
            <rect
              x="11.2"
              y="4.6"
              width="13.6"
              height="4.4"
              rx="1"
              fill="rgba(255,255,255,0.94)"
            />
            <path
              d="M12.5 7.2 H15.1 L16.3 5.5 L18 8.1 L19.5 6.2 L20.8 7.2 H23.5"
              fill="none"
              stroke={color}
              strokeWidth="1.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx="14.2" cy="10.6" r="0.75" fill="rgba(255,255,255,0.85)" />
            <circle cx="18" cy="10.6" r="0.75" fill="rgba(255,255,255,0.85)" />
            <circle cx="21.8" cy="10.6" r="0.75" fill="rgba(255,255,255,0.85)" />
            <circle
              cx="18"
              cy="24"
              r="9.1"
              fill={color}
              stroke={strokeColor}
              strokeWidth={strokeWidth}
            />
            <path
              d="M12.8 19.6 A6.8 6.8 0 0 1 23.2 19.6"
              fill="none"
              stroke="rgba(255,255,255,0.55)"
              strokeWidth="1.2"
              strokeLinecap="round"
            />
            <path
              d="M23.2 28.4 A6.8 6.8 0 0 1 12.8 28.4"
              fill="none"
              stroke="rgba(255,255,255,0.55)"
              strokeWidth="1.2"
              strokeLinecap="round"
            />
          </>
        );
      }
      case 'circle':
      default:
        return (
          <circle
            cx="18"
            cy="18"
            r="14.5"
            fill={color}
            stroke={strokeColor}
            strokeWidth={strokeWidth}
          />
        );
    }
  };

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      className={`shrink-0 drop-shadow-[0_1px_2px_rgba(15,23,42,0.28)] ${className}`}
      aria-hidden="true"
    >
      {renderShapeEl()}
      {trimmed && (
        <text
          x="18"
          y={textY}
          textAnchor="middle"
          dominantBaseline="central"
          fill="#FFFFFF"
          fontFamily="'JetBrains Mono', ui-monospace, monospace"
          fontSize={fontSize}
          fontWeight="800"
          letterSpacing="-0.03em"
          style={{
            paintOrder: 'stroke',
            stroke: 'rgba(15,23,42,0.52)',
            strokeWidth: '2px',
            strokeLinejoin: 'round',
          }}
        >
          {trimmed}
        </text>
      )}
    </svg>
  );
};

/**
 * Draws a NodeShape onto an HTML5 Canvas 2D context (for PDF Reports).
 */
export function drawNodeShapeCanvas(
  ctx: CanvasRenderingContext2D,
  shape: NodeShape,
  cx: number,
  cy: number,
  r: number,
  fillColor: string,
  strokeColor = '#FFFFFF',
  lineWidth = 2.2
): void {
  ctx.save();
  ctx.fillStyle = fillColor;
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = lineWidth;
  ctx.lineJoin = 'round';
  ctx.beginPath();

  const drawPolygon = (sides: number, startAngle: number, radius = r) => {
    for (let i = 0; i < sides; i++) {
      const a = startAngle + (i * Math.PI * 2) / sides;
      const x = cx + Math.cos(a) * radius;
      const y = cy + Math.sin(a) * radius;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  };

  switch (shape) {
    case 'square':
      ctx.rect(cx - r * 0.85, cy - r * 0.85, r * 1.7, r * 1.7);
      break;
    case 'diamond':
      drawPolygon(4, -Math.PI / 2, r * 1.15);
      break;
    case 'triangle':
      drawPolygon(3, -Math.PI / 2, r * 1.2);
      break;
    case 'triangle_down':
      drawPolygon(3, Math.PI / 2, r * 1.2);
      break;
    case 'pentagon':
      drawPolygon(5, -Math.PI / 2, r * 1.1);
      break;
    case 'hexagon':
      drawPolygon(6, -Math.PI / 2, r * 1.1);
      break;
    case 'star': {
      const outer = r * 1.2;
      const inner = r * 0.55;
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const rad = i % 2 === 0 ? outer : inner;
        const x = cx + Math.cos(a) * rad;
        const y = cy + Math.sin(a) * rad;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      break;
    }
    case 'cross': {
      const w = r * 0.42;
      const l = r * 1.05;
      ctx.moveTo(cx - w, cy - l);
      ctx.lineTo(cx + w, cy - l);
      ctx.lineTo(cx + w, cy - w);
      ctx.lineTo(cx + l, cy - w);
      ctx.lineTo(cx + l, cy + w);
      ctx.lineTo(cx + w, cy + w);
      ctx.lineTo(cx + w, cy + l);
      ctx.lineTo(cx - w, cy + l);
      ctx.lineTo(cx - w, cy + w);
      ctx.lineTo(cx - l, cy + w);
      ctx.lineTo(cx - l, cy - w);
      ctx.lineTo(cx - w, cy - w);
      ctx.closePath();
      break;
    }
    case 'bowtie': {
      const rx = r * 1.05;
      const ry = r * 0.85;
      ctx.moveTo(cx - rx, cy - ry);
      ctx.lineTo(cx, cy - r * 0.15);
      ctx.lineTo(cx + rx, cy - ry);
      ctx.lineTo(cx + rx, cy + ry);
      ctx.lineTo(cx, cy + r * 0.15);
      ctx.lineTo(cx - rx, cy + ry);
      ctx.closePath();
      break;
    }
    case 'pin': {
      ctx.arc(cx, cy - r * 0.25, r * 0.85, Math.PI * 0.85, Math.PI * 0.15, false);
      ctx.lineTo(cx, cy + r * 1.15);
      ctx.closePath();
      break;
    }
    case 'temp_tiein': {
      // Bypass arch over top
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.58, cy - r * 0.2);
      ctx.lineTo(cx - r * 0.58, cy - r * 0.92);
      ctx.quadraticCurveTo(cx - r * 0.58, cy - r * 1.18, cx - r * 0.28, cy - r * 1.18);
      ctx.lineTo(cx + r * 0.28, cy - r * 1.18);
      ctx.quadraticCurveTo(cx + r * 0.58, cy - r * 1.18, cx + r * 0.58, cy - r * 0.92);
      ctx.lineTo(cx + r * 0.58, cy - r * 0.2);
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = lineWidth + r * 0.34;
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.strokeStyle = fillColor;
      ctx.lineWidth = r * 0.34;
      ctx.stroke();
      ctx.restore();

      // Side pipe stubs
      ctx.fillRect(cx - r * 1.12, cy + r * 0.05, r * 0.4, r * 0.5);
      ctx.strokeRect(cx - r * 1.12, cy + r * 0.05, r * 0.4, r * 0.5);
      ctx.fillRect(cx + r * 0.72, cy + r * 0.05, r * 0.4, r * 0.5);
      ctx.strokeRect(cx + r * 0.72, cy + r * 0.05, r * 0.4, r * 0.5);

      // Central coupler box
      ctx.beginPath();
      ctx.rect(cx - r * 0.78, cy - r * 0.36, r * 1.56, r * 1.32);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      return;
    }
    case 'flowmeter': {
      // Horizontal flanged pipe + top digital transmitter + round coil housing
      const bodyCy = cy + r * 0.38;
      const bodyR = r * 0.64;

      // Side flanges
      ctx.fillRect(cx - r * 1.12, bodyCy - r * 0.44, r * 0.28, r * 0.88);
      ctx.strokeRect(cx - r * 1.12, bodyCy - r * 0.44, r * 0.28, r * 0.88);
      ctx.fillRect(cx + r * 0.84, bodyCy - r * 0.44, r * 0.28, r * 0.88);
      ctx.strokeRect(cx + r * 0.84, bodyCy - r * 0.44, r * 0.28, r * 0.88);

      // Stem
      ctx.fillRect(cx - r * 0.2, cy - r * 0.52, r * 0.4, r * 0.44);
      ctx.strokeRect(cx - r * 0.2, cy - r * 0.52, r * 0.4, r * 0.44);

      // Top digital converter head
      ctx.fillRect(cx - r * 0.66, cy - r * 1.12, r * 1.32, r * 0.68);
      ctx.strokeRect(cx - r * 0.66, cy - r * 1.12, r * 1.32, r * 0.68);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(cx - r * 0.48, cy - r * 0.96, r * 0.96, r * 0.32);
      ctx.fillStyle = fillColor;

      // Central magnetic coil body
      ctx.beginPath();
      ctx.arc(cx, bodyCy, bodyR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      return;
    }
    case 'ring':
    case 'circle':
    default:
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      break;
  }

  ctx.fill();
  ctx.stroke();

  if (shape === 'ring') {
    ctx.beginPath();
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = Math.max(1.2, lineWidth * 0.6);
    ctx.arc(cx, cy, r * 0.62, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}
