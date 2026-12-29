import { Check, GitCommitHorizontal, MapPin, SlidersHorizontal, X } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { NodeMeta, NodeType, SurveyPoint } from '../types/survey';
import { formatCoordVN, formatLatLon } from '../utils/vn2000';
import { NodeShapeBadge } from './NodeShapeIcon';

export interface InsertPointContext {
  linkId?: string;
  splitWaypointIndex?: number;
  routeId?: 'main' | string;
  insertIndex?: number;
  fromName: string;
  toName: string;
  suggestedInsertName?: string;
}

export interface PendingPointDraft {
  lat: number;
  lon: number;
  northing: number;
  easting: number;
  accuracy?: number;
  elevation?: number;
  source: SurveyPoint['source'];
  initialNodeType?: NodeType;
  insertContext?: InsertPointContext;
}

interface CreatePointModalProps {
  pending: PendingPointDraft | null;
  nodeTypes: NodeMeta[];
  isStandalone?: boolean;
  coordDisplay: 'vn2000' | 'wgs84';
  getSuggestedName: (nodeType: NodeType) => string;
  onOpenManageTypes: () => void;
  onClose: () => void;
  onConfirm: (data: {
    nodeType: NodeType;
    name: string;
    note: string;
    burialDepth?: number;
    offsetRef?: string;
  }) => void;
}

