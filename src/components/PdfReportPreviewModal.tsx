import {
  AlertTriangle,
  Check,
  FileDown,
  GitBranch,
  Loader2,
  Map as MapIcon,
  RefreshCw,
  RotateCcw,
  Tag,
  Waypoints,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { GeoPhoto, SurfaceMeta, SurveyProject } from '../types/survey';
import {
  BuiltPdfReport,
  PdfMapStyle,
  buildProjectPdfReport,
  classifyProjectForReport,
  downloadPdfFromCanvases,
} from '../utils/pdfReport';
import { resolveProjectPipeLinks } from '../utils/pipeMedia';

interface PdfReportPreviewModalProps {
  project: SurveyProject;
  photos: GeoPhoto[];
  routeColor: string;
  customSurfaces?: SurfaceMeta[];
  onClose: () => void;
  onExported: () => void;
}

export const PdfReportPreviewModal: React.FC<PdfReportPreviewModalProps> = ({
  project,
  photos,
  routeColor,
  customSurfaces = [],
  onClose,
  onExported,
}) => {
  const [mapStyle, setMapStyle] = useState<PdfMapStyle>('osm');
  const [showLabels, setShowLabels] = useState(true);
  const [showPipesOnMap, setShowPipesOnMap] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  const [showRouteConfig, setShowRouteConfig] = useState(false);

  // Committed route/branch overrides applied to rendered PDF canvases
  const [appliedMainEndpoints, setAppliedMainEndpoints] = useState<{
    startId: string;
    endId: string;
  } | null>(null);
  const [appliedBranchNames, setAppliedBranchNames] = useState<Record<string, string>>({});

  // Draft editing state inside the Tuyến & Nhánh panel (applied on button click to avoid tile refetch on each keystroke)
  const [mainMode, setMainMode] = useState<'auto' | 'manual'>('auto');
  const [draftStartId, setDraftStartId] = useState<string>('');
  const [draftEndId, setDraftEndId] = useState<string>('');
  const [draftBranchNames, setDraftBranchNames] = useState<Record<string, string>>({});

  const [loading, setLoading] = useState(true);
  const [progressMsg, setProgressMsg] = useState('Đang tải nền bản đồ đường phố OSM...');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [report, setReport] = useState<BuiltPdfReport | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);

  const pageRefs = useRef<(HTMLDivElement | null)[]>([]);
  const renderSeqRef = useRef(0);

  // Linked points eligible for manual Tuyến chính start/end selection
  const linkedPoints = useMemo(() => {
    const resolved = resolveProjectPipeLinks(project);
    if (resolved.length === 0) return [];
    const idSet = new Set<string>();
    for (const rl of resolved) {
      idSet.add(rl.fromPoint.id);
      idSet.add(rl.toPoint.id);
    }
    return project.points.filter((pt) => idSet.has(pt.id));
  }, [project]);

  const canPickManualMain = Boolean(project.unifiedGraph) && linkedPoints.length >= 2;

  // Live lightweight classification preview for the Tuyến & Nhánh drawer
  const draftMainEndpoints = useMemo(() => {
    if (mainMode !== 'manual' || !draftStartId || !draftEndId || draftStartId === draftEndId) {
      return null;
    }
    return { startId: draftStartId, endId: draftEndId };
  }, [mainMode, draftStartId, draftEndId]);

  const draftClassification = useMemo(
    () =>
      classifyProjectForReport(project, true, {
        customMainEndpoints: draftMainEndpoints,
        branchNameOverrides: draftBranchNames,
      }),
    [project, draftMainEndpoints, draftBranchNames]
  );

  // Check if selected start & end actually produced a path starting/ending with those nodes
  const manualPathMismatch = useMemo(() => {
    if (!draftMainEndpoints) return false;
    const pts = draftClassification.mainPoints;
    if (pts.length < 2) return true;
    return pts[0].id !== draftMainEndpoints.startId || pts[pts.length - 1].id !== draftMainEndpoints.endId;
  }, [draftMainEndpoints, draftClassification]);

  const hasCustomRouteConfig =
    Boolean(appliedMainEndpoints) ||
    Object.values(appliedBranchNames).some((v) => v.trim().length > 0);

  const generatePreview = useCallback(async () => {
    const seq = ++renderSeqRef.current;
    setLoading(true);
    setErrorMsg(null);
    setProgressMsg('Đang tải nền bản đồ đường phố OSM...');

    try {
      const built = await buildProjectPdfReport(project, photos, {
        routeColor,
        mapStyle,
        showLabels,
        showPipesOnMap,
        connectUnlinkedMain: true,
        customMainEndpoints: appliedMainEndpoints,
        branchNameOverrides: appliedBranchNames,
        customSurfaces,
        onProgress: (msg) => {
          if (renderSeqRef.current === seq) setProgressMsg(msg);
        },
      });
      if (renderSeqRef.current !== seq) return;
      setReport(built);
    } catch {
      if (renderSeqRef.current !== seq) return;
      setErrorMsg('Không thể tạo bản xem trước báo cáo. Vui lòng thử lại.');
    } finally {
      if (renderSeqRef.current === seq) {
        setLoading(false);
      }
    }
  }, [
    project,
    photos,
    routeColor,
    mapStyle,
    showLabels,
    showPipesOnMap,
    appliedMainEndpoints,
    appliedBranchNames,
    customSurfaces,
  ]);

  useEffect(() => {
    void generatePreview();
  }, [generatePreview, reloadNonce]);

  const handleOpenRouteConfig = () => {
    setShowRouteConfig((prev) => {
      const next = !prev;
      if (next && canPickManualMain && !draftStartId && !draftEndId) {
        const curMain = report?.network.mainPoints || [];
        if (curMain.length >= 2) {
          setDraftStartId(curMain[0].id);
          setDraftEndId(curMain[curMain.length - 1].id);
        } else if (linkedPoints.length >= 2) {
          setDraftStartId(linkedPoints[0].id);
          setDraftEndId(linkedPoints[linkedPoints.length - 1].id);
        }
      }
      return next;
    });
  };

  const handleApplyRouteConfig = () => {
    setAppliedMainEndpoints(draftMainEndpoints);
    const cleaned: Record<string, string> = {};
    for (const [k, v] of Object.entries(draftBranchNames)) {
      if (v.trim()) cleaned[k] = v.trim();
    }
    setAppliedBranchNames(cleaned);
    setShowRouteConfig(false);
  };

  const handleResetRouteConfig = () => {
    setMainMode('auto');
    setDraftBranchNames({});
    setAppliedMainEndpoints(null);
    setAppliedBranchNames({});
  };

  const handleDownloadPdf = () => {
    if (!report || downloading) return;
    setDownloading(true);
    try {
      downloadPdfFromCanvases(report.pages, project.name, report.previewUrls);
      onExported();
    } finally {
      setDownloading(false);
    }
  };

  const scrollToPage = (idx: number) => {
    pageRefs.current[idx]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const net = report?.network;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-950/95 text-white backdrop-blur-sm">
      {/* Top Bar */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-800 bg-slate-900 px-3 py-2.5 pt-safe">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng xem trước"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-800 text-slate-200 active:bg-slate-700"
          >
            <X className="h-4.5 w-4.5" />
          </button>
          <div className="min-w-0">
            <div className="truncate text-xs font-bold text-white sm:text-sm">
              Xem trước báo cáo PDF
            </div>
            <div className="truncate font-mono text-[10px] text-slate-400">
              {report
                ? `${report.pages.length} trang A4 · Chính ${net?.mainPoints.length ?? 0} · Nhánh ${net?.branches.length ?? 0} · Độc lập ${net?.standalonePoints.length ?? 0} · Ống ${net?.pipes.length ?? 0}`
                : project.name}
            </div>
          </div>
        </div>

        <button
          type="button"
          disabled={loading || !report || downloading}
          onClick={handleDownloadPdf}
          className="flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-rose-600 px-3 text-xs font-bold text-white shadow-sm active:scale-[0.98] disabled:opacity-50"
        >
          {downloading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <FileDown className="h-3.5 w-3.5" />
          )}
          Xuất PDF
        </button>
      </div>

      {/* Preview Controls Strip */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900/85 px-3 py-2">
        {/* Map Basemap Style Selector */}
        <div className="flex items-center gap-1 rounded-xl bg-slate-800 p-0.5">
          <button
            type="button"
            onClick={() => setMapStyle('osm')}
            className={`flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] font-semibold transition ${
              mapStyle === 'osm' ? 'bg-sky-600 text-white' : 'text-slate-300 hover:text-white'
            }`}
          >
            <MapIcon className="h-3 w-3" />
            OSM Đường phố
          </button>
          <button
            type="button"
            onClick={() => setMapStyle('osm-light')}
            className={`h-7 rounded-lg px-2 text-[11px] font-semibold transition ${
              mapStyle === 'osm-light' ? 'bg-sky-600 text-white' : 'text-slate-300 hover:text-white'
            }`}
          >
            OSM Sáng
          </button>
          <button
            type="button"
            onClick={() => setMapStyle('grid')}
            className={`h-7 rounded-lg px-2 text-[11px] font-semibold transition ${
              mapStyle === 'grid' ? 'bg-sky-600 text-white' : 'text-slate-300 hover:text-white'
            }`}
          >
            Lưới kỹ thuật
          </button>
        </div>

        {/* Display Toggles & Zoom */}
        <div className="flex flex-wrap items-center gap-1.5">
          {(canPickManualMain || (net && net.branches.length > 0)) && (
            <button
              type="button"
              onClick={handleOpenRouteConfig}
              className={`relative flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] font-semibold ring-1 transition ${
                showRouteConfig || hasCustomRouteConfig
                  ? 'bg-amber-600 text-white ring-amber-400'
                  : 'bg-slate-800/70 text-slate-200 ring-slate-700'
              }`}
            >
              <GitBranch className="h-3 w-3" />
              Tuyến & Nhánh
              {hasCustomRouteConfig && (
                <span className="ml-0.5 h-1.5 w-1.5 rounded-full bg-white" />
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowLabels((v) => !v)}
            className={`flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] font-semibold ring-1 transition ${
              showLabels
                ? 'bg-slate-700 text-white ring-slate-500'
                : 'bg-slate-800/70 text-slate-400 ring-slate-700'
            }`}
          >
            <Tag className="h-3 w-3" />
            Nhãn cọc
          </button>

          {net && net.resolvedLinks.length > 0 && (
            <button
              type="button"
              onClick={() => setShowPipesOnMap((v) => !v)}
              className={`flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] font-semibold ring-1 transition ${
                showPipesOnMap
                  ? 'bg-teal-600 text-white ring-teal-400'
                  : 'bg-slate-800/70 text-slate-400 ring-slate-700'
              }`}
            >
              <Waypoints className="h-3 w-3" />
              Phủ ống lên map
            </button>
          )}

          <button
            type="button"
            onClick={() => setZoomed((v) => !v)}
            title={zoomed ? 'Thu gọn vừa khung' : 'Phóng to kiểm tra chi tiết'}
            className="flex h-7 items-center gap-1 rounded-lg bg-slate-800 px-2 text-[11px] font-semibold text-slate-200 ring-1 ring-slate-700 active:bg-slate-700"
          >
            {zoomed ? <ZoomOut className="h-3.5 w-3.5" /> : <ZoomIn className="h-3.5 w-3.5" />}
            {zoomed ? 'Vừa khung' : 'Phóng to'}
          </button>

          <button
            type="button"
            disabled={loading}
            onClick={() => setReloadNonce((n) => n + 1)}
            title="Tải lại bản đồ & làm mới xem trước"
            className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-800 text-slate-300 ring-1 ring-slate-700 active:bg-slate-700 disabled:opacity-40"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Collapsible Tuyến chính & Đặt tên nhánh Configuration Panel */}
      {showRouteConfig && (
        <div className="shrink-0 border-b border-slate-700 bg-slate-900 px-3 py-3 text-xs">
          <div className="mx-auto max-w-[780px] space-y-3">
            {/* Main Route Selection */}
            {canPickManualMain && (
              <div className="rounded-xl border border-slate-700/80 bg-slate-800/70 p-2.5">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="font-bold text-slate-100">1. Chỉ định Tuyến chính</div>
                  <div className="flex items-center gap-1 rounded-lg bg-slate-900 p-0.5">
                    <button
                      type="button"
                      onClick={() => setMainMode('auto')}
                      className={`rounded-md px-2 py-1 text-[11px] font-semibold ${
                        mainMode === 'auto' ? 'bg-sky-600 text-white' : 'text-slate-400'
                      }`}
                    >
                      Tự động
                    </button>
                    <button
                      type="button"
                      onClick={() => setMainMode('manual')}
                      className={`rounded-md px-2 py-1 text-[11px] font-semibold ${
                        mainMode === 'manual' ? 'bg-sky-600 text-white' : 'text-slate-400'
                      }`}
                    >
                      Chọn đầu – cuối
                    </button>
                  </div>
                </div>

                {mainMode === 'manual' ? (
                  <div className="space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="mb-1 block text-[10.5px] font-semibold text-slate-400">
                          Cọc đầu tuyến chính
                        </label>
                        <select
                          value={draftStartId}
                          onChange={(e) => setDraftStartId(e.target.value)}
                          className="h-8 w-full rounded-lg border border-slate-600 bg-slate-900 px-2 font-mono text-xs text-white focus:border-sky-500 focus:outline-none"
                        >
                          {linkedPoints.map((pt) => (
                            <option key={`st-${pt.id}`} value={pt.id}>
                              {pt.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-[10.5px] font-semibold text-slate-400">
                          Cọc cuối tuyến chính
                        </label>
                        <select
                          value={draftEndId}
                          onChange={(e) => setDraftEndId(e.target.value)}
                          className="h-8 w-full rounded-lg border border-slate-600 bg-slate-900 px-2 font-mono text-xs text-white focus:border-sky-500 focus:outline-none"
                        >
                          {linkedPoints.map((pt) => (
                            <option key={`en-${pt.id}`} value={pt.id}>
                              {pt.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    {draftStartId === draftEndId ? (
                      <div className="text-[11px] text-amber-300">
                        Vui lòng chọn 2 cọc đầu và cuối khác nhau.
                      </div>
                    ) : manualPathMismatch ? (
                      <div className="text-[11px] text-amber-300">
                        Hai cọc này chưa nối thông ống với nhau — sẽ dùng tuyến tự động.
                      </div>
                    ) : (
                      <div className="truncate font-mono text-[11px] text-sky-300">
                        Tuyến chính ({draftClassification.mainPoints.length} cọc):{' '}
                        {draftClassification.mainPoints.map((p) => p.name).join(' → ')}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="truncate font-mono text-[11px] text-slate-300">
                    Đang tự động chọn trục dài nhất ({draftClassification.mainPoints.length} cọc):{' '}
                    {draftClassification.mainPoints.map((p) => p.name).join(' → ')}
                  </div>
                )}
              </div>
            )}

            {/* Branch Name Editor */}
            {draftClassification.branches.length > 0 && (
              <div className="rounded-xl border border-slate-700/80 bg-slate-800/70 p-2.5">
                <div className="mb-2 flex items-center justify-between">
                  <div className="font-bold text-slate-100">
                    2. Đặt tên các Tuyến nhánh ({draftClassification.branches.length} nhánh)
                  </div>
                  <span className="text-[10.5px] text-slate-400">
                    VD: Nhánh Thủ Khoa Huân, Nhánh Cao Thắng
                  </span>
                </div>
                <div className="grid max-h-40 grid-cols-1 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-2">
                  {draftClassification.branches.map((br) => {
                    const startName = br.points[0]?.name || '?';
                    const endName = br.points[br.points.length - 1]?.name || '?';
                    return (
                      <div
                        key={br.signature}
                        className="flex items-center gap-2 rounded-lg bg-slate-900/90 px-2 py-1.5 ring-1 ring-slate-700/80"
                      >
                        <span
                          className="h-3 w-3 shrink-0 rounded-full ring-2 ring-white/25"
                          style={{ backgroundColor: br.color }}
                        />
                        <span className="shrink-0 font-mono text-[10.5px] text-slate-400">
                          {startName}→{endName}
                        </span>
                        <input
                          type="text"
                          value={draftBranchNames[br.signature] ?? ''}
                          onChange={(e) =>
                            setDraftBranchNames((prev) => ({
                              ...prev,
                              [br.signature]: e.target.value,
                            }))
                          }
                          placeholder={br.name}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleApplyRouteConfig();
                          }}
                          className="min-w-0 flex-1 bg-transparent text-xs font-semibold text-white placeholder:text-slate-500 focus:outline-none"
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Actions */}
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleResetRouteConfig}
                className="flex h-8 items-center gap-1 rounded-lg bg-slate-800 px-2.5 text-[11px] font-semibold text-slate-300 ring-1 ring-slate-700 active:bg-slate-700"
              >
                <RotateCcw className="h-3 w-3" />
                Đặt lại tự động
              </button>
              <button
                type="button"
                onClick={handleApplyRouteConfig}
                className="flex h-8 items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 text-xs font-bold text-white shadow-sm active:scale-[0.98]"
              >
                <Check className="h-3.5 w-3.5" />
                Cập nhật xem trước PDF
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Offline / Fallback Tile Warning */}
      {!loading && report?.mapTileStatus === 'offline-fallback' && mapStyle !== 'grid' && (
        <div className="flex shrink-0 items-center justify-between gap-2 bg-amber-500/20 px-3 py-1.5 text-[11px] text-amber-200 border-b border-amber-500/30">
          <div className="flex items-center gap-1.5">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-400" />
            <span>Không tải được nền OSM (kiểm tra mạng). Đang hiển thị tạm nền lưới kỹ thuật.</span>
          </div>
          <button
            type="button"
            onClick={() => setReloadNonce((n) => n + 1)}
            className="shrink-0 rounded-md bg-amber-400 px-2 py-0.5 text-[10.5px] font-bold text-slate-950"
          >
            Thử lại
          </button>
        </div>
      )}

      {/* Main Scrollable A4 Preview Canvas Area */}
      <div className="relative flex-1 overflow-auto bg-slate-800/75 px-3 py-4 sm:px-6">
        {loading && (
          <div className="sticky top-4 z-10 mx-auto mb-3 flex w-fit items-center gap-2 rounded-xl bg-slate-900/95 px-4 py-2 text-xs font-semibold text-sky-300 shadow-lg ring-1 ring-sky-500/40">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>{progressMsg}</span>
          </div>
        )}

        {errorMsg && !loading ? (
          <div className="mx-auto mt-10 max-w-md rounded-2xl bg-slate-900 p-5 text-center ring-1 ring-rose-500/40">
            <p className="text-sm font-semibold text-rose-300">{errorMsg}</p>
            <button
              type="button"
              onClick={() => setReloadNonce((n) => n + 1)}
              className="mt-3 rounded-xl bg-sky-600 px-4 py-2 text-xs font-bold text-white"
            >
              Thử tạo lại
            </button>
          </div>
        ) : report ? (
          <div
            className={`mx-auto flex flex-col items-center gap-5 pb-10 ${
              zoomed ? 'w-[165%] max-w-none sm:w-[1100px]' : 'w-full max-w-[780px]'
            }`}
          >
            {report.previewUrls.map((url, idx) => (
              <div
                key={`pdf-page-${idx}`}
                ref={(el) => {
                  pageRefs.current[idx] = el;
                }}
                className="w-full"
              >
                <div className="mb-1.5 flex items-center justify-between px-1 text-[11px] font-semibold text-slate-300">
                  <span>
                    Trang {idx + 1} / {report.previewUrls.length}
                    {idx === 0 ? ' — Mặt bằng OSM & Trắc dọc' : ''}
                  </span>
                  <span className="font-mono text-[10px] text-slate-400">A4 · 150 DPI</span>
                </div>
                <div className="overflow-hidden rounded-lg bg-white shadow-2xl ring-1 ring-black/25">
                  <img
                    src={url}
                    alt={`Trang báo cáo ${idx + 1}`}
                    className="block h-auto w-full select-none"
                  />
                </div>
              </div>
            ))}
          </div>
        ) : null}
      </div>

      {/* Quick Page Jump Strip (when multi-page) */}
      {report && report.previewUrls.length > 1 && (
        <div className="flex shrink-0 items-center justify-center gap-1.5 overflow-x-auto border-t border-slate-800 bg-slate-900 px-3 py-2 pb-safe">
          {report.previewUrls.map((_, idx) => (
            <button
              key={`jump-${idx}`}
              type="button"
              onClick={() => scrollToPage(idx)}
              className="h-7 min-w-8 rounded-lg bg-slate-800 px-2 font-mono text-[11px] font-bold text-slate-200 ring-1 ring-slate-700 active:bg-sky-600 active:text-white"
            >
              T{idx + 1}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
