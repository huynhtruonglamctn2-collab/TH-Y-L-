import { Check, Layers, Search, Upload, X } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { ReferenceLayer } from '../types/survey';

interface DxfLayersEditorModalProps {
  layer: ReferenceLayer;
  onUpdateHiddenSubLayers: (hiddenSubLayers: string[]) => void;
  onReimportDxf: () => void;
  onClose: () => void;
}

export const DxfLayersEditorModal: React.FC<DxfLayersEditorModalProps> = ({
  layer,
  onUpdateHiddenSubLayers,
  onReimportDxf,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const subLayers = layer.subLayers || [];
  const hiddenSet = useMemo(() => new Set(layer.hiddenSubLayers || []), [layer.hiddenSubLayers]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return subLayers;
    return subLayers.filter((sl) => sl.name.toLowerCase().includes(q));
  }, [query, subLayers]);

  const availableLayers = useMemo(
    () => subLayers.filter((sl) => !sl.omittedFromCache),
    [subLayers]
  );
  const visibleCount = useMemo(
    () => availableLayers.filter((sl) => !hiddenSet.has(sl.name)).length,
    [availableLayers, hiddenSet]
  );
  const hasHeavyLayer = useMemo(
    () => availableLayers.some((sl) => sl.count >= 15000),
    [availableLayers]
  );
  const hasOmittedLayers = useMemo(
    () => subLayers.some((sl) => sl.omittedFromCache),
    [subLayers]
  );

  const toggleSubLayer = (name: string) => {
    const next = new Set(hiddenSet);
    if (next.has(name)) next.delete(name);
    else next.add(name);
    onUpdateHiddenSubLayers(Array.from(next));
  };

  const handleShowAll = () => {
    const omittedOnly = subLayers.filter((sl) => sl.omittedFromCache).map((sl) => sl.name);
    onUpdateHiddenSubLayers(omittedOnly);
  };

  const handleHideAll = () => {
    onUpdateHiddenSubLayers(subLayers.map((sl) => sl.name));
  };

  const handleShowLightOnly = () => {
    const hidden = subLayers
      .filter((sl) => sl.omittedFromCache || sl.count >= 15000 || sl.defaultOff)
      .map((sl) => sl.name);
    onUpdateHiddenSubLayers(hidden);
  };

  return (
    <div
      className="fixed inset-0 z-[85] flex items-end justify-center bg-slate-950/70 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl bg-white text-slate-900 shadow-2xl ring-1 ring-slate-200 sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-slate-900 px-4 py-3 text-white">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-indigo-500/25 text-indigo-300 ring-1 ring-indigo-400/35">
              <Layers className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <h3 className="truncate text-sm font-bold">Chỉnh sửa Layer DXF</h3>
              <p className="truncate font-mono text-[10px] text-slate-300">
                {layer.name} · đang hiện {visibleCount}/{subLayers.length} layer
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/10 text-slate-200 active:bg-white/20"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Search & Quick Actions */}
        <div className="space-y-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm tên layer CAD..."
              className="h-9 w-full rounded-xl border border-slate-200 bg-white pl-8 pr-3 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={handleShowAll}
                className="rounded-lg bg-indigo-50 px-2.5 py-1 text-indigo-700 ring-1 ring-indigo-200 active:scale-95"
              >
                Hiện hết
              </button>
              {hasHeavyLayer && (
                <button
                  type="button"
                  onClick={handleShowLightOnly}
                  className="rounded-lg bg-amber-50 px-2.5 py-1 text-amber-800 ring-1 ring-amber-200 active:scale-95"
                >
                  Bỏ lớp nặng
                </button>
              )}
              <button
                type="button"
                onClick={handleHideAll}
                className="rounded-lg bg-white px-2.5 py-1 text-slate-600 ring-1 ring-slate-200 active:scale-95"
              >
                Ẩn hết
              </button>
            </div>
            <span className="font-mono text-[10px] text-slate-500">
              {visibleCount}/{subLayers.length} bật
            </span>
          </div>
        </div>

        {/* Sub-layers Checklist */}
        <div className="flex-1 space-y-1 overflow-y-auto px-3 py-2.5">
          {filtered.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">
              Không tìm thấy layer khớp &ldquo;{query}&rdquo;.
            </p>
          ) : (
            filtered.map((sl) => {
              const isOmitted = Boolean(sl.omittedFromCache);
              const isVisible = !isOmitted && !hiddenSet.has(sl.name);
              return (
                <label
                  key={sl.name}
                  className={`flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-xs transition ${
                    isOmitted
                      ? 'cursor-not-allowed bg-slate-100/80 text-slate-400'
                      : isVisible
                        ? 'cursor-pointer bg-indigo-50/75 text-slate-900 ring-1 ring-indigo-200/70'
                        : 'cursor-pointer bg-slate-50 text-slate-500 hover:bg-slate-100/80'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <input
                      type="checkbox"
                      checked={isVisible}
                      disabled={isOmitted}
                      onChange={() => !isOmitted && toggleSubLayer(sl.name)}
                      className="h-4 w-4 shrink-0 rounded accent-indigo-600"
                    />
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-slate-900/20"
                      style={{
                        backgroundColor: layer.useOriginalColors ? sl.color : layer.color,
                      }}
                    />
                    <span className="truncate font-mono font-semibold">{sl.name}</span>
                    {sl.count >= 15000 && (
                      <span className="shrink-0 rounded bg-amber-100 px-1 py-0.5 text-[9px] font-semibold text-amber-800">
                        lớp nặng
                      </span>
                    )}
                    {sl.defaultOff && (
                      <span className="shrink-0 rounded bg-slate-200/80 px-1 py-0.5 text-[9px] font-medium text-slate-600">
                        tắt CAD
                      </span>
                    )}
                    {isOmitted && (
                      <span className="shrink-0 rounded bg-rose-100 px-1 py-0.5 text-[9px] font-semibold text-rose-700">
                        chưa nạp
                      </span>
                    )}
                  </span>
                  <span className="shrink-0 font-mono text-[10.5px] text-slate-500">
                    {sl.count.toLocaleString('vi-VN')}
                  </span>
                </label>
              );
            })
          )}

          {hasOmittedLayers && (
            <div className="mt-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[10.5px] text-amber-900">
              Một số lớp quá nặng lúc trước chưa tích chọn nên chưa nạp sẵn vào bộ nhớ. Nếu cần bật chúng, hãy bấm{' '}
              <strong>Nạp lại .DXF</strong> bên dưới và tích chọn ngay khi nạp.
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-4 py-3">
          <button
            type="button"
            onClick={onReimportDxf}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-white px-3 text-xs font-semibold text-indigo-700 ring-1 ring-indigo-200 active:scale-95"
          >
            <Upload className="h-3.5 w-3.5" />
            Nạp lại .DXF
          </button>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-indigo-600 px-4 text-xs font-bold text-white shadow-sm active:scale-95"
          >
            <Check className="h-4 w-4" />
            Xong
          </button>
        </div>
      </div>
    </div>
  );
};
