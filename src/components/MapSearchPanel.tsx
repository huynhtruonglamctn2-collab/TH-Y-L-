import {
  ArrowLeftRight,
  Camera,
  ClipboardPaste,
  History,
  MapPin,
  Pencil,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  GeoPhoto,
  NodeMeta,
  ProjectionZone,
  STANDALONE_ROUTE_ID,
  SurveyPoint,
  SurveyProject,
} from '../types/survey';
import {
  ParsedCoordinateCandidate,
  RecentSearchedCoord,
  TempCoordinatePin,
  clearRecentCoords,
  loadRecentCoords,
  parseCoordinateInput,
  saveRecentCoord,
} from '../utils/coordinateParser';
import { getNodeMeta } from '../utils/nodeTypes';
import { formatCoordVN, formatLatLon } from '../utils/vn2000';
import { NodeShapeBadge } from './NodeShapeIcon';

export interface SearchablePointItem {
  point: SurveyPoint;
  routeId: 'main' | string;
  routeLabel: string;
  isStandalone: boolean;
  photoCount: number;
  searchKey: string;
}

interface MapSearchPanelProps {
  open: boolean;
  project: SurveyProject;
  photos: GeoPhoto[];
  nodeTypes?: NodeMeta[];
  showInfoBar: boolean;
  centralMeridian: number;
  zone: ProjectionZone;
  provinceName?: string;
  onClose: () => void;
  onSelectResult: (item: SearchablePointItem) => void;
  onSelectCoordinate: (pin: TempCoordinatePin) => void;
  onEditResult?: (item: SearchablePointItem) => void;
  onNotify?: (msg: string, tone?: 'info' | 'warn') => void;
}

