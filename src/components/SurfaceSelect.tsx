import { Plus, Trash2 } from 'lucide-react';
import React, { useState } from 'react';
import { SurfaceMeta, SurfaceType } from '../types/survey';
import {
  CUSTOM_SURFACE_COLORS,
  DEFAULT_SURFACE_OPTIONS,
  isCustomSurfaceType,
} from '../utils/surfaces';

interface SurfaceSelectProps {
  value: SurfaceType;
  customSurfaces: SurfaceMeta[];
  compact?: boolean;
  onChange: (next: SurfaceType) => void;
  onCreateSurface: (label: string, color: string) => SurfaceMeta;
  onDeleteCustomSurface?: (type: SurfaceType) => void;
}

export const SurfaceSelect: React.FC<SurfaceSelectProps> = ({
  value,
  customSurfaces,
  compact = false,
  onChange,
  onCreateSurface,
  onDeleteCustomSurface,
}) => {
  const [adding, setAdding] = useState(false);
  const [newLabel, setNewLabel] = useState('');
  const [newColor, setNewColor] = useState(
    CUSTOM_SURFACE_COLORS[customSurfaces.length % CUSTOM_SURFACE_COLORS.length]
  );

  const normalizedValue = value === 'nhua' ? '' : value || '';
  const allOptions = [...DEFAULT_SURFACE_OPTIONS, ...customSurfaces];
  const isSelectedCustom = isCustomSurfaceType(normalizedValue);

  const handleSaveNew = () => {
    const trimmed = newLabel.trim();
    if (!trimmed) return;
    const created = onCreateSurface(trimmed, newColor);
    onChange(created.type);
    setNewLabel('');
    setNewColor(
      CUSTOM_SURFACE_COLORS[(customSurfaces.length + 1) % CUSTOM_SURFACE_COLORS.length]
    );
    setAdding(false);
  };

  return (
    <div className="space-y-1.5">
      {!compact && (
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold text-slate-500">
            Lớp phủ hạ tầng
          </span>
          <button
            type="button"
            onClick={() => setAdding((v) => !v)}
            className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-sky-700"
          >
            <Plus className="h-3 w-3" />
            Thêm loại
          </button>
        </div>
      )}

      <div className="flex items-center gap-1.5">
        <select
          value={normalizedValue}
          onChange={(e) => onChange(e.target.value)}
          aria-label="Lớp phủ hạ tầng"
          className={`min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-900 focus:border-sky-600 focus:outline-none ${
            compact ? 'h-9' : 'h-10'
          }`}
        >
          <option value="">-- Để trống --</option>
          {allOptions.map((opt) => (
            <option key={opt.type} value={opt.type}>
              {opt.label}
            </option>
          ))}
        </select>

        {compact && (
          <button
            type="button"
            onClick={() => setAdding((v) => !v)}
            title="Thêm loại lớp phủ mới"
            className="flex h-9 shrink-0 items-center justify-center gap-1 rounded-xl border border-sky-200 bg-sky-50 px-2.5 text-[11px] font-semibold text-sky-800"
          >
            <Plus className="h-3.5 w-3.5" />
            Thêm
          </button>
        )}

        {isSelectedCustom && onDeleteCustomSurface && (
          <button
            type="button"
            onClick={() => {
              onDeleteCustomSurface(normalizedValue);
              onChange('');
            }}
            title="Xóa loại lớp phủ tùy chỉnh"
            aria-label="Xóa loại lớp phủ tùy chỉnh"
            className={`flex shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-600 ${
              compact ? 'h-9 w-9' : 'h-10 w-10'
            }`}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {adding && (
        <div className="space-y-2 rounded-xl border border-sky-200 bg-sky-50/60 p-2.5">
          <input
            type="text"
            value={newLabel}
            onChange={(e) => setNewLabel(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleSaveNew();
              }
            }}
            placeholder="VD: Gạch terazzo, Đá lát, Sân trường..."
            className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-900 focus:border-sky-600 focus:outline-none"
          />
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {CUSTOM_SURFACE_COLORS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => setNewColor(hex)}
                  aria-label={`Chọn màu ${hex}`}
                  className={`h-5 w-5 rounded-full transition ${
                    newColor === hex ? 'ring-2 ring-slate-900 ring-offset-1' : 'opacity-75'
                  }`}
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setAdding(false);
                  setNewLabel('');
                }}
                className="h-7 rounded-md px-2 text-[11px] font-medium text-slate-600"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={handleSaveNew}
                disabled={!newLabel.trim()}
                className="h-7 rounded-md bg-sky-600 px-2.5 text-[11px] font-semibold text-white disabled:opacity-50"
              >
                Lưu
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
