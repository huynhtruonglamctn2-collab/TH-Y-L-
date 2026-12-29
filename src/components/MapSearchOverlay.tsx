import { Camera, MapPin, Search, X } from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  GeoPhoto,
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
}

interface MapSearchOverlayProps {
  open: boolean;
  project: SurveyProject;
  photos: GeoPhoto[];
  onClose: () => void;
  onLocateItem: (item: SearchablePointItem) => void;
  onOpenPhotos: (item: SearchablePointItem) => void;
}

function normalizeVietnamese(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .trim();
}

export const MapSearchOverlay: React.FC<MapSearchOverlayProps> = ({
  open,
  project,
  photos,
  onClose,
  onLocateItem,
  onOpenPhotos,
}) => {
  const [query, setQuery] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'photos' | 'special'>('all');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      const t = window.setTimeout(() => inputRef.current?.focus(), 60);
      return () => window.clearTimeout(t);
    }
    return undefined;
  }, [open]);

  const photoCountByPointId = useMemo(() => {
    const map = new Map<string, number>();
    for (const ph of photos) {
      map.set(ph.pointId, (map.get(ph.pointId) || 0) + 1);
    }
    return map;
  }, [photos]);

  const allItems = useMemo<SearchablePointItem[]>(() => {
    const list: SearchablePointItem[] = [];
    for (const pt of project.points) {
      list.push({
        point: pt,
        routeId: 'main',
        routeLabel: 'Tuyến chính',
        isStandalone: false,
        photoCount: photoCountByPointId.get(pt.id) || 0,
      });
    }
    for (const br of project.branches || []) {
      for (const pt of br.points) {
        list.push({
          point: pt,
          routeId: br.id,
          routeLabel: br.name,
          isStandalone: false,
          photoCount: photoCountByPointId.get(pt.id) || 0,
        });
      }
    }
    for (const pt of project.standalonePoints || []) {
      list.push({
        point: pt,
        routeId: STANDALONE_ROUTE_ID,
        routeLabel: 'Điểm rời',
        isStandalone: true,
        photoCount: photoCountByPointId.get(pt.id) || 0,
      });
    }
    return list;
  }, [photoCountByPointId, project.branches, project.points, project.standalonePoints]);

  const filteredItems = useMemo(() => {
    const normQuery = normalizeVietnamese(query);
    return allItems.filter((item) => {
      if (filterMode === 'photos' && item.photoCount === 0) return false;
      if (filterMode === 'special' && item.point.nodeType === 'normal') return false;
      if (!normQuery) return true;

      const meta = getNodeMeta(item.point.nodeType);
      const haystack = normalizeVietnamese(
        [
          item.point.name,
          meta.label,
          meta.shortLabel,
          meta.code,
          item.routeLabel,
          item.point.note,
          item.point.diameter,
          item.point.material,
        ]
          .filter(Boolean)
          .join(' ')
      );
      return haystack.includes(normQuery);
    });
  }, [allItems, filterMode, query]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-30 bg-slate-950/20"
      onClick={onClose}
    >
      <div
        className="absolute left-2.5 right-14 top-3 max-w-sm pt-safe"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="overflow-hidden rounded-2xl bg-white/95 text-slate-900 shadow-2xl backdrop-blur-md ring-1 ring-slate-200/90">
          {/* Search Input Row */}
          <div className="flex items-center gap-2 border-b border-slate-100 px-3 py-2">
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
                  onLocateItem(filteredItems[0]);
                }
              }}
              placeholder="Nhập tên cọc, van, ghi chú, nhánh..."
              className="w-full bg-transparent text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none"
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
              className="rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-semibold text-slate-600 active:bg-slate-200"
            >
              Đóng
            </button>
          </div>

          {/* Quick Filter Tabs */}
          <div className="flex items-center justify-between gap-1.5 border-b border-slate-100 bg-slate-50/80 px-2.5 py-1.5">
            <div className="flex items-center gap-1">
              {(
                [
                  { id: 'all', label: `Tất cả (${allItems.length})` },
                  { id: 'photos', label: 'Có ảnh' },
                  { id: 'special', label: 'Nút / Van' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterMode(tab.id)}
                  className={`rounded-lg px-2 py-1 text-[10.5px] font-semibold transition ${
                    filterMode === tab.id
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'bg-white text-slate-600 ring-1 ring-slate-200/80 hover:bg-slate-100'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <span className="font-mono text-[10px] font-semibold text-slate-500">
              {filteredItems.length} kq
            </span>
          </div>

          {/* Results List */}
          <div className="max-h-[46dvh] overflow-y-auto divide-y divide-slate-100">
            {filteredItems.length === 0 ? (
              <div className="px-4 py-6 text-center text-xs text-slate-500">
                {allItems.length === 0
                  ? 'Dự án chưa có đối tượng nào trên bản đồ.'
                  : 'Không tìm thấy đối tượng phù hợp.'}
              </div>
            ) : (
              filteredItems.slice(0, 60).map((item) => {
                const { point } = item;
                const meta = getNodeMeta(point.nodeType);
                const isSpecial = point.nodeType !== 'normal';
                const badgeBg = item.isStandalone && !isSpecial ? '#7C3AED' : meta.color;
                const badgeShape =
                  item.isStandalone && !isSpecial && meta.shape === 'circle'
                    ? 'square'
                    : meta.shape;
                const subtitleParts = [
                  meta.shortLabel,
                  [point.diameter, point.material].filter(Boolean).join(' '),
                  point.note,
                ].filter(Boolean);

                return (
                  <div
                    key={`${item.routeId}_${point.id}`}
                    className="flex items-center justify-between gap-2 px-2.5 py-2 hover:bg-sky-50/70 active:bg-sky-100/70"
                  >
                    <button
                      type="button"
                      onClick={() => onLocateItem(item)}
                      className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                    >
                      <NodeShapeBadge
                        shape={badgeShape}
                        color={badgeBg}
                        label={isSpecial ? meta.code : point.name.slice(0, 4)}
                        size={28}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-xs font-bold text-slate-900">
                            {point.name}
                          </span>
                          <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[9.5px] font-semibold text-slate-600">
                            {item.routeLabel}
                          </span>
                        </div>
                        {subtitleParts.length > 0 && (
                          <div className="truncate text-[10.5px] text-slate-500">
                            {subtitleParts.join(' · ')}
                          </div>
                        )}
                      </div>
                    </button>

                    <div className="flex shrink-0 items-center gap-1">
                      {item.photoCount > 0 && (
                        <button
                          type="button"
                          onClick={() => onOpenPhotos(item)}
                          title={`Xem ${item.photoCount} ảnh của ${point.name}`}
                          className="inline-flex h-7 items-center gap-1 rounded-lg bg-emerald-50 px-2 text-[10.5px] font-bold text-emerald-700 ring-1 ring-emerald-200 active:scale-95"
                        >
                          <Camera className="h-3 w-3" />
                          {item.photoCount}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onLocateItem(item)}
                        title={`Đi tới ${point.name}`}
                        aria-label={`Đi tới ${point.name}`}
                        className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-100 text-sky-700 hover:bg-sky-100 active:scale-95"
                      >
                        <MapPin className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
            {filteredItems.length > 60 && (
              <div className="px-3 py-2 text-center text-[10.5px] text-slate-400">
                Đang hiện 60/{filteredItems.length} kết quả — nhập thêm ký tự để lọc chính xác hơn.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
