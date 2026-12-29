import { ArrowDown, ArrowUp, Mountain, TrendingUp } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { SurveyPoint } from '../types/survey';
import { computeElevationProfile, formatStation } from '../utils/geometry';
import { getNodeMeta } from '../utils/nodeTypes';

interface ElevationProfileCardProps {
  points: SurveyPoint[];
  routeLabel: string;
  onFocusPoint?: (pt: SurveyPoint) => void;
  onFetchElevations?: () => Promise<void>;
}

export const ElevationProfileCard: React.FC<ElevationProfileCardProps> = ({
  points,
  routeLabel,
  onFocusPoint,
  onFetchElevations,
}) => {
  const [fetching, setFetching] = useState(false);
  const profile = useMemo(() => computeElevationProfile(points), [points]);

  const handleFetch = async () => {
    if (!onFetchElevations || fetching) return;
    setFetching(true);
    try {
      await onFetchElevations();
    } finally {
      setFetching(false);
    }
  };

  if (!profile) {
    return (
      <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-3 py-3 text-center">
        <div className="flex items-center justify-center gap-1.5 text-xs font-bold text-slate-700">
          <TrendingUp className="h-3.5 w-3.5 text-sky-600" />
          Trắc dọc cao độ ({routeLabel})
        </div>
        <p className="mt-1 text-[10.5px] text-slate-500">
          Cần ít nhất 2 điểm có cao độ (m) để vẽ biểu đồ trắc dọc và gợi ý đặt van xả khí / xả cặn.
        </p>
        {onFetchElevations && points.length > 0 && (
          <button
            type="button"
            disabled={fetching}
            onClick={handleFetch}
            className="mt-2.5 inline-flex h-8.5 items-center gap-1.5 rounded-xl bg-sky-600 px-3 text-[11px] font-bold text-white shadow-xs active:scale-[0.98] disabled:opacity-60"
          >
            <Mountain className="h-3.5 w-3.5" />
            {fetching ? 'Đang lấy cao độ...' : 'Tự động lấy cao độ DEM'}
          </button>
        )}
      </div>
    );
  }

  const width = 360;
  const height = 148;
  const padL = 36;
  const padR = 14;
  const padT = 18;
  const padB = 26;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const maxDist = Math.max(1, profile.samples[profile.samples.length - 1].distance);
  const elSpan = Math.max(1, profile.maxElevation - profile.minElevation);
  const yMin = profile.minElevation - elSpan * 0.15;
  const yMax = profile.maxElevation + elSpan * 0.2;
  const ySpan = Math.max(0.5, yMax - yMin);

  const sx = (d: number) => padL + (d / maxDist) * plotW;
  const sy = (e: number) => padT + (1 - (e - yMin) / ySpan) * plotH;

  const linePath = profile.samples
    .map((s, idx) => `${idx === 0 ? 'M' : 'L'} ${sx(s.distance).toFixed(1)} ${sy(s.elevation).toFixed(1)}`)
    .join(' ');
  const areaPath = `${linePath} L ${sx(profile.samples[profile.samples.length - 1].distance).toFixed(1)} ${(padT + plotH).toFixed(1)} L ${sx(profile.samples[0].distance).toFixed(1)} ${(padT + plotH).toFixed(1)} Z`;

  const gridLevels = [0, 0.5, 1].map((t) => yMin + t * ySpan);

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-2.5 shadow-2xs">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
          <TrendingUp className="h-3.5 w-3.5 text-sky-600" />
          <span className="truncate">Trắc dọc · {routeLabel}</span>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {onFetchElevations && (
            <button
              type="button"
              disabled={fetching}
              onClick={handleFetch}
              title="Cập nhật lại cao độ địa hình DEM vệ tinh cho toàn bộ nút"
              className="inline-flex h-6.5 items-center gap-1 rounded-lg bg-sky-50 px-2 text-[10px] font-bold text-sky-700 ring-1 ring-sky-200 active:bg-sky-100 disabled:opacity-60"
            >
              <Mountain className="h-3 w-3" />
              {fetching ? 'Đang lấy...' : 'Lấy DEM'}
            </button>
          )}
          <span className="font-mono text-[10px] font-semibold text-slate-500">
            Dốc {profile.maxSlopePercent.toFixed(1)}%
          </span>
        </div>
      </div>

      <div className="mt-2 grid grid-cols-3 gap-1.5 text-center">
        <div className="rounded-lg bg-slate-50 px-1.5 py-1">
          <div className="text-[9.5px] text-slate-500">Thấp nhất</div>
          <div className="font-mono text-[11px] font-bold text-amber-700">
            {profile.minElevation.toFixed(1)} m
          </div>
        </div>
        <div className="rounded-lg bg-slate-50 px-1.5 py-1">
          <div className="text-[9.5px] text-slate-500">Cao nhất</div>
          <div className="font-mono text-[11px] font-bold text-sky-700">
            {profile.maxElevation.toFixed(1)} m
          </div>
        </div>
        <div className="rounded-lg bg-slate-50 px-1.5 py-1">
          <div className="text-[9.5px] text-slate-500">Chênh đầu–cuối</div>
          <div className="font-mono text-[11px] font-bold text-slate-900">
            {profile.elevationDrop >= 0 ? '-' : '+'}
            {Math.abs(profile.elevationDrop).toFixed(1)} m
          </div>
        </div>
      </div>

      <div className="mt-2 overflow-hidden rounded-lg bg-slate-950 p-1">
        <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full block">
          <defs>
            <linearGradient id="elevFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.38" />
              <stop offset="100%" stopColor="#0EA5E9" stopOpacity="0.03" />
            </linearGradient>
          </defs>

          {/* Horizontal grid lines */}
          {gridLevels.map((lvl, idx) => {
            const yy = sy(lvl);
            return (
              <g key={idx}>
                <line
                  x1={padL}
                  y1={yy}
                  x2={width - padR}
                  y2={yy}
                  stroke="#334155"
                  strokeDasharray="3 3"
                  strokeWidth="0.8"
                />
                <text
                  x={padL - 4}
                  y={yy + 3}
                  textAnchor="end"
                  fill="#94A3B8"
                  fontSize="8.5"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {lvl.toFixed(1)}
                </text>
              </g>
            );
          })}

          {/* Area & Line */}
          <path d={areaPath} fill="url(#elevFill)" />
          <path d={linePath} fill="none" stroke="#38BDF8" strokeWidth="2.2" strokeLinejoin="round" />

          {/* Points & Peak/Valley suggestions */}
          {profile.samples.map((s) => {
            const cx = sx(s.distance);
            const cy = sy(s.elevation);
            const meta = getNodeMeta(s.point.nodeType);
            const isPeak = s.role === 'peak';
            const isValley = s.role === 'valley';
            return (
              <g
                key={s.point.id}
                onClick={() => onFocusPoint?.(s.point)}
                style={{ cursor: onFocusPoint ? 'pointer' : 'default' }}
              >
                <circle
                  cx={cx}
                  cy={cy}
                  r={isPeak || isValley ? 4.8 : 3.4}
                  fill={isPeak ? '#06B6D4' : isValley ? '#F59E0B' : meta.color}
                  stroke="#FFFFFF"
                  strokeWidth="1.2"
                />
                {(isPeak || isValley) && (
                  <text
                    x={cx}
                    y={isPeak ? cy - 8 : cy + 12}
                    textAnchor="middle"
                    fill={isPeak ? '#67E8F9' : '#FCD34D'}
                    fontSize="7.5"
                    fontWeight="700"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {isPeak ? `${s.point.name}▲VXK` : `${s.point.name}▼VXC`}
                  </text>
                )}
              </g>
            );
          })}

          {/* X-axis stations */}
          <text
            x={padL}
            y={height - 6}
            fill="#CBD5E1"
            fontSize="8.5"
            fontFamily="JetBrains Mono, monospace"
          >
            {formatStation(0)}
          </text>
          <text
            x={width - padR}
            y={height - 6}
            textAnchor="end"
            fill="#CBD5E1"
            fontSize="8.5"
            fontFamily="JetBrains Mono, monospace"
          >
            {formatStation(maxDist)}
          </text>
        </svg>
      </div>

      {(profile.peakIds.length > 0 || profile.valleyIds.length > 0) && (
        <div className="mt-2 flex flex-wrap gap-1.5 text-[10px]">
          {profile.peakIds.length > 0 && (
            <span className="inline-flex items-center gap-0.5 rounded-md bg-cyan-50 px-2 py-0.5 font-semibold text-cyan-900 ring-1 ring-cyan-200">
              <ArrowUp className="h-3 w-3 text-cyan-600" />
              {profile.peakIds.length} đỉnh → gợi ý Van xả khí (VXK)
            </span>
          )}
          {profile.valleyIds.length > 0 && (
            <span className="inline-flex items-center gap-0.5 rounded-md bg-amber-50 px-2 py-0.5 font-semibold text-amber-900 ring-1 ring-amber-200">
              <ArrowDown className="h-3 w-3 text-amber-600" />
              {profile.valleyIds.length} đáy → gợi ý Van xả cặn (VXC)
            </span>
          )}
        </div>
      )}
    </div>
  );
};
