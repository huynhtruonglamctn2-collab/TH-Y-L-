import { Camera, Check, Compass, Crosshair, GitBranch, GitCommitHorizontal, Link2, Mountain, Move, Plus, SlidersHorizontal, Trash2, X } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import {
  getPipeDiameterMeta,
  NodeMeta,
  NodeType,
  PIPE_DIAMETERS,
  PIPE_MATERIALS,
  PipeAttributes,
  PipeDiameter,
  PipeMaterial,
  PipeMediaItem,
  PipeSegmentTarget,
  ProjectionZone,
  SurfaceMeta,
  SurfaceType,
  SurveyPoint,
} from '../types/survey';
import { NodeShapeBadge } from './NodeShapeIcon';
import { PipeMediaSection } from './PipeMediaSection';
import { SurfaceSelect } from './SurfaceSelect';
import { fetchElevations } from '../utils/elevation';
import { getNodeMeta } from '../utils/nodeTypes';
import {
  formatCoordVN,
  formatLatLon,
  vn2000ToWGS84,
  wgs84ToVN2000,
} from '../utils/vn2000';

interface PipeAttributeSheetProps {
  open: boolean;
  attributes: PipeAttributes;
  customSurfaces: SurfaceMeta[];
  onCreateSurface: (label: string, color: string) => SurfaceMeta;
  onDeleteCustomSurface: (type: SurfaceType) => void;
  onClose: () => void;
  onSave: (attrs: PipeAttributes) => void;
}

export const PipeAttributeSheet: React.FC<PipeAttributeSheetProps> = ({
  open,
  attributes,
  customSurfaces,
  onCreateSurface,
  onDeleteCustomSurface,
  onClose,
  onSave,
}) => {
  const [diameter, setDiameter] = useState<PipeDiameter>(attributes.diameter);
  const [material, setMaterial] = useState<PipeMaterial>(attributes.material);
  const [surface, setSurface] = useState<SurfaceType>(attributes.surface === 'nhua' ? '' : attributes.surface);
  const [burialDepthInput, setBurialDepthInput] = useState<string>(
    typeof attributes.burialDepth === 'number' && Number.isFinite(attributes.burialDepth)
      ? String(attributes.burialDepth)
      : ''
  );

  useEffect(() => {
    setDiameter(attributes.diameter);
    setMaterial(attributes.material);
    setSurface(attributes.surface === 'nhua' ? '' : attributes.surface);
    setBurialDepthInput(
      typeof attributes.burialDepth === 'number' && Number.isFinite(attributes.burialDepth)
        ? String(attributes.burialDepth)
        : ''
    );
  }, [attributes, open]);

  if (!open) return null;

  const parseBurialDepth = (): number | undefined => {
    const trimmed = burialDepthInput.replace(',', '.').trim();
    if (!trimmed) return undefined;
    const val = Number(trimmed);
    return Number.isFinite(val) && val >= 0 ? val : undefined;
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/55 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-t-3xl bg-white px-4 pb-safe pt-2 shadow-2xl max-h-[82dvh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-2 h-1 w-9 rounded-full bg-slate-300" />
        <div className="flex items-center justify-between border-b border-slate-100 pb-2">
          <h2 className="text-sm font-bold text-slate-900">Thông số đoạn ống</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <div className="mt-3 space-y-3.5">
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label
                htmlFor="pipe-default-diameter"
                className="mb-1.5 flex items-center justify-between gap-1 text-[11px] font-semibold text-slate-500"
              >
                <span>Đường kính ống</span>
                {getPipeDiameterMeta(diameter) && (
                  <span className="inline-flex items-center gap-1 font-mono text-[10px] font-bold text-slate-600">
                    <span
                      className="h-2.5 w-2.5 rounded-full ring-1 ring-slate-400/70"
                      style={{ backgroundColor: getPipeDiameterMeta(diameter)!.color }}
                    />
                    ACI {getPipeDiameterMeta(diameter)!.aci}
                  </span>
                )}
              </label>
              <select
                id="pipe-default-diameter"
                value={diameter}
                onChange={(e) => setDiameter(e.target.value as PipeDiameter)}
                className="h-10 w-full rounded-xl border border-slate-300 bg-white px-2.5 font-mono text-xs font-semibold text-slate-900 focus:border-sky-600 focus:outline-none"
              >
                <option value="">-- Để trống --</option>
                {PIPE_DIAMETERS.map((d) => {
                  const meta = getPipeDiameterMeta(d);
                  return (
                    <option key={d} value={d}>
                      {meta ? `${d} (${meta.pnLabel} · ACI ${meta.aci})` : d}
                    </option>
                  );
                })}
              </select>
            </div>

            <div>
              <label
                htmlFor="pipe-default-material"
                className="mb-1.5 block text-[11px] font-semibold text-slate-500"
              >
                Vật liệu ống
              </label>
              <select
                id="pipe-default-material"
                value={material}
                onChange={(e) => setMaterial(e.target.value as PipeMaterial)}
                className="h-10 w-full rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-900 focus:border-sky-600 focus:outline-none"
              >
                <option value="">-- Để trống --</option>
                {PIPE_MATERIALS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <SurfaceSelect
            value={surface}
            customSurfaces={customSurfaces}
            onChange={setSurface}
            onCreateSurface={onCreateSurface}
            onDeleteCustomSurface={onDeleteCustomSurface}
          />

          <div>
            <div className="mb-1 flex items-center justify-between">
              <span className="text-[11px] font-semibold text-slate-500">Độ sâu chôn ống (m) — tùy chọn</span>
              <span className="font-mono text-[10px] text-slate-400">Mặc định dự toán: 1.0m</span>
            </div>
            <input
              type="text"
              inputMode="decimal"
              value={burialDepthInput}
              onChange={(e) => setBurialDepthInput(e.target.value)}
              placeholder="VD: 1.0 hoặc 1.2"
              className="h-9.5 w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-xs font-semibold text-slate-900 placeholder:font-normal placeholder:text-slate-400 focus:border-sky-600 focus:outline-none"
            />
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            onSave({ diameter, material, surface, burialDepth: parseBurialDepth() });
            onClose();
          }}
          className="mt-4 flex h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-sky-600 text-sm font-semibold text-white transition active:scale-[0.98]"
        >
          <Check className="h-4 w-4" />
          Áp dụng cho đoạn ống vẽ mới
        </button>
      </div>
    </div>
  );
};

