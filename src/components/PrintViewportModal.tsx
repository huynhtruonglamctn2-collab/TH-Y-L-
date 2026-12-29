import {
  FileDown,
  ImageDown,
  Layers,
  Loader2,
  Printer,
  RefreshCw,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  MapViewportCapture,
  ViewportPrintOptions,
  composeViewportPrintCanvas,
  downloadViewportPrintPdf,
  downloadViewportPrintPng,
  triggerNativeViewportPrint,
} from '../utils/mapViewportPrint';
import { NodeMeta, ReferenceLayer, SurveyProject } from '../types/survey';

interface PrintViewportModalProps {
  open: boolean;
  capture: MapViewportCapture | null;
  project: SurveyProject;
  referenceLayers: ReferenceLayer[];
  nodeTypes: NodeMeta[];
  routeColor: string;
  showPointLabels: boolean;
  showPipeLabels: boolean;
  rulerActive?: boolean;
  rulerPoints?: { lat: number; lon: number }[];
  onRecapture: () => void;
  onClose: () => void;
  onNotify: (msg: string, tone?: 'info' | 'warn') => void;
}

export const PrintViewportModal: React.FC<PrintViewportModalProps> = ({
  open,
  capture,
  project,
  referenceLayers,
  nodeTypes,
  routeColor,
  showPointLabels,
  showPipeLabels,
  rulerActive = false,
  rulerPoints = [],
  onRecapture,
  onClose,
  onNotify,
}) => {
  const [paperSize, setPaperSize] = useState<'a4' | 'a3'>('a4');
  const [orientation, setOrientation] = useState<'landscape' | 'portrait'>('landscape');
  const [backgroundMode, setBackgroundMode] = useState<'map' | 'white_cad'>('map');
  const [includeTitleBlock, setIncludeTitleBlock] = useState(true);
  const [includeDxf, setIncludeDxf] = useState(true);
  const [includeObjects, setIncludeObjects] = useState(true);
  const [includePointLabels, setIncludePointLabels] = useState(showPointLabels);
  const [includePipeLabels, setIncludePipeLabels] = useState(showPipeLabels);

  const [rendering, setRendering] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const renderSeqRef = useRef(0);

  useEffect(() => {
    if (open) {
      setIncludePointLabels(showPointLabels);
      setIncludePipeLabels(showPipeLabels);
      if (capture?.basemapHidden) {
        setBackgroundMode('white_cad');
      } else {
        setBackgroundMode('map');
      }
    }
  }, [open, capture?.basemapHidden, showPointLabels, showPipeLabels]);

  const renderSheet = useCallback(async () => {
    if (!open || !capture) return;
    const seq = ++renderSeqRef.current;
    setRendering(true);
    try {
      const opts: ViewportPrintOptions = {
        paperSize,
        orientation,
        backgroundMode,
        includeTitleBlock,
        includeDxf,
        includeObjects,
        showPointLabels: includePointLabels,
        showPipeLabels: includePipeLabels,
      };
      const canvas = await composeViewportPrintCanvas(
        {
          capture,
          project,
          referenceLayers,
          nodeTypes,
          routeColor,
          rulerActive,
          rulerPoints,
        },
        opts
      );
      if (seq !== renderSeqRef.current) return;
      canvasRef.current = canvas;
      setPreviewUrl(canvas.toDataURL('image/jpeg', 0.9));
    } catch {
      if (seq === renderSeqRef.current) {
        onNotify('Không thể dựng bản xem trước in màn hình.', 'warn');
      }
    } finally {
      if (seq === renderSeqRef.current) {
        setRendering(false);
      }
    }
  }, [
    open,
    capture,
    paperSize,
    orientation,
    backgroundMode,
    includeTitleBlock,
    includeDxf,
    includeObjects,
    includePointLabels,
    includePipeLabels,
    project,
    referenceLayers,
    nodeTypes,
    routeColor,
    rulerActive,
    rulerPoints,
    onNotify,
  ]);

  useEffect(() => {
    void renderSheet();
  }, [renderSheet]);

  if (!open) return null;

  const visibleDxfCount = referenceLayers.filter((l) => l.visible).length;

  const handlePrintNow = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      const hiResUrl = canvas.toDataURL('image/png');
      await triggerNativeViewportPrint(hiResUrl, paperSize, orientation);
    } catch {
      onNotify('Không thể mở hộp thoại in — hãy tải PDF hoặc ảnh PNG để in.', 'warn');
    }
  };

  const handleDownloadPdf = async () => {
    const canvas = canvasRef.current;
    if (!canvas || exportingPdf) return;
    setExportingPdf(true);
    try {
      await downloadViewportPrintPdf(canvas, { paperSize, orientation }, project.name);
      onNotify(
        `Đã tạo file PDF khổ ${paperSize.toUpperCase()} (${orientation === 'landscape' ? 'Ngang' : 'Dọc'}) — chọn vị trí để lưu.`
      );
    } catch {
      onNotify('Lỗi khi xuất file PDF.', 'warn');
    } finally {
      setExportingPdf(false);
    }
  };

  const handleDownloadPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    downloadViewportPrintPng(canvas, project.name);
    onNotify('Đã tạo ảnh PNG khung màn hình làm việc — chọn vị trí để lưu.');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="In màn hình đang làm việc"
      className="fixed inset-0 z-[80] flex items-end justify-center bg-slate-950/75 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[94dvh] w-full max-w-4xl flex-col overflow-hidden rounded-t-3xl bg-white text-slate-900 shadow-2xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-slate-900 px-4 py-2.5 text-white">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-sky-500/20 text-sky-300 ring-1 ring-sky-400/40">
              <Printer className="h-4.5 w-4.5" />
            </span>
            <div className="min-w-0">
              <h2 className="truncate text-sm font-bold">In màn hình đang làm việc</h2>
              <p className="truncate text-[11px] text-slate-300">
                Bao gồm bản đồ nền, {visibleDxfCount} lớp DXF đang bật và toàn bộ nút/ống đang vẽ
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={onRecapture}
              title="Chụp lại đúng khung bản đồ hiện tại"
              className="flex h-8 items-center gap-1 rounded-lg bg-white/10 px-2.5 text-[11px] font-semibold text-sky-200 hover:bg-white/20 active:scale-95"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${rendering ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Chụp lại</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng"
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 text-slate-200 hover:bg-white/20"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Controls Bar */}
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-50 px-3.5 py-2 text-[11px]">
          {/* Paper size */}
          <div className="inline-flex rounded-lg bg-white p-0.5 ring-1 ring-slate-200">
            {(['a4', 'a3'] as const).map((sz) => (
              <button
                key={sz}
                type="button"
                onClick={() => setPaperSize(sz)}
                className={`h-7 rounded-md px-2.5 font-mono text-[11px] font-bold uppercase transition ${
                  paperSize === sz ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {sz}
              </button>
            ))}
          </div>

          {/* Paper orientation */}
          <div className="inline-flex rounded-lg bg-white p-0.5 ring-1 ring-slate-200">
            <button
              type="button"
              onClick={() => setOrientation('landscape')}
              className={`h-7 rounded-md px-2.5 font-semibold transition ${
                orientation === 'landscape'
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              Khổ ngang
            </button>
            <button
              type="button"
              onClick={() => setOrientation('portrait')}
              className={`h-7 rounded-md px-2.5 font-semibold transition ${
                orientation === 'portrait'
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              Khổ dọc
            </button>
          </div>

          {/* Background mode */}
          <div className="inline-flex rounded-lg bg-white p-0.5 ring-1 ring-slate-200">
            <button
              type="button"
              onClick={() => setBackgroundMode('map')}
              className={`h-7 rounded-md px-2.5 font-semibold transition ${
                backgroundMode === 'map'
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              Có bản đồ nền
            </button>
            <button
              type="button"
              onClick={() => setBackgroundMode('white_cad')}
              className={`h-7 rounded-md px-2.5 font-semibold transition ${
                backgroundMode === 'white_cad'
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              Nền trắng CAD/DXF
            </button>
          </div>

          {/* Layer checkboxes */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setIncludeDxf((v) => !v)}
              className={`inline-flex h-7 items-center gap-1 rounded-lg px-2 font-semibold ring-1 transition ${
                includeDxf
                  ? 'bg-indigo-50 text-indigo-800 ring-indigo-300'
                  : 'bg-white text-slate-400 ring-slate-200 line-through'
              }`}
            >
              <Layers className="h-3 w-3" />
              DXF ({visibleDxfCount})
            </button>
            <button
              type="button"
              onClick={() => setIncludeObjects((v) => !v)}
              className={`inline-flex h-7 items-center gap-1 rounded-lg px-2 font-semibold ring-1 transition ${
                includeObjects
                  ? 'bg-sky-50 text-sky-800 ring-sky-300'
                  : 'bg-white text-slate-400 ring-slate-200 line-through'
              }`}
            >
              Nút & Ống
            </button>
            <button
              type="button"
              onClick={() => setIncludeTitleBlock((v) => !v)}
              className={`inline-flex h-7 items-center gap-1 rounded-lg px-2 font-semibold ring-1 transition ${
                includeTitleBlock
                  ? 'bg-slate-900/10 text-slate-900 ring-slate-300'
                  : 'bg-white text-slate-400 ring-slate-200 line-through'
              }`}
            >
              Khung tên & VN-2000
            </button>
            <button
              type="button"
              onClick={() => setIncludePointLabels((v) => !v)}
              className={`inline-flex h-7 items-center gap-1 rounded-lg px-2 font-semibold ring-1 transition ${
                includePointLabels
                  ? 'bg-slate-900/10 text-slate-900 ring-slate-300'
                  : 'bg-white text-slate-400 ring-slate-200 line-through'
              }`}
            >
              Nhãn nút
            </button>
            <button
              type="button"
              onClick={() => setIncludePipeLabels((v) => !v)}
              className={`inline-flex h-7 items-center gap-1 rounded-lg px-2 font-semibold ring-1 transition ${
                includePipeLabels
                  ? 'bg-slate-900/10 text-slate-900 ring-slate-300'
                  : 'bg-white text-slate-400 ring-slate-200 line-through'
              }`}
            >
              Nhãn ống
            </button>
          </div>
        </div>

        {/* Preview Canvas Stage */}
        <div className="relative flex min-h-[240px] flex-1 items-center justify-center overflow-auto bg-slate-200/90 p-3 sm:p-4">
          {rendering && (
            <div className="absolute inset-0 z-10 flex items-center justify-center bg-slate-900/20 backdrop-blur-[1px]">
              <div className="flex items-center gap-2 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white shadow-xl">
                <Loader2 className="h-4 w-4 animate-spin text-sky-400" />
                Đang dựng bản in độ phân giải cao...
              </div>
            </div>
          )}
          {previewUrl ? (
            <img
              src={previewUrl}
              alt="Xem trước bản in màn hình làm việc"
              className="max-h-[56dvh] w-auto max-w-full rounded-lg bg-white shadow-xl ring-1 ring-slate-400/50"
            />
          ) : (
            <div className="text-xs font-medium text-slate-500">Đang chuẩn bị bản xem trước...</div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex flex-col gap-2 border-t border-slate-200 bg-white px-4 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <span className="text-[11px] leading-snug text-slate-500">
            <span className="sm:hidden">
              Không có máy in trên điện thoại? Bấm <strong>Xuất PDF</strong> để lưu hoặc gửi Zalo đi in.
            </span>
            <span className="hidden sm:inline">
              Gợi ý: chọn <strong>Nền trắng CAD/DXF</strong> nếu muốn in giấy rõ nét, hoặc bấm{' '}
              <strong>Xuất PDF</strong> để lưu bản in mang đi in.
            </span>
          </span>
          <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center sm:justify-end">
            <button
              type="button"
              disabled={!previewUrl || rendering || exportingPdf}
              onClick={() => void handleDownloadPdf()}
              className="col-span-2 flex h-11 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-700 active:scale-[0.98] disabled:opacity-50 sm:order-2 sm:col-span-1 sm:h-10"
            >
              {exportingPdf ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <FileDown className="h-4 w-4" />
              )}
              Xuất PDF ({paperSize.toUpperCase()})
            </button>
            <button
              type="button"
              disabled={!previewUrl || rendering}
              onClick={handleDownloadPng}
              className="flex h-10 items-center justify-center gap-1.5 rounded-xl bg-slate-100 px-3 text-xs font-bold text-slate-800 ring-1 ring-slate-200 transition hover:bg-slate-200 active:scale-[0.98] disabled:opacity-50 sm:order-1"
            >
              <ImageDown className="h-4 w-4 text-slate-700" />
              Tải ảnh PNG
            </button>
            <button
              type="button"
              disabled={!previewUrl || rendering}
              onClick={() => void handlePrintNow()}
              className="flex h-10 items-center justify-center gap-1.5 rounded-xl bg-sky-600 px-4 text-xs font-bold text-white shadow-sm transition hover:bg-sky-700 active:scale-[0.98] disabled:opacity-50 sm:order-3"
            >
              <Printer className="h-4 w-4" />
              In ngay
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