function normalizeVietnamese(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

export const MapSearchPanel: React.FC<MapSearchPanelProps> = ({
  open,
  project,
  photos,
  nodeTypes,
  showInfoBar,
  centralMeridian,
  zone,
  provinceName,
  onClose,
  onSelectResult,
  onSelectCoordinate,
  onEditResult,
  onNotify,
}) => {
  const [query, setQuery] = useState('');
  const [useAlternateAxes, setUseAlternateAxes] = useState(false);
  const [recentCoords, setRecentCoords] = useState<RecentSearchedCoord[]>(() => loadRecentCoords());
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setRecentCoords(loadRecentCoords());
    const t = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 40);
    return () => window.clearTimeout(t);
  }, [open]);

  useEffect(() => {
    setUseAlternateAxes(false);
  }, [query]);

  const parsedCoord = useMemo(
    () => parseCoordinateInput(query, centralMeridian, zone),
    [centralMeridian, query, zone]
  );

  const activeCoord = useMemo<ParsedCoordinateCandidate | null>(() => {
    if (!parsedCoord) return null;
    if (useAlternateAxes && parsedCoord.alternate) {
      return parsedCoord.alternate;
    }
    return parsedCoord;
  }, [parsedCoord, useAlternateAxes]);

  const photoCountByPoint = useMemo(() => {
    const counts = new Map<string, number>();
    for (const ph of photos) {
      counts.set(ph.pointId, (counts.get(ph.pointId) || 0) + 1);
    }
    return counts;
  }, [photos]);

  const allItems = useMemo<SearchablePointItem[]>(() => {
    const list: SearchablePointItem[] = [];
    const pushItem = (
      pt: SurveyPoint,
      routeId: 'main' | string,
      routeLabel: string,
      isStandalone: boolean
    ) => {
      const meta = getNodeMeta(pt.nodeType, nodeTypes);
      const searchKey = normalizeVietnamese(
        [
          pt.name,
          meta.label,
          meta.shortLabel,
          meta.code,
          routeLabel,
          pt.note || '',
          pt.diameter || '',
          pt.material || '',
        ].join(' ')
      );
      list.push({
        point: pt,
        routeId,
        routeLabel,
        isStandalone,
        photoCount: photoCountByPoint.get(pt.id) || 0,
        searchKey,
      });
    };

    const mainLabel = project.unifiedGraph ? 'Nút' : 'Tuyến chính';
    for (const pt of project.points) {
      pushItem(pt, 'main', mainLabel, false);
    }
    for (const br of project.branches || []) {
      for (const pt of br.points) {
        pushItem(pt, br.id, br.name, false);
      }
    }
    for (const pt of project.standalonePoints || []) {
      pushItem(pt, STANDALONE_ROUTE_ID, 'Điểm rời', true);
    }
    return list;
  }, [
    nodeTypes,
    photoCountByPoint,
    project.branches,
    project.points,
    project.standalonePoints,
    project.unifiedGraph,
  ]);

  const filteredItems = useMemo(() => {
    const q = normalizeVietnamese(query);
    if (!q) return allItems.slice(0, 12);
    const tokens = q.split(/\s+/).filter(Boolean);
    const exactPrefix: SearchablePointItem[] = [];
    const partial: SearchablePointItem[] = [];

    for (const item of allItems) {
      const matchesAll = tokens.every((tok) => item.searchKey.includes(tok));
      if (!matchesAll) continue;
      const normName = normalizeVietnamese(item.point.name);
      if (normName === q || normName.startsWith(q)) {
        exactPrefix.push(item);
      } else {
        partial.push(item);
      }
    }

    return [...exactPrefix, ...partial].slice(0, 30);
  }, [allItems, query]);

  if (!open) return null;

  const handleConfirmCoordinate = (cand: ParsedCoordinateCandidate, inputText: string) => {
    const pin: TempCoordinatePin = {
      lat: cand.lat,
      lon: cand.lon,
      northing: cand.northing,
      easting: cand.easting,
      kindLabel: cand.kindLabel,
      inputText: inputText.trim() || `${formatCoordVN(cand.northing, 2)}, ${formatCoordVN(cand.easting, 2)}`,
      createdAt: Date.now(),
    };
    setRecentCoords(saveRecentCoord(pin));
    setQuery('');
    onSelectCoordinate(pin);
  };

  const handleSelectRecent = (item: RecentSearchedCoord) => {
    const pin: TempCoordinatePin = {
      lat: item.lat,
      lon: item.lon,
      northing: item.northing,
      easting: item.easting,
      kindLabel: item.kindLabel,
      inputText: item.displayText,
      createdAt: Date.now(),
    };
    setRecentCoords(saveRecentCoord(pin));
    onSelectCoordinate(pin);
  };

  const handlePasteFromClipboard = async () => {
    try {
      if (!navigator.clipboard?.readText) {
        onNotify?.('Chạm giữ vào ô tìm kiếm để dán tọa độ.', 'info');
        inputRef.current?.focus();
        return;
      }
      const text = (await navigator.clipboard.readText()).trim();
      if (!text) {
        onNotify?.('Bộ nhớ tạm đang trống.', 'warn');
        return;
      }
      setQuery(text);
      inputRef.current?.focus();
    } catch {
      onNotify?.('Trình duyệt chặn đọc bộ nhớ tạm — hãy chạm giữ ô nhập để dán.', 'info');
      inputRef.current?.focus();
    }
  };

  const topOffsetClass = showInfoBar ? 'top-[106px]' : 'top-[56px]';

  return (
    <div
      role="dialog"
      aria-label="Tìm kiếm nút hoặc tọa độ"
      className="fixed inset-0 z-30"
      onClick={onClose}
    >
      <div
        className={`absolute left-[54px] right-3 sm:right-14 max-w-[340px] ${topOffsetClass} rounded-2xl bg-white/96 shadow-2xl backdrop-blur-md ring-1 ring-slate-900/10 overflow-hidden`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Input Row */}
        <div className="flex items-center gap-1.5 border-b border-slate-100 px-2.5 py-2">
          <Search className="h-4 w-4 shrink-0 text-sky-600" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                onClose();
              } else if (e.key === 'Enter') {
                if (activeCoord) {
                  e.preventDefault();
                  handleConfirmCoordinate(activeCoord, query);
                } else if (filteredItems.length > 0) {
                  onSelectResult(filteredItems[0]);
                }
              }
            }}
            placeholder="Tìm nút hoặc dán tọa độ VN2000, WGS84, N/E..."
            className="h-7 min-w-0 flex-1 bg-transparent text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none"
          />
          {!query ? (
            <button
              type="button"
              onClick={() => void handlePasteFromClipboard()}
              title="Dán tọa độ từ bộ nhớ tạm"
              aria-label="Dán tọa độ từ bộ nhớ tạm"
              className="flex h-6 shrink-0 items-center gap-1 rounded-md bg-sky-50 px-1.5 text-[10px] font-bold text-sky-700 ring-1 ring-sky-200/80 hover:bg-sky-100 active:scale-95"
            >
              <ClipboardPaste className="h-3 w-3" />
              Dán
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
              aria-label="Xóa từ khóa"
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng tìm kiếm"
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-slate-100 text-slate-600 active:bg-slate-200"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Detected Coordinate Jump Card */}
        {activeCoord && (
          <div className="border-b border-rose-200/90 bg-gradient-to-br from-rose-50 via-white to-amber-50/40 p-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="flex min-w-0 items-center gap-1.5">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-rose-600 text-white shadow-xs">
                  <MapPin className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1">
                    <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[9.5px] font-bold text-rose-800">
                      {activeCoord.kindLabel}
                    </span>
                    {activeCoord.kind === 'vn2000_ne' && provinceName && (
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[9.5px] font-semibold text-slate-600">
                        {provinceName} · {zone}°
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 font-mono text-[10.5px] font-bold text-slate-900">
                    X/N {formatCoordVN(activeCoord.northing, 2)} · Y/E {formatCoordVN(activeCoord.easting, 2)}
                  </div>
                  <div className="font-mono text-[10px] text-slate-500">
                    WGS84: {formatLatLon(activeCoord.lat, 6)}, {formatLatLon(activeCoord.lon, 6)}
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-2 flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleConfirmCoordinate(activeCoord, query)}
                className="flex h-8 flex-1 items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-2.5 text-[11px] font-bold text-white shadow-xs transition hover:bg-rose-700 active:scale-[0.98]"
              >
                <MapPin className="h-3.5 w-3.5" />
                Đi tới &amp; cắm ghim tạm
              </button>
              {parsedCoord?.alternate && (
                <button
                  type="button"
                  onClick={() => setUseAlternateAxes((v) => !v)}
                  title="Đảo trục N/E (X/Y) hoặc Lat/Lon"
                  className="flex h-8 shrink-0 items-center gap-1 rounded-xl bg-white px-2 text-[10.5px] font-bold text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50 active:scale-95"
                >
                  <ArrowLeftRight className="h-3.5 w-3.5 text-sky-600" />
                  {activeCoord.kind === 'vn2000_ne' ? 'Đảo X/Y' : 'Đảo Lat/Lon'}
                </button>
              )}
            </div>
          </div>
        )}

        {/* Recent Searched Coordinates (when query is empty) */}
        {!query.trim() && recentCoords.length > 0 && (
          <div className="border-b border-slate-100 bg-slate-50/70">
            <div className="flex items-center justify-between px-2.5 py-1 text-[10px] font-semibold text-slate-500">
              <span className="inline-flex items-center gap-1">
                <History className="h-3 w-3 text-rose-500" />
                Tọa độ vừa tìm gần đây
              </span>
              <button
                type="button"
                onClick={() => {
                  clearRecentCoords();
                  setRecentCoords([]);
                }}
                className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-slate-400 hover:text-rose-600"
              >
                <Trash2 className="h-2.5 w-2.5" />
                Xóa
              </button>
            </div>
            <div className="divide-y divide-slate-100">
              {recentCoords.map((rc) => (
                <button
                  key={rc.id}
                  type="button"
                  onClick={() => handleSelectRecent(rc)}
                  className="flex w-full items-center gap-2 px-2.5 py-1.5 text-left transition hover:bg-rose-50/70 active:bg-rose-100/60"
                >
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-rose-100 text-rose-600">
                    <MapPin className="h-3.5 w-3.5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-mono text-[10.5px] font-bold text-slate-800">
                      X/N {formatCoordVN(rc.northing, 2)} · Y/E {formatCoordVN(rc.easting, 2)}
                    </div>
                    <div className="truncate text-[9.5px] text-slate-500">
                      {rc.kindLabel} · {formatLatLon(rc.lat, 5)}, {formatLatLon(rc.lon, 5)}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Summary Sub-bar */}
        <div className="flex items-center justify-between bg-slate-50/90 px-2.5 py-1 text-[10px] font-medium text-slate-500">
          <span>
            {query.trim()
              ? `Tìm thấy ${filteredItems.length} đối tượng`
              : `Tổng ${allItems.length} đối tượng trong dự án`}
          </span>
          <span className="text-slate-400">
            {activeCoord ? 'Enter để ghim' : 'Hỗ trợ VN2000 / WGS84'}
          </span>
        </div>

        {/* Results List */}
        <div className="max-h-[42dvh] overflow-y-auto divide-y divide-slate-100">
          {filteredItems.length === 0 ? (
            !activeCoord && (
              <div className="px-3 py-4 text-center text-xs text-slate-500 space-y-1">
                <div>
                  {allItems.length === 0
                    ? 'Dự án chưa có nút khảo sát nào.'
                    : `Không tìm thấy đối tượng nào khớp "${query.trim()}".`}
                </div>
                <div className="text-[10px] text-slate-400">
                  Mẹo: dán tọa độ VN-2000 (VD: 1209345.12, 450678.90), N/E, WGS-84 (10.9284, 108.1023) hoặc link Google Maps.
                </div>
              </div>
            )
          ) : (
            filteredItems.map((item) => {
              const meta = getNodeMeta(item.point.nodeType, nodeTypes);
              const badgeColor =
                item.isStandalone && item.point.nodeType === 'normal'
                  ? '#7C3AED'
                  : meta.color;
              const badgeShape =
                item.isStandalone && item.point.nodeType === 'normal' && meta.shape === 'circle'
                  ? 'square'
                  : meta.shape;
              const badgeText =
                item.point.nodeType === 'normal'
                  ? item.point.name.slice(0, 4)
                  : meta.code;

              return (
                <div
                  key={`${item.routeId}_${item.point.id}`}
                  className="flex items-center gap-1.5 px-2.5 py-2 transition hover:bg-sky-50/70 active:bg-sky-100/70"
                >
                  <button
                    type="button"
                    onClick={() => onSelectResult(item)}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                  >
                    <NodeShapeBadge
                      shape={badgeShape}
                      color={badgeColor}
                      label={badgeText}
                      size={28}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-xs font-bold text-slate-900">
                          {item.point.name}
                        </span>
                        <span className="shrink-0 rounded bg-slate-100 px-1 py-0.5 text-[9px] font-semibold text-slate-600">
                          {item.routeLabel}
                        </span>
                        {item.photoCount > 0 && (
                          <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-emerald-50 px-1 py-0.5 font-mono text-[9px] font-bold text-emerald-700 ring-1 ring-emerald-200/80">
                            <Camera className="h-2.5 w-2.5" />
                            {item.photoCount}
                          </span>
                        )}
                      </div>
                      <div className="truncate text-[10px] text-slate-500">
                        {meta.shortLabel}
                        {item.point.note ? ` · ${item.point.note}` : ''}
                      </div>
                    </div>
                  </button>

                  {onEditResult && (
                    <button
                      type="button"
                      onClick={() => onEditResult(item)}
                      title={`Sửa ${item.point.name}`}
                      aria-label={`Sửa ${item.point.name}`}
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 active:bg-slate-200"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