interface EditSegmentSheetProps {
  segment: PipeSegmentTarget | null;
  customSurfaces: SurfaceMeta[];
  mediaItems?: PipeMediaItem[];
  onCreateSurface: (label: string, color: string) => SurfaceMeta;
  onDeleteCustomSurface: (type: SurfaceType) => void;
  onInsertOnSegment?: (segment: PipeSegmentTarget) => void;
  onEditPipeBends?: (linkId: string) => void;
  onClearBends?: (linkId: string) => void;
  onDeleteLink?: (linkId: string) => void;
  onAddMedia?: (files: FileList) => Promise<void>;
  onDeleteMedia?: (mediaId: string) => Promise<void>;
  onClose: () => void;
  onSave: (attrs: PipeAttributes, applyToWholeRoute: boolean) => void;
}

export const EditSegmentSheet: React.FC<EditSegmentSheetProps> = ({
  segment,
  customSurfaces,
  mediaItems = [],
  onCreateSurface,
  onDeleteCustomSurface,
  onInsertOnSegment,
  onEditPipeBends,
  onClearBends,
  onDeleteLink,
  onAddMedia,
  onDeleteMedia,
  onClose,
  onSave,
}) => {
  const [diameter, setDiameter] = useState<PipeDiameter>('');
  const [material, setMaterial] = useState<PipeMaterial>('');
  const [surface, setSurface] = useState<SurfaceType>('');
  const [burialDepthInput, setBurialDepthInput] = useState<string>('');

  useEffect(() => {
    if (!segment) return;
    setDiameter(segment.toPoint.diameter || '');
    setMaterial(segment.toPoint.material || '');
    setSurface(segment.toPoint.surface === 'nhua' ? '' : segment.toPoint.surface || '');
    setBurialDepthInput(
      typeof segment.toPoint.burialDepth === 'number' && Number.isFinite(segment.toPoint.burialDepth)
        ? String(segment.toPoint.burialDepth)
        : ''
    );
  }, [segment]);

  if (!segment) return null;

  const parseBurialDepth = (): number | undefined => {
    const trimmed = burialDepthInput.replace(',', '.').trim();
    if (!trimmed) return undefined;
    const val = Number(trimmed);
    return Number.isFinite(val) && val >= 0 ? val : undefined;
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/55 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-t-3xl bg-white px-4 pb-safe pt-2 shadow-2xl max-h-[85dvh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-2 h-1 w-9 rounded-full bg-slate-300" />
        <div className="flex items-start justify-between border-b border-slate-100 pb-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h2 className="text-sm font-bold text-slate-900">
                Đoạn ống {segment.fromPoint.name} → {segment.toPoint.name}
              </h2>
              {(segment.bendCount || 0) > 0 && (
                <span className="rounded bg-teal-100 px-1.5 py-0.5 font-mono text-[9.5px] font-bold text-teal-800">
                  {segment.bendCount} uốn
                </span>
              )}
            </div>
            <p className="font-mono text-[10.5px] tabular-nums text-sky-700">
              {segment.routeLabel} · Chiều dài {segment.lengthMeters.toFixed(1)} m
            </p>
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

        <div className="mt-3 space-y-3.5">
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label
                htmlFor="seg-edit-diameter"
                className="mb-1.5 flex items-center justify-between gap-1 text-[11px] font-semibold text-slate-500"
              >
                <span>Đường kính ống</span>
                {getPipeDiameterMeta(diameter) && (
                  <span className="inline-flex items-center gap-1 font-mono text-[10px] font-bold text-slate-600">
                    <span
                      className="h-2.5 w-2.5 rounded-full ring-1 ring-slate-400/70"
                      style={{ backgroundColor: getPipeDiameterMeta(diameter)!.color }}
                    />
                    ACI {getPipeDiameterMeta(diameter)!.aci}
                  </span>
                )}
              </label>
              <select
                id="seg-edit-diameter"
                value={diameter}
                onChange={(e) => setDiameter(e.target.value as PipeDiameter)}
                className="h-10 w-full rounded-xl border border-slate-300 bg-white px-2.5 font-mono text-xs font-semibold text-slate-900 focus:border-sky-600 focus:outline-none"
              >
                <option value="">-- Để trống --</option>
                {PIPE_DIAMETERS.map((d) => {
                  const meta = getPipeDiameterMeta(d);
                  return (
                    <option key={d} value={d}>
                      {meta ? `${d} (${meta.pnLabel} · ACI ${meta.aci})` : d}
                    </option>
                  );
                })}
              </select>
            </div>

            <div>
              <label
                htmlFor="seg-edit-material"
                className="mb-1.5 block text-[11px] font-semibold text-slate-500"
              >
                Vật liệu ống
              </label>
              <select
                id="seg-edit-material"
                value={material}
                onChange={(e) => setMaterial(e.target.value as PipeMaterial)}
                className="h-10 w-full rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-900 focus:border-sky-600 focus:outline-none"
              >
                <option value="">-- Để trống --</option>
                {PIPE_MATERIALS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <SurfaceSelect
            value={surface}
            customSurfaces={customSurfaces}
            onChange={setSurface}
            onCreateSurface={onCreateSurface}
            onDeleteCustomSurface={onDeleteCustomSurface}
          />

          <div>
            <div className="mb-1 flex items-center justify-between">
              <span className="text-[11px] font-semibold text-slate-500">Độ sâu chôn ống (m) — tùy chọn</span>
              <span className="font-mono text-[10px] text-slate-400">Mặc định dự toán: 1.0m</span>
            </div>
            <input
              type="text"
              inputMode="decimal"
              value={burialDepthInput}
              onChange={(e) => setBurialDepthInput(e.target.value)}
              placeholder="VD: 1.0 hoặc 1.2"
              className="h-9.5 w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-xs font-semibold text-slate-900 placeholder:font-normal placeholder:text-slate-400 focus:border-sky-600 focus:outline-none"
            />
          </div>
          {onAddMedia && onDeleteMedia && (
            <PipeMediaSection
              items={mediaItems}
              onAddFiles={onAddMedia}
              onDelete={onDeleteMedia}
            />
          )}
        </div>

        {onInsertOnSegment && (
          <button
            type="button"
            onClick={() => {
              onInsertOnSegment(segment);
              onClose();
            }}
            className="mt-3.5 flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 text-xs font-bold text-emerald-800 transition active:bg-emerald-100"
          >
            <GitCommitHorizontal className="h-4 w-4 text-emerald-600" />
            Chèn nút vào giữa ống {segment.fromPoint.name} → {segment.toPoint.name}
          </button>
        )}

        {segment.linkId && onEditPipeBends && (
          <button
            type="button"
            onClick={() => {
              onEditPipeBends(segment.linkId!);
              onClose();
            }}
            className="mt-2 flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 text-xs font-bold text-amber-900 transition active:bg-amber-100"
          >
            <Move className="h-3.5 w-3.5 text-amber-600" />
            Chỉnh sửa điểm uốn ({segment.bendCount || 0} điểm · Thêm / Dời / Xóa)
          </button>
        )}

        {segment.linkId && (segment.bendCount || 0) > 0 && onClearBends && (
          <button
            type="button"
            onClick={() => onClearBends(segment.linkId!)}
            className="mt-2 flex h-9 w-full items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-700 transition active:bg-slate-100"
          >
            Xóa hết {segment.bendCount} điểm uốn (nối thẳng {segment.fromPoint.name} → {segment.toPoint.name})
          </button>
        )}

        {segment.linkId ? (
          <div className="mt-3 grid grid-cols-3 gap-2">
            {onDeleteLink && (
              <button
                type="button"
                onClick={() => {
                  onDeleteLink(segment.linkId!);
                  onClose();
                }}
                className="flex h-11 items-center justify-center gap-1 rounded-xl bg-rose-50 px-2 text-xs font-bold text-rose-700 active:bg-rose-100"
              >
                <Trash2 className="h-4 w-4" />
                Xóa ống
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onSave({ diameter, material, surface, burialDepth: parseBurialDepth() }, false);
                onClose();
              }}
              className={`${onDeleteLink ? 'col-span-2' : 'col-span-3'} flex h-11 items-center justify-center gap-1.5 rounded-xl bg-sky-600 text-xs font-bold text-white transition active:scale-[0.98]`}
            >
              <Check className="h-4 w-4" />
              Lưu ống
            </button>
          </div>
        ) : (
          <div className="mt-2.5 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                onSave({ diameter, material, surface, burialDepth: parseBurialDepth() }, true);
                onClose();
              }}
              className="flex h-11 items-center justify-center rounded-xl bg-slate-100 px-2 text-xs font-semibold text-slate-800 active:bg-slate-200"
            >
              Áp dụng cả tuyến
            </button>
            <button
              type="button"
              onClick={() => {
                onSave({ diameter, material, surface, burialDepth: parseBurialDepth() }, false);
                onClose();
              }}
              className="flex h-11 items-center justify-center gap-1.5 rounded-xl bg-sky-600 text-xs font-bold text-white transition active:scale-[0.98]"
            >
              <Check className="h-4 w-4" />
              Lưu đoạn ống
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

interface QuickNodeSheetProps {
  open: boolean;
  nodeTypes: NodeMeta[];
  defaultName: string;
  getSuggestedName?: (nodeType: NodeType) => string;
  isStandalone?: boolean;
  onOpenManageTypes?: () => void;
  onClose: () => void;
  onDropNode: (nodeType: NodeType, name: string, note: string) => void;
}

export const QuickNodeSheet: React.FC<QuickNodeSheetProps> = ({
  open,
  nodeTypes,
  defaultName,
  getSuggestedName,
  isStandalone = false,
  onOpenManageTypes,
  onClose,
  onDropNode,
}) => {
  const nonNormalTypes = nodeTypes.filter((n) => n.type !== 'normal');
  const displayTypes = nonNormalTypes.length > 0 ? nonNormalTypes : nodeTypes;
  const firstType = displayTypes[0]?.type || 'normal';
  const [selectedType, setSelectedType] = useState<NodeType>(firstType);
  const [name, setName] = useState('');
  const [note, setNote] = useState('');

  useEffect(() => {
    if (!open) return;
    const preferred =
      displayTypes.find((n) => n.type === 'van_chan')?.type || displayTypes[0]?.type || 'normal';
    setSelectedType(preferred);
    setName('');
    setNote('');
  }, [open]);

  if (!open) return null;

  const suggestedName = getSuggestedName ? getSuggestedName(selectedType) : defaultName;
  const effectiveName = name.trim() || suggestedName;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/55 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-t-3xl bg-white px-4 pb-safe pt-2 shadow-2xl max-h-[85dvh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-2 h-1 w-9 rounded-full bg-slate-300" />
        <div className="flex items-center justify-between border-b border-slate-100 pb-2">
          <h2 className="text-sm font-bold text-slate-900">Gắn điểm nút</h2>
          <div className="flex items-center gap-1">
            {onOpenManageTypes && (
              <button
                type="button"
                onClick={onOpenManageTypes}
                className="inline-flex h-8 items-center gap-1 rounded-lg bg-slate-100 px-2 text-[11px] font-semibold text-slate-700 hover:bg-slate-200"
              >
                <SlidersHorizontal className="h-3.5 w-3.5 text-sky-700" />
                Loại cọc
              </button>
            )}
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

        <div className="mt-3 grid grid-cols-2 gap-1.5">
          {displayTypes.map((n) => (
            <button
              key={n.type}
              type="button"
              onClick={() => setSelectedType(n.type)}
              className={`flex min-h-[44px] items-center gap-2 rounded-xl border px-2.5 py-1.5 text-left transition ${
                selectedType === n.type
                  ? 'border-sky-600 bg-sky-50 text-slate-900 ring-1 ring-sky-500/40'
                  : 'border-slate-200 bg-white text-slate-700'
              }`}
            >
              <NodeShapeBadge
                shape={n.shape}
                color={n.color}
                label={n.code}
                size={26}
              />
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs font-semibold leading-tight">{n.shortLabel}</div>
                <div className="font-mono text-[9.5px] font-semibold text-slate-500">{n.code}</div>
              </div>
            </button>
          ))}
        </div>

        <div className="mt-3 grid grid-cols-3 gap-2">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={suggestedName}
            className="h-10 rounded-xl border border-slate-300 px-2.5 font-mono text-xs font-semibold text-slate-900 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none"
          />
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Ghi chú nhanh..."
            className="col-span-2 h-10 rounded-xl border border-slate-300 px-2.5 text-xs text-slate-900 focus:border-sky-600 focus:outline-none"
          />
        </div>

        <button
          type="button"
          onClick={() => {
            onDropNode(selectedType, effectiveName, note.trim());
            onClose();
          }}
          className={`mt-3 flex h-11 w-full items-center justify-center gap-1.5 rounded-xl text-sm font-semibold text-white transition active:scale-[0.98] ${
            isStandalone ? 'bg-violet-600' : 'bg-sky-600'
          }`}
        >
          <Check className="h-4 w-4" />
          {isStandalone ? `Chấm nút rời (${effectiveName})` : `Chấm nút (${effectiveName})`}
        </button>
      </div>
    </div>
  );
};

interface EditPointSheetProps {
  point: SurveyPoint | null;
  nodeTypes: NodeMeta[];
  provinceMeridian: number;
  zone: ProjectionZone;
  isMainRoute?: boolean;
  isStandalone?: boolean;
  getSuggestedName?: (nodeType: NodeType) => string;
  onOpenManageTypes?: () => void;
  onClose: () => void;
  onSave: (updated: SurveyPoint) => void;
  onDelete: (pointId: string) => void;
  onTakePhoto: (point: SurveyPoint) => void;
  onStartReposition: (draft: SurveyPoint) => void;
  onStartStakeout?: (point: SurveyPoint) => void;
  onStartConnectPipe?: (point: SurveyPoint) => void;
  onInsertAfter?: (point: SurveyPoint) => void;
  onCreateBranch?: (point: SurveyPoint) => void;
}

export const EditPointSheet: React.FC<EditPointSheetProps> = ({
  point,
  nodeTypes,
  provinceMeridian,
  zone,
  isMainRoute = true,
  isStandalone = false,
  getSuggestedName,
  onOpenManageTypes,
  onClose,
  onSave,
  onDelete,
  onTakePhoto,
  onStartReposition,
  onStartStakeout,
  onStartConnectPipe,
  onInsertAfter,
  onCreateBranch,
}) => {
  const [name, setName] = useState('');
  const [nodeType, setNodeType] = useState<NodeType>('normal');
  const [showTypePicker, setShowTypePicker] = useState(false);
  const [elevationInput, setElevationInput] = useState('');
  const [burialDepthInput, setBurialDepthInput] = useState('');
  const [offsetRef, setOffsetRef] = useState('');
  const [note, setNote] = useState('');
  const [showCoordEdit, setShowCoordEdit] = useState(false);
  const [coordSystem, setCoordSystem] = useState<'vn2000' | 'wgs84'>('vn2000');
  const [inputX, setInputX] = useState('');
  const [inputY, setInputY] = useState('');
  const [inputLat, setInputLat] = useState('');
  const [inputLon, setInputLon] = useState('');
  const [coordError, setCoordError] = useState<string | null>(null);
  const [fetchingElev, setFetchingElev] = useState(false);
  const [elevError, setElevError] = useState<string | null>(null);

  useEffect(() => {
    if (!point) return;
    setName(point.name);
    setNodeType(point.nodeType);
    setElevationInput(
      typeof point.elevation === 'number' && Number.isFinite(point.elevation)
        ? String(point.elevation)
        : ''
    );
    setBurialDepthInput(
      typeof point.burialDepth === 'number' && Number.isFinite(point.burialDepth)
        ? String(point.burialDepth)
        : ''
    );
    setOffsetRef(point.offsetRef || '');
    setNote(point.note);
    setShowTypePicker(false);
    setShowCoordEdit(false);
    setCoordError(null);
    setElevError(null);
    setInputX(formatCoordVN(point.northing, 2));
    setInputY(formatCoordVN(point.easting, 2));
    setInputLat(formatLatLon(point.lat, 6));
    setInputLon(formatLatLon(point.lon, 6));
  }, [point]);

  if (!point) return null;

  const parseElevation = (): number | undefined => {
    const trimmed = elevationInput.replace(',', '.').trim();
    if (!trimmed) return undefined;
    const val = Number(trimmed);
    return Number.isFinite(val) ? val : point.elevation;
  };

  const parseBurialDepth = (): number | undefined => {
    const trimmed = burialDepthInput.replace(',', '.').trim();
    if (!trimmed) return undefined;
    const val = Number(trimmed);
    return Number.isFinite(val) && val >= 0 ? val : point.burialDepth;
  };

  const buildDraft = (coords?: {
    lat: number;
    lon: number;
    northing: number;
    easting: number;
  }): SurveyPoint => ({
    ...point,
    name: name.trim() || point.name,
    nodeType,
    elevation: parseElevation(),
    burialDepth: parseBurialDepth(),
    offsetRef: offsetRef.trim() || undefined,
    note: note.trim(),
    ...(coords || {}),
  });

  const handleSave = () => {
    if (!showCoordEdit) {
      onSave(buildDraft());
      onClose();
      return;
    }

    if (coordSystem === 'vn2000') {
      const n = Number(inputX.replace(',', '.').trim());
      const e = Number(inputY.replace(',', '.').trim());
      if (!Number.isFinite(n) || !Number.isFinite(e) || n < 800000 || n > 2800000 || e < 100000 || e > 950000) {
        setCoordError('Tọa độ VN-2000 không hợp lệ.');
        return;
      }
      const wgs = vn2000ToWGS84(n, e, provinceMeridian, zone);
      setCoordError(null);
      onSave(buildDraft({ lat: wgs.lat, lon: wgs.lon, northing: n, easting: e }));
      onClose();
      return;
    }

    const lat = Number(inputLat.replace(',', '.').trim());
    const lon = Number(inputLon.replace(',', '.').trim());
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < 6 || lat > 25 || lon < 100 || lon > 118) {
      setCoordError('Tọa độ WGS-84 ngoài phạm vi Việt Nam.');
      return;
    }
    const vn = wgs84ToVN2000(lat, lon, provinceMeridian, zone);
    setCoordError(null);
    onSave(buildDraft({ lat, lon, northing: vn.northing, easting: vn.easting }));
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/55 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-t-3xl bg-white px-4 pb-safe pt-2 shadow-2xl max-h-[85dvh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-2 h-1 w-9 rounded-full bg-slate-300" />
        <div className="flex items-start justify-between border-b border-slate-100 pb-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h2 className="text-sm font-bold text-slate-900">
                Nút {point.name}
              </h2>
            </div>
            <p className="font-mono text-[10px] tabular-nums text-slate-500">
              X {formatCoordVN(point.northing, 2)} · Y {formatCoordVN(point.easting, 2)}
            </p>
            <p className="font-mono text-[10px] tabular-nums text-slate-400">
              {formatLatLon(point.lat, 5)}, {formatLatLon(point.lon, 5)}
            </p>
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

        {/* Position Adjustment & Route Topology Controls */}
        <div className="mt-2.5 grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => onStartReposition(buildDraft())}
            className="flex h-9 items-center justify-center gap-1.5 rounded-xl bg-amber-500/95 px-2 text-xs font-bold text-slate-950 shadow-xs transition active:scale-[0.98]"
          >
            <Move className="h-3.5 w-3.5" />
            Dời trên bản đồ
          </button>
          <button
            type="button"
            onClick={() => {
              setShowCoordEdit((v) => !v);
              setCoordError(null);
            }}
            className={`flex h-9 items-center justify-center gap-1.5 rounded-xl border px-2 text-xs font-semibold transition active:scale-[0.98] ${
              showCoordEdit
                ? 'border-sky-600 bg-sky-50 text-sky-900'
                : 'border-slate-200 bg-slate-50 text-slate-800'
            }`}
          >
            <Crosshair className="h-3.5 w-3.5 text-sky-700" />
            Nhập tọa độ
          </button>
          {onInsertAfter && (
            <button
              type="button"
              onClick={() => {
                onInsertAfter(buildDraft());
                onClose();
              }}
              className="flex h-8.5 items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-800 active:bg-slate-100"
            >
              <Plus className="h-3.5 w-3.5 text-emerald-600" />
              Chèn sau cọc này
            </button>
          )}
          {onCreateBranch && (
            <button
              type="button"
              onClick={() => {
                onCreateBranch(buildDraft());
                onClose();
              }}
              className="flex h-8.5 items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-800 active:bg-slate-100"
            >
              <GitBranch className="h-3.5 w-3.5 text-sky-700" />
              Rẽ nhánh từ đây
            </button>
          )}
          {onStartConnectPipe && (
            <button
              type="button"
              onClick={() => {
                onStartConnectPipe(buildDraft());
                onClose();
              }}
              className="flex h-8.5 items-center justify-center gap-1 rounded-xl border border-teal-200 bg-teal-50 px-2 text-[11px] font-bold text-teal-800 active:bg-teal-100"
            >
              <Link2 className="h-3.5 w-3.5 text-teal-600" />
              Vẽ ống từ nút này
            </button>
          )}
          {onStartStakeout && (
            <button
              type="button"
              onClick={() => {
                onStartStakeout(buildDraft());
                onClose();
              }}
              className={`flex h-8.5 items-center justify-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-2 text-[11px] font-bold text-emerald-800 active:bg-emerald-100 ${
                [onInsertAfter, onCreateBranch, onStartConnectPipe].filter(Boolean).length % 2 === 0
                  ? 'col-span-2'
                  : ''
              }`}
            >
              <Compass className="h-3.5 w-3.5 text-emerald-600" />
              Dẫn đường tìm nút này
            </button>
          )}
        </div>

        {showCoordEdit && (
          <div className="mt-2 rounded-xl border border-sky-200 bg-sky-50/55 p-2.5 space-y-2">
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-white/80 p-0.5 ring-1 ring-slate-200/80">
              <button
                type="button"
                onClick={() => {
                  setCoordSystem('vn2000');
                  setCoordError(null);
                }}
                className={`h-7 rounded-md text-[11px] font-semibold transition ${
                  coordSystem === 'vn2000' ? 'bg-slate-900 text-white' : 'text-slate-600'
                }`}
              >
                VN-2000 (X/Y)
              </button>
              <button
                type="button"
                onClick={() => {
                  setCoordSystem('wgs84');
                  setCoordError(null);
                }}
                className={`h-7 rounded-md text-[11px] font-semibold transition ${
                  coordSystem === 'wgs84' ? 'bg-slate-900 text-white' : 'text-slate-600'
                }`}
              >
                WGS-84 (Lat/Lon)
              </button>
            </div>

            {coordSystem === 'vn2000' ? (
              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="text-[10px] font-semibold text-slate-600">X (Bắc - m)</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={inputX}
                    onChange={(e) => setInputX(e.target.value)}
                    className="mt-0.5 h-9 w-full rounded-lg border border-slate-300 bg-white px-2 font-mono text-xs font-semibold text-slate-900 focus:border-sky-600 focus:outline-none"
                  />
                </label>
                <label className="block">
                  <span className="text-[10px] font-semibold text-slate-600">Y (Đông - m)</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={inputY}
                    onChange={(e) => setInputY(e.target.value)}
                    className="mt-0.5 h-9 w-full rounded-lg border border-slate-300 bg-white px-2 font-mono text-xs font-semibold text-slate-900 focus:border-sky-600 focus:outline-none"
                  />
                </label>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="text-[10px] font-semibold text-slate-600">Vĩ độ (Lat)</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={inputLat}
                    onChange={(e) => setInputLat(e.target.value)}
                    className="mt-0.5 h-9 w-full rounded-lg border border-slate-300 bg-white px-2 font-mono text-xs font-semibold text-slate-900 focus:border-sky-600 focus:outline-none"
                  />
                </label>
                <label className="block">
                  <span className="text-[10px] font-semibold text-slate-600">Kinh độ (Lon)</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={inputLon}
                    onChange={(e) => setInputLon(e.target.value)}
                    className="mt-0.5 h-9 w-full rounded-lg border border-slate-300 bg-white px-2 font-mono text-xs font-semibold text-slate-900 focus:border-sky-600 focus:outline-none"
                  />
                </label>
              </div>
            )}

            {coordError && (
              <p className="text-[10.5px] font-semibold text-rose-600">{coordError}</p>
            )}
          </div>
        )}

        <div className="mt-2.5 space-y-2.5">
          {(() => {
            const currentMeta = getNodeMeta(nodeType, nodeTypes);
            const suggestedForNewType =
              point.nodeType !== nodeType && getSuggestedName
                ? getSuggestedName(nodeType)
                : null;
            return (
              <div className="space-y-2">
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={isStandalone ? 'Tên nút' : 'Tên cọc'}
                    className="h-10 rounded-xl border border-slate-300 px-2.5 font-mono text-xs font-semibold focus:border-sky-600 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowTypePicker((v) => !v)}
                    className={`col-span-2 flex h-10 items-center justify-between gap-2 rounded-xl border px-2.5 text-left transition ${
                      showTypePicker
                        ? 'border-sky-600 bg-sky-50/70'
                        : 'border-slate-300 bg-white'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <NodeShapeBadge
                        shape={currentMeta.shape}
                        color={currentMeta.color}
                        label={currentMeta.code}
                        size={24}
                      />
                      <span className="truncate text-xs font-semibold text-slate-900">
                        {currentMeta.label} ({currentMeta.code})
                      </span>
                    </span>
                    <span className="shrink-0 text-[10px] font-bold text-sky-700">
                      {showTypePicker ? 'Ẩn' : 'Đổi'}
                    </span>
                  </button>
                </div>

                {suggestedForNewType && name.trim() !== suggestedForNewType && (
                  <button
                    type="button"
                    onClick={() => setName(suggestedForNewType)}
                    className="inline-flex items-center gap-1 rounded-lg bg-sky-50 px-2.5 py-1 text-[10.5px] font-semibold text-sky-800 ring-1 ring-sky-200 active:bg-sky-100"
                  >
                    Gợi ý đổi tên theo dạng cọc mới: <strong className="font-mono">{suggestedForNewType}</strong>
                  </button>
                )}

                {showTypePicker && (
                  <div className="rounded-2xl border border-slate-200 bg-slate-50/90 p-2 space-y-2">
                    <div className="flex items-center justify-between px-1">
                      <span className="text-[10.5px] font-semibold text-slate-600">
                        Chọn dạng cọc ({nodeTypes.length})
                      </span>
                      {onOpenManageTypes && (
                        <button
                          type="button"
                          onClick={onOpenManageTypes}
                          className="inline-flex items-center gap-1 text-[10.5px] font-bold text-sky-700 hover:underline"
                        >
                          <SlidersHorizontal className="h-3 w-3" />
                          Đặt loại cọc
                        </button>
                      )}
                    </div>
                    <div className="grid max-h-48 grid-cols-2 gap-1.5 overflow-y-auto pr-0.5">
                      {nodeTypes.map((n) => {
                        const active = nodeType === n.type;
                        return (
                          <button
                            key={n.type}
                            type="button"
                            onClick={() => {
                              setNodeType(n.type);
                              setShowTypePicker(false);
                            }}
                            className={`flex items-center gap-2 rounded-xl border px-2 py-1.5 text-left transition ${
                              active
                                ? 'border-sky-600 bg-sky-50 text-slate-950 ring-1 ring-sky-500/40'
                                : 'border-slate-200 bg-white text-slate-700'
                            }`}
                          >
                            <NodeShapeBadge
                              shape={n.shape}
                              color={n.color}
                              label={n.code}
                              size={24}
                            />
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-[11px] font-bold leading-tight text-slate-900">
                                {n.label}
                              </div>
                              <div className="font-mono text-[9.5px] font-semibold text-slate-500">
                                {n.code}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          <div className="grid grid-cols-3 gap-2">
            <div>
              <div className="mb-0.5 flex items-center justify-between gap-1">
                <span className="text-[10px] font-semibold text-slate-500">Cao độ (m)</span>
                <button
                  type="button"
                  disabled={fetchingElev}
                  onClick={async () => {
                    setElevError(null);
                    setFetchingElev(true);
                    try {
                      let targetLat = point.lat;
                      let targetLon = point.lon;
                      if (showCoordEdit) {
                        if (coordSystem === 'vn2000') {
                          const n = Number(inputX.replace(',', '.').trim());
                          const e = Number(inputY.replace(',', '.').trim());
                          if (Number.isFinite(n) && Number.isFinite(e) && n >= 800000 && n <= 2800000 && e >= 100000 && e <= 950000) {
                            const wgs = vn2000ToWGS84(n, e, provinceMeridian, zone);
                            targetLat = wgs.lat;
                            targetLon = wgs.lon;
                          }
                        } else {
                          const lat = Number(inputLat.replace(',', '.').trim());
                          const lon = Number(inputLon.replace(',', '.').trim());
                          if (Number.isFinite(lat) && Number.isFinite(lon) && lat >= 6 && lat <= 25 && lon >= 100 && lon <= 118) {
                            targetLat = lat;
                            targetLon = lon;
                          }
                        }
                      }
                      const vals = await fetchElevations([{ lat: targetLat, lon: targetLon }]);
                      const z = vals[0];
                      if (typeof z === 'number' && Number.isFinite(z)) {
                        setElevationInput(String(z));
                      } else {
                        setElevError('Không có dữ liệu cao độ tại điểm này.');
                      }
                    } catch (err) {
                      setElevError(err instanceof Error ? err.message : 'Lỗi lấy cao độ.');
                    } finally {
                      setFetchingElev(false);
                    }
                  }}
                  title="Lấy cao độ địa hình DEM vệ tinh miễn phí"
                  className="inline-flex items-center gap-0.5 rounded bg-sky-50 px-1.5 py-0.5 text-[9.5px] font-bold text-sky-700 ring-1 ring-sky-200 active:bg-sky-100 disabled:opacity-50"
                >
                  <Mountain className="h-2.5 w-2.5" />
                  {fetchingElev ? '...' : 'DEM'}
                </button>
              </div>
              <input
                type="text"
                inputMode="decimal"
                value={elevationInput}
                onChange={(e) => {
                  setElevationInput(e.target.value);
                  if (elevError) setElevError(null);
                }}
                placeholder="VD: 5.4"
                className="h-10 w-full rounded-xl border border-slate-300 px-2.5 font-mono text-xs font-semibold text-slate-900 focus:border-sky-600 focus:outline-none"
              />
            </div>
            <label className="col-span-2 block">
              <span className="mb-0.5 block text-[10px] font-semibold text-slate-500">Ghi chú hiện trường</span>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Ghi chú hiện trường..."
                className="h-10 w-full rounded-xl border border-slate-300 px-3 text-xs focus:border-sky-600 focus:outline-none"
              />
            </label>
          </div>
          {elevError && (
            <p className="text-[10.5px] font-semibold text-rose-600">{elevError}</p>
          )}

          <div className="grid grid-cols-3 gap-2">
            <label className="block">
              <span className="mb-0.5 block text-[10px] font-semibold text-slate-500">Độ sâu chôn (m)</span>
              <input
                type="text"
                inputMode="decimal"
                value={burialDepthInput}
                onChange={(e) => setBurialDepthInput(e.target.value)}
                placeholder="VD: 1.0"
                className="h-9.5 w-full rounded-xl border border-slate-300 px-2.5 font-mono text-xs font-semibold text-slate-900 placeholder:font-normal placeholder:text-slate-400 focus:border-sky-600 focus:outline-none"
              />
            </label>
            <label className="col-span-2 block">
              <span className="mb-0.5 block text-[10px] font-semibold text-slate-500">Định vị (Offset)</span>
              <input
                type="text"
                value={offsetRef}
                onChange={(e) => setOffsetRef(e.target.value)}
                placeholder="VD: Cách mép nhựa 1.2m, cách tường 0.8m..."
                className="h-9.5 w-full rounded-xl border border-slate-300 px-3 text-xs focus:border-sky-600 focus:outline-none"
              />
            </label>
          </div>
        </div>

        <div className="mt-3.5 grid grid-cols-4 gap-2">
          <button
            type="button"
            onClick={() => onTakePhoto(point)}
            className="flex h-11 items-center justify-center rounded-xl bg-slate-100 text-slate-800 active:bg-slate-200"
            aria-label="Chụp ảnh"
            title="Chụp ảnh điểm này"
          >
            <Camera className="h-4.5 w-4.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              onDelete(point.id);
              onClose();
            }}
            className="flex h-11 items-center justify-center rounded-xl bg-rose-50 text-rose-700 active:bg-rose-100"
            aria-label="Xóa điểm"
            title="Xóa điểm"
          >
            <Trash2 className="h-4.5 w-4.5" />
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="col-span-2 flex h-11 items-center justify-center gap-1.5 rounded-xl bg-sky-600 text-xs font-bold text-white active:scale-[0.98]"
          >
            <Check className="h-4 w-4" />
            Lưu
          </button>
        </div>
      </div>
    </div>
  );
};