export const CreatePointModal: React.FC<CreatePointModalProps> = ({
  pending,
  nodeTypes,
  isStandalone = false,
  coordDisplay,
  getSuggestedName,
  onOpenManageTypes,
  onClose,
  onConfirm,
}) => {
  const [selectedType, setSelectedType] = useState<NodeType>('normal');
  const [customName, setCustomName] = useState('');
  const [note, setNote] = useState('');
  const [burialDepthInput, setBurialDepthInput] = useState('');
  const [offsetRef, setOffsetRef] = useState('');
  const nameInputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!pending) return;
    const initial = pending.initialNodeType || 'normal';
    const validInitial = nodeTypes.some((n) => n.type === initial)
      ? initial
      : nodeTypes[0]?.type || 'normal';
    setSelectedType(validInitial);
    setCustomName('');
    setNote('');
    setBurialDepthInput('');
    setOffsetRef('');

    if (pending.insertContext) {
      const timer = window.setTimeout(() => {
        nameInputRef.current?.focus();
      }, 70);
      return () => window.clearTimeout(timer);
    }
  }, [pending]);

  useEffect(() => {
    if (!pending) return;
    if (!nodeTypes.some((n) => n.type === selectedType)) {
      setSelectedType(nodeTypes[0]?.type || 'normal');
    }
  }, [nodeTypes, pending, selectedType]);

  const isInsertMode = Boolean(pending?.insertContext);
  const initialType = pending?.initialNodeType || 'normal';
  const suggestedName = pending
    ? isInsertMode &&
      pending.insertContext?.suggestedInsertName &&
      selectedType === initialType
      ? pending.insertContext.suggestedInsertName
      : getSuggestedName(selectedType)
    : '';
  const effectiveName = customName.trim() || suggestedName;
  const activeMeta = nodeTypes.find((n) => n.type === selectedType) || nodeTypes[0];

  const submitPoint = () => {
    if (!pending) return;
    const rawDepth = burialDepthInput.replace(',', '.').trim();
    const parsedDepth = rawDepth ? Number(rawDepth) : undefined;
    const burialDepth =
      typeof parsedDepth === 'number' && Number.isFinite(parsedDepth) && parsedDepth >= 0
        ? parsedDepth
        : undefined;

    onConfirm({
      nodeType: selectedType,
      name: effectiveName,
      note: note.trim(),
      burialDepth,
      offsetRef: offsetRef.trim() || undefined,
    });
  };

  const submitPointRef = useRef(submitPoint);
  submitPointRef.current = submitPoint;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // Desktop shortcut: Space inside "Chấm nút mới" dialog immediately saves (unless typing in a text field)
  useEffect(() => {
    if (!pending) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
      const dialogs = document.querySelectorAll('[role="dialog"]');
      if (dialogs.length > 0 && dialogs[dialogs.length - 1] !== dialogRef.current) {
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (e.code === 'Space' || e.key === ' ') {
        const target = e.target as HTMLElement | null;
        const tag = target?.tagName;
        if (
          tag === 'INPUT' ||
          tag === 'TEXTAREA' ||
          tag === 'SELECT' ||
          target?.isContentEditable
        ) {
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        submitPointRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', onKeyDown, { capture: true });
  }, [pending]);

  if (!pending) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submitPoint();
  };

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={isInsertMode ? 'Chèn nút mới' : 'Chấm nút mới'}
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/55 backdrop-blur-[1px] sm:items-center sm:p-4"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        className="flex max-h-[88dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mt-2 h-1 w-9 shrink-0 rounded-full bg-slate-300 sm:hidden" />

        {/* Header */}
        <div className="flex items-start justify-between gap-2 border-b border-slate-100 px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            {activeMeta && (
              <NodeShapeBadge
                shape={activeMeta.shape}
                color={
                  isInsertMode && selectedType === 'normal'
                    ? '#059669'
                    : isStandalone && selectedType === 'normal'
                      ? '#7C3AED'
                      : activeMeta.color
                }
                label={activeMeta.code}
                size={34}
              />
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h2 className="truncate text-sm font-bold text-slate-900">
                  {isInsertMode
                    ? `Chèn nút (${pending.insertContext!.fromName} → ${pending.insertContext!.toName})`
                    : 'Chấm nút mới'}
                </h2>
                {isInsertMode && (
                  <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-emerald-100 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-emerald-800">
                    <GitCommitHorizontal className="h-2.5 w-2.5" />
                    Chèn vào ống
                  </span>
                )}
              </div>
              <p className="flex items-center gap-1 truncate font-mono text-[10px] tabular-nums text-slate-500">
                <MapPin className="h-3 w-3 shrink-0 text-sky-600" />
                {coordDisplay === 'vn2000'
                  ? `X ${formatCoordVN(pending.northing, 2)} · Y ${formatCoordVN(pending.easting, 2)}`
                  : `${formatLatLon(pending.lat, 6)}, ${formatLatLon(pending.lon, 6)}`}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={onOpenManageTypes}
              title="Đặt loại cọc & ký hiệu"
              className="inline-flex h-8 items-center gap-1 rounded-lg bg-slate-100 px-2 text-[11px] font-semibold text-slate-700 hover:bg-slate-200 active:scale-[0.98]"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-sky-700" />
              Loại cọc
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
            >
              <X className="h-4.5 w-4.5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
          {/* Stake Name Input */}
          <div>
            <div className="mb-1 flex items-center justify-between gap-2">
              <label
                htmlFor="new-stake-name"
                className="text-[11px] font-semibold text-slate-600"
              >
                {isInsertMode ? 'Đặt tên cọc chèn' : 'Tên cọc'}
              </label>
              <span
                className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] font-semibold ring-1 ${
                  isInsertMode
                    ? 'bg-emerald-50 text-emerald-800 ring-emerald-200/80'
                    : 'bg-sky-50 text-sky-800 ring-sky-200/80'
                }`}
              >
                {isInsertMode
                  ? `Nhập tên · Mặc định: ${suggestedName}`
                  : `Tự động nếu để trống: ${suggestedName}`}
              </span>
            </div>
            <div className="relative">
              <input
                ref={nameInputRef}
                id="new-stake-name"
                type="text"
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder={
                  isInsertMode
                    ? `Nhập tên cọc mới (hoặc để trống dùng ${suggestedName})`
                    : suggestedName
                }
                autoComplete="off"
                className={`h-11 w-full rounded-xl border bg-white px-3 pr-14 font-mono text-sm font-bold text-slate-900 placeholder:font-medium placeholder:text-slate-400 focus:ring-2 focus:outline-none ${
                  isInsertMode
                    ? 'border-emerald-400 focus:border-emerald-600 focus:ring-emerald-500/20'
                    : 'border-slate-300 focus:border-sky-600 focus:ring-sky-500/20'
                }`}
              />
              {customName && (
                <button
                  type="button"
                  onClick={() => setCustomName('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md bg-slate-100 px-2 py-1 text-[10.5px] font-semibold text-slate-600 active:bg-slate-200"
                >
                  Xóa
                </button>
              )}
            </div>
          </div>

          {/* Stake Type Picker */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-[11px] font-semibold text-slate-600">
                Chọn dạng cọc ({nodeTypes.length})
              </span>
              {activeMeta && (
                <span className="text-[10.5px] font-semibold text-slate-500">
                  Tiền tố: <strong className="font-mono text-slate-800">{activeMeta.code}</strong>
                </span>
              )}
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {nodeTypes.map((n) => {
                const isSelected = selectedType === n.type;
                return (
                  <button
                    key={n.type}
                    type="button"
                    onClick={() => setSelectedType(n.type)}
                    className={`flex min-h-[46px] items-center gap-2 rounded-xl border px-2.5 py-1.5 text-left transition active:scale-[0.98] ${
                      isSelected
                        ? 'border-sky-600 bg-sky-50/90 text-slate-950 ring-1 ring-sky-500/40'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <NodeShapeBadge
                      shape={n.shape}
                      color={n.color}
                      label={n.code}
                      size={28}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-bold leading-tight text-slate-900">
                        {n.label}
                      </div>
                      <div className="mt-0.5 font-mono text-[10px] font-semibold text-slate-500">
                        {n.code}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Optional Burial Depth + Offset Reference */}
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label
                htmlFor="new-stake-depth"
                className="mb-1 block text-[10.5px] font-semibold text-slate-600"
              >
                Độ sâu chôn (m)
              </label>
              <input
                id="new-stake-depth"
                type="text"
                inputMode="decimal"
                value={burialDepthInput}
                onChange={(e) => setBurialDepthInput(e.target.value)}
                placeholder="VD: 1.0"
                className="h-9.5 w-full rounded-xl border border-slate-300 bg-white px-2.5 font-mono text-xs font-semibold text-slate-900 placeholder:font-normal placeholder:text-slate-400 focus:border-sky-600 focus:outline-none"
              />
            </div>
            <div className="col-span-2">
              <label
                htmlFor="new-stake-offset"
                className="mb-1 block text-[10.5px] font-semibold text-slate-600"
              >
                Định vị / Offset (tùy chọn)
              </label>
              <input
                id="new-stake-offset"
                type="text"
                value={offsetRef}
                onChange={(e) => setOffsetRef(e.target.value)}
                placeholder="VD: Cách mép nhựa 1.2m"
                className="h-9.5 w-full rounded-xl border border-slate-300 bg-white px-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none"
              />
            </div>
          </div>

          {/* Optional Quick Note */}
          <div>
            <label
              htmlFor="new-stake-note"
              className="mb-1 block text-[10.5px] font-semibold text-slate-600"
            >
              Ghi chú hiện trường (tùy chọn)
            </label>
            <input
              id="new-stake-note"
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="VD: Gần ngã tư, đầu cống, góc tường..."
              className="h-9.5 w-full rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none"
            />
          </div>
        </div>

        {/* Footer Actions */}
        <div className="grid grid-cols-3 gap-2 border-t border-slate-100 bg-slate-50/80 px-4 py-3 pb-safe">
          <button
            type="button"
            onClick={onClose}
            className="flex h-11 items-center justify-center rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 active:bg-slate-100"
          >
            Hủy
          </button>
          <button
            type="submit"
            title="Lưu cọc (Enter hoặc Space)"
            className={`col-span-2 flex h-11 items-center justify-center gap-1.5 rounded-xl text-sm font-bold text-white shadow-sm transition active:scale-[0.98] ${
              isInsertMode
                ? 'bg-emerald-600'
                : isStandalone
                  ? 'bg-violet-600'
                  : 'bg-sky-600'
            }`}
          >
            <Check className="h-4 w-4" />
            <span>{isInsertMode ? `Chèn (${effectiveName})` : `Lưu (${effectiveName})`}</span>
            <span className="hidden rounded bg-white/20 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white/95 sm:inline">
              Space
            </span>
          </button>
        </div>
      </form>
    </div>
  );
};

