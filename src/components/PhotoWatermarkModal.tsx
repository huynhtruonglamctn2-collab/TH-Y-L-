import {
  ArrowUpRight,
  Camera,
  Circle,
  Download,
  Eraser,
  ImagePlus,
  Pencil,
  Save,
  Sparkles,
  Undo2,
  X,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { getProvinceById } from '../data/vnProvinces';
import {
  GeoPhoto,
  NodeMeta,
  SurveyPoint,
  SurveyProject,
} from '../types/survey';
import { triggerDownload } from '../utils/exporters';
import { getNodeMeta } from '../utils/nodeTypes';
import { formatCoordVN, getEffectiveCentralMeridian } from '../utils/vn2000';
import {
  AnnotationTool,
  PhotoAnnotationStroke,
  createSampleFieldCanvas,
  drawPhotoAnnotations,
  loadImageFromFile,
  renderWatermarkedPhoto,
} from '../utils/watermark';

interface PhotoWatermarkModalProps {
  open: boolean;
  project: SurveyProject;
  targetPoint: SurveyPoint | null;
  nodeTypes?: NodeMeta[];
  isStandaloneMode?: boolean;
  driveAutoUploadActive?: boolean;
  fallbackCoords: { lat: number; lon: number; northing: number; easting: number };
  onClose: () => void;
  onSavePhoto: (photo: GeoPhoto) => Promise<void>;
}

const ANNOTATION_COLORS = [
  { hex: '#EF4444', label: 'Đỏ' },
  { hex: '#FACC15', label: 'Vàng' },
  { hex: '#38BDF8', label: 'Xanh' },
];

export const PhotoWatermarkModal: React.FC<PhotoWatermarkModalProps> = ({
  open,
  project,
  targetPoint,
  nodeTypes,
  isStandaloneMode = false,
  driveAutoUploadActive = false,
  fallbackCoords,
  onClose,
  onSavePhoto,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [rawImage, setRawImage] = useState<HTMLImageElement | HTMLCanvasElement | null>(null);
  const [note, setNote] = useState('');
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [saving, setSaving] = useState(false);

  // Annotation state
  const [drawEnabled, setDrawEnabled] = useState(false);
  const [activeTool, setActiveTool] = useState<AnnotationTool>('arrow');
  const [activeColor, setActiveColor] = useState('#EF4444');
  const [annotations, setAnnotations] = useState<PhotoAnnotationStroke[]>([]);
  const [draftStroke, setDraftStroke] = useState<PhotoAnnotationStroke | null>(null);

  const province = getProvinceById(project.provinceId);
  const effMeridian = getEffectiveCentralMeridian(province.centralMeridian, project.zone);

  const pointName = targetPoint ? targetPoint.name : 'Tâm ngắm';
  const nodeLabel = targetPoint ? getNodeMeta(targetPoint.nodeType, nodeTypes).label : 'Ghi nhanh';
  const coords = targetPoint
    ? {
        lat: targetPoint.lat,
        lon: targetPoint.lon,
        northing: targetPoint.northing,
        easting: targetPoint.easting,
      }
    : fallbackCoords;
  const isStandaloneTarget = targetPoint
    ? (project.standalonePoints || []).some((p) => p.id === targetPoint.id)
    : isStandaloneMode;

  useEffect(() => {
    if (!open) {
      setRawImage(null);
      setPreviewUrl('');
      setNote('');
      setAnnotations([]);
      setDraftStroke(null);
      setDrawEnabled(false);
      return;
    }
    setNote(targetPoint?.note || '');
  }, [open, targetPoint]);

  useEffect(() => {
    if (!open || !rawImage) return;
    const stamped = renderWatermarkedPhoto({
      imageSource: rawImage,
      projectName: project.name,
      pointName,
      nodeLabel,
      provinceName: province.name,
      centralMeridian: effMeridian,
      zone: project.zone,
      northing: coords.northing,
      easting: coords.easting,
      lat: coords.lat,
      lon: coords.lon,
      isStandalone: isStandaloneTarget,
      note,
      timestamp: Date.now(),
      annotations,
    });
    setPreviewUrl(stamped);
  }, [
    open,
    rawImage,
    note,
    annotations,
    project.name,
    project.zone,
    province.name,
    effMeridian,
    pointName,
    nodeLabel,
    coords.northing,
    coords.easting,
    coords.lat,
    coords.lon,
    isStandaloneTarget,
  ]);

  // Render live draft stroke on overlay canvas while user is dragging
  useEffect(() => {
    const canvas = overlayCanvasRef.current;
    const img = imgRef.current;
    if (!canvas || !img) return;
    const rect = img.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);
    if (draftStroke) {
      drawPhotoAnnotations(ctx, [draftStroke], w, h);
    }
  }, [draftStroke, previewUrl, drawEnabled]);

  if (!open) return null;

  const getNormalizedPoint = (e: React.PointerEvent<HTMLCanvasElement>): { x: number; y: number } => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));
    return { x, y };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawEnabled) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getNormalizedPoint(e);
    setDraftStroke({
      tool: activeTool,
      color: activeColor,
      points: [pt, pt],
    });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawEnabled || !draftStroke) return;
    const pt = getNormalizedPoint(e);
    setDraftStroke((prev) => {
      if (!prev) return null;
      if (prev.tool === 'pen') {
        return { ...prev, points: [...prev.points, pt] };
      }
      return { ...prev, points: [prev.points[0], pt] };
    });
  };

  const handlePointerUp = () => {
    if (!draftStroke) return;
    const start = draftStroke.points[0];
    const end = draftStroke.points[draftStroke.points.length - 1];
    const moved = Math.hypot(end.x - start.x, end.y - start.y) > 0.012;
    if (moved || draftStroke.points.length > 4) {
      setAnnotations((prev) => [...prev, draftStroke]);
    }
    setDraftStroke(null);
  };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const img = await loadImageFromFile(file);
      setAnnotations([]);
      setDraftStroke(null);
      setRawImage(img);
    } catch {
      // ignore invalid file
    }
    e.target.value = '';
  };

  const handleSampleCanvas = () => {
    const canvas = createSampleFieldCanvas(pointName, note || 'Vị trí tim tuyến cấp nước dự kiến');
    setAnnotations([]);
    setDraftStroke(null);
    setRawImage(canvas);
  };

  const handleSave = async () => {
    if (!previewUrl) return;
    setSaving(true);
    try {
      const photo: GeoPhoto = {
        id: `photo_${Date.now()}`,
        projectId: project.id,
        pointId: targetPoint?.id || 'crosshair',
        pointName,
        nodeLabel,
        dataUrl: previewUrl,
        note: note.trim(),
        lat: coords.lat,
        lon: coords.lon,
        northing: coords.northing,
        easting: coords.easting,
        centralMeridian: effMeridian,
        zone: project.zone,
        diameter: '',
        material: '',
        surface: '',
        createdAt: Date.now(),
      };
      await onSavePhoto(photo);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadOnly = () => {
    if (!previewUrl) return;
    const filename = `${pointName}_VN2000_${Date.now()}.jpg`;
    try {
      const parts = previewUrl.split(',');
      const bin = atob(parts[1] || '');
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) {
        bytes[i] = bin.charCodeAt(i);
      }
      const blob = new Blob([bytes], { type: 'image/jpeg' });
      triggerDownload(blob, filename);
    } catch {
      const a = document.createElement('a');
      a.href = previewUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-t-3xl bg-white px-4 pb-safe pt-2 shadow-2xl max-h-[90dvh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-2 h-1 w-9 rounded-full bg-slate-300" />
        <div className="flex items-center justify-between border-b border-slate-100 pb-2">
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-slate-900">Ảnh dấu tọa độ</h2>
            <p className="font-mono text-[10px] tabular-nums text-slate-500">
              {pointName} · X {formatCoordVN(coords.northing, 1)} · Y {formatCoordVN(coords.easting, 1)}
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

        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="sr-only"
          onChange={handleFile}
        />
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="sr-only"
          onChange={handleFile}
        />

        {!previewUrl ? (
          <div className="mt-3 rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-4 text-center">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => cameraInputRef.current?.click()}
                className="flex h-12 items-center justify-center gap-1.5 rounded-xl bg-sky-600 text-xs font-semibold text-white active:scale-[0.98]"
              >
                <Camera className="h-4 w-4" />
                Camera
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex h-12 items-center justify-center gap-1.5 rounded-xl bg-white text-xs font-semibold text-slate-700 ring-1 ring-slate-300 active:bg-slate-100"
              >
                <ImagePlus className="h-4 w-4" />
                Thư viện
              </button>
            </div>
            <button
              type="button"
              onClick={handleSampleCanvas}
              className="mt-3 inline-flex items-center gap-1 text-[11px] font-medium text-sky-700 underline underline-offset-2"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Dùng ảnh mẫu thử watermark
            </button>
          </div>
        ) : (
          <div className="mt-2.5 space-y-2">
            {/* Quick Field Annotation Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2 py-1.5">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setDrawEnabled(true);
                    setActiveTool('arrow');
                  }}
                  title="Vẽ mũi tên chỉ vị trí"
                  className={`inline-flex h-7 items-center gap-1 rounded-lg px-2 text-[10.5px] font-semibold transition ${
                    drawEnabled && activeTool === 'arrow'
                      ? 'bg-rose-600 text-white shadow-2xs'
                      : 'bg-white text-slate-700 ring-1 ring-slate-200'
                  }`}
                >
                  <ArrowUpRight className="h-3.5 w-3.5" />
                  Mũi tên
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDrawEnabled(true);
                    setActiveTool('circle');
                  }}
                  title="Khoanh tròn vị trí"
                  className={`inline-flex h-7 items-center gap-1 rounded-lg px-2 text-[10.5px] font-semibold transition ${
                    drawEnabled && activeTool === 'circle'
                      ? 'bg-rose-600 text-white shadow-2xs'
                      : 'bg-white text-slate-700 ring-1 ring-slate-200'
                  }`}
                >
                  <Circle className="h-3 w-3" />
                  Khoanh
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDrawEnabled(true);
                    setActiveTool('pen');
                  }}
                  title="Vẽ tay tự do"
                  className={`inline-flex h-7 items-center gap-1 rounded-lg px-2 text-[10.5px] font-semibold transition ${
                    drawEnabled && activeTool === 'pen'
                      ? 'bg-rose-600 text-white shadow-2xs'
                      : 'bg-white text-slate-700 ring-1 ring-slate-200'
                  }`}
                >
                  <Pencil className="h-3 w-3" />
                  Vẽ
                </button>
              </div>

              <div className="flex items-center gap-1">
                {ANNOTATION_COLORS.map((c) => (
                  <button
                    key={c.hex}
                    type="button"
                    aria-label={`Màu ${c.label}`}
                    onClick={() => {
                      setActiveColor(c.hex);
                      setDrawEnabled(true);
                    }}
                    className={`h-5 w-5 rounded-full ring-2 transition ${
                      activeColor === c.hex ? 'ring-slate-900 scale-105' : 'ring-white'
                    }`}
                    style={{ backgroundColor: c.hex }}
                  />
                ))}
                {annotations.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={() => setAnnotations((prev) => prev.slice(0, -1))}
                      title="Hoàn tác nét vừa vẽ"
                      aria-label="Hoàn tác nét"
                      className="ml-0.5 flex h-7 w-7 items-center justify-center rounded-lg bg-white text-slate-700 ring-1 ring-slate-200 active:bg-slate-100"
                    >
                      <Undo2 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setAnnotations([])}
                      title="Xóa toàn bộ nét vẽ"
                      aria-label="Xóa nét vẽ"
                      className="flex h-7 w-7 items-center justify-center rounded-lg bg-rose-50 text-rose-600 ring-1 ring-rose-200 active:bg-rose-100"
                    >
                      <Eraser className="h-3.5 w-3.5" />
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Interactive Annotated Image Preview */}
            <div className="flex justify-center overflow-hidden rounded-xl bg-slate-900">
              <div className="relative inline-block max-w-full">
                <img
                  ref={imgRef}
                  src={previewUrl}
                  alt="Ảnh hiện trường"
                  draggable={false}
                  className="block max-h-[38dvh] max-w-full select-none object-contain"
                />
                {drawEnabled && (
                  <canvas
                    ref={overlayCanvasRef}
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onPointerCancel={handlePointerUp}
                    className="absolute inset-0 h-full w-full cursor-crosshair touch-none"
                  />
                )}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="text-[10.5px] text-slate-500">
                {drawEnabled
                  ? 'Kéo tay lên ảnh để vẽ mũi tên / khoanh vùng'
                  : 'Chọn Mũi tên hoặc Khoanh để đánh dấu lên ảnh'}
              </span>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className="font-medium text-sky-700"
                >
                  Chụp lại
                </button>
                <span className="text-slate-300">·</span>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="font-medium text-slate-600"
                >
                  Chọn khác
                </button>
              </div>
            </div>
          </div>
        )}

        <input
          type="text"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Ghi chú in lên ảnh..."
          className="mt-2.5 h-10 w-full rounded-xl border border-slate-300 px-3 text-xs text-slate-900 focus:border-sky-600 focus:outline-none"
        />

        {previewUrl && (
          <div className="mt-3 space-y-1.5">
            {driveAutoUploadActive && (
              <p className="text-center text-[10.5px] font-medium text-emerald-700">
                Sẽ tự động tải lên Google Drive / ThuyLo_GIS_Backup / {project.name}
              </p>
            )}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleDownloadOnly}
                className="flex h-11 items-center justify-center gap-1.5 rounded-xl bg-slate-100 text-xs font-semibold text-slate-800"
              >
                <Download className="h-4 w-4" />
                Tải JPG
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleSave}
                className="flex h-11 items-center justify-center gap-1.5 rounded-xl bg-sky-600 text-xs font-semibold text-white disabled:opacity-60"
              >
                <Save className="h-4 w-4" />
                {saving ? 'Đang lưu...' : driveAutoUploadActive ? 'Lưu & lên Drive' : 'Lưu tuyến'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
