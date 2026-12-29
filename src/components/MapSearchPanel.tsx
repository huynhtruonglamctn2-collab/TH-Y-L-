import { Camera, Pencil, Search, X } from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  GeoPhoto,
  NodeMeta,
  STANDALONE_ROUTE_ID,
  SurveyPoint,
  SurveyProject,
} from '../types/survey';
import { getNodeMeta } from '../utils/nodeTypes';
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
  onClose: () => void;
  onSelectResult: (item: SearchablePointItem) => void;
  onEditResult?: (item: SearchablePointItem) => void;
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
  onClose,
  onSelectResult,
  onEditResult,
}) => {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 40);
    return () => window.clearTimeout(t);
  }, [open]);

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

  const topOffsetClass = showInfoBar ? 'top-[106px]' : 'top-[56px]';

  return (
    <div
      className="fixed inset-0 z-30"
      onClick={onClose}
    >
      <div
        className={`absolute left-[54px] right-14 max-w-[300px] ${topOffsetClass} rounded-2xl bg-white/96 shadow-2xl backdrop-blur-md ring-1 ring-slate-900/10 overflow-hidden`}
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
              } else if (e.key === 'Enter' && filteredItems.length > 0) {
                onSelectResult(filteredItems[0]);
              }
            }}
            placeholder="Tìm tên nút, van, ghi chú..."
            className="h-7 min-w-0 flex-1 bg-transparent text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none"
          />
          {query && (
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

        {/* Summary Sub-bar */}
        <div className="flex items-center justify-between bg-slate-50/90 px-2.5 py-1 text-[10px] font-medium text-slate-500">
          <span>
            {query.trim()
              ? `Tìm thấy ${filteredItems.length} đối tượng`
              : `Tổng ${allItems.length} đối tượng trong dự án`}
          </span>
          {allItems.length > 0 && (
            <span className="text-slate-400">Chạm để đi tới</span>
          )}
        </div>

        {/* Results List */}
        <div className="max-h-[46dvh] overflow-y-auto divide-y divide-slate-100">
          {filteredItems.length === 0 ? (
            <div className="px-3 py-5 text-center text-xs text-slate-500">
              {allItems.length === 0
                ? 'Dự án chưa có nút khảo sát nào.'
                : `Không tìm thấy đối tượng nào khớp "${query.trim()}".`}
            </div>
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
