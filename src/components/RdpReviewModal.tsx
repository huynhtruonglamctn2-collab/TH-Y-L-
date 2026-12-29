import { Check, SlidersHorizontal, X } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { SurveyPoint } from '../types/survey';
import { computeRouteStats, formatDistance, simplifyRouteRDP } from '../utils/geometry';

interface RdpReviewModalProps {
  open: boolean;
  rawPoints: SurveyPoint[];
  initialTolerance: number;
  onClose: () => void;
  onApply: (simplified: SurveyPoint[], tolerance: number) => void;
}

export const RdpReviewModal: React.FC<RdpReviewModalProps> = ({
  open,
  rawPoints,
  initialTolerance,
  onClose,
  onApply,
}) => {
  const [tolerance, setTolerance] = useState(initialTolerance);

  const simplified = useMemo(
    () => simplifyRouteRDP(rawPoints, tolerance),
    [rawPoints, tolerance]
  );

  const rawStats = useMemo(() => computeRouteStats(rawPoints), [rawPoints]);
  const simpStats = useMemo(() => computeRouteStats(simplified), [simplified]);

  const preview = useMemo(() => {
    if (rawPoints.length < 2) return null;
    let minE = Infinity, maxE = -Infinity, minN = Infinity, maxN = -Infinity;
    for (const p of rawPoints) {
      if (p.easting < minE) minE = p.easting;
      if (p.easting > maxE) maxE = p.easting;
      if (p.northing < minN) minN = p.northing;
      if (p.northing > maxN) maxN = p.northing;
    }
    const w = 340;
    const h = 132;
    const pad = 16;
    const spanE = Math.max(1, maxE - minE);
    const spanN = Math.max(1, maxN - minN);
    const scale = Math.min((w - pad * 2) / spanE, (h - pad * 2) / spanN);
    const offX = (w - spanE * scale) / 2;
    const offY = (h - spanN * scale) / 2;

    const toSvg = (p: SurveyPoint) => [
      offX + (p.easting - minE) * scale,
      h - (offY + (p.northing - minN) * scale),
    ];

    const rawPath = rawPoints.map(toSvg).map((xy, i) => `${i === 0 ? 'M' : 'L'}${xy[0].toFixed(1)},${xy[1].toFixed(1)}`).join(' ');
    const simpPath = simplified.map(toSvg).map((xy, i) => `${i === 0 ? 'M' : 'L'}${xy[0].toFixed(1)},${xy[1].toFixed(1)}`).join(' ');
    const simpDots = simplified.map((p) => {
      const [x, y] = toSvg(p);
      return { id: p.id, x, y, special: p.nodeType !== 'normal' };
    });

    return { w, h, rawPath, simpPath, simpDots };
  }, [rawPoints, simplified]);

  if (!open) return null;

  const removedCount = Math.max(0, rawPoints.length - simplified.length);
  const removedPct = rawPoints.length > 0 ? Math.round((removedCount / rawPoints.length) * 100) : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-t-3xl bg-white px-4 pb-safe pt-2 shadow-2xl max-h-[85dvh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-2 h-1 w-9 rounded-full bg-slate-300" />
        <div className="flex items-center justify-between border-b border-slate-100 pb-2">
          <div className="flex items-center gap-1.5">
            <SlidersHorizontal className="h-4 w-4 text-sky-600" />
            <h2 className="text-sm font-bold text-slate-900">Làm mượt tuyến (RDP)</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-slate-50 py-2.5 text-center">
          <div>
            <div className="text-[10px] font-medium text-slate-500">Gốc</div>
            <div className="font-mono text-base font-bold tabular-nums text-slate-900">{rawPoints.length}</div>
          </div>
          <div>
            <div className="text-[10px] font-medium text-slate-500">Còn lại</div>
            <div className="font-mono text-base font-bold tabular-nums text-sky-700">{simplified.length}</div>
          </div>
          <div>
            <div className="text-[10px] font-medium text-slate-500">Tối ưu</div>
            <div className="font-mono text-base font-bold tabular-nums text-emerald-700">-{removedPct}%</div>
          </div>
        </div>

        {preview && (
          <div className="mt-3 overflow-hidden rounded-xl bg-slate-900 p-2">
            <svg viewBox={`0 0 ${preview.w} ${preview.h}`} className="h-32 w-full">
              <path d={preview.rawPath} fill="none" stroke="#64748B" strokeWidth="2" strokeDasharray="4 4" />
              <path d={preview.simpPath} fill="none" stroke="#38BDF8" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
              {preview.simpDots.map((d) => (
                <circle
                  key={d.id}
                  cx={d.x}
                  cy={d.y}
                  r={d.special ? 4 : 2.8}
                  fill={d.special ? '#F59E0B' : '#FFFFFF'}
                  stroke="#0F172A"
                  strokeWidth="1.2"
                />
              ))}
            </svg>
            <div className="mt-1 flex items-center justify-center gap-3 font-mono text-[9.5px] text-slate-300">
              <span>Thô: {formatDistance(rawStats.totalLength)}</span>
              <span className="text-sky-300">Mượt: {formatDistance(simpStats.totalLength)}</span>
            </div>
          </div>
        )}

        <div className="mt-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-600">Dung sai (ε)</span>
            <span className="font-mono font-bold tabular-nums text-sky-700">{tolerance.toFixed(1)} m</span>
          </div>
          <input
            type="range"
            min="0.2"
            max="5.0"
            step="0.2"
            value={tolerance}
            onChange={(e) => setTolerance(Number(e.target.value))}
            className="mt-1.5 h-2 w-full cursor-pointer appearance-none rounded-lg bg-slate-200 accent-sky-600"
          />
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-11 rounded-xl bg-slate-100 text-xs font-semibold text-slate-700"
          >
            Giữ gốc
          </button>
          <button
            type="button"
            onClick={() => {
              onApply(simplified, tolerance);
              onClose();
            }}
            className="flex h-11 items-center justify-center gap-1.5 rounded-xl bg-sky-600 text-xs font-semibold text-white"
          >
            <Check className="h-4 w-4" />
            Áp dụng
          </button>
        </div>
      </div>
    </div>
  );
};
