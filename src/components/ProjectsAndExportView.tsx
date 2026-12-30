import {
  AlertTriangle,
  Archive,
  Check,
  Compass,
  Download,
  Eye,
  EyeOff,
  FileCode2,
  FileDown,
  FileSpreadsheet,
  FileText,
  Film,
  FolderPlus,
  GitBranch,
  Globe2,
  Hash,
  Layers,
  Link2,
  MapPin,
  Merge,
  Move,
  Palette,
  Pencil,
  Play,
  Plus,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import React, { useMemo, useRef, useState } from 'react';
import { getProvinceById } from '../data/vnProvinces';
import {
  GeoPhoto,
  NodeMeta,
  PipeMediaItem,
  ReferenceLayer,
  STANDALONE_ROUTE_ID,
  SurfaceMeta,
  SurveyPoint,
  SurveyProject,
} from '../types/survey';
import { getNodeMeta } from '../utils/nodeTypes';
import {
  buildLinkPipeKey,
  formatFileSize,
  formatVideoDuration,
  resolveProjectPipeLinks,
} from '../utils/pipeMedia';
import { getAllSurfaces, getSurfaceMeta, resolveSurfaceShortLabel } from '../utils/surfaces';
import { NodeShapeBadge } from './NodeShapeIcon';
import { PipeMediaLightbox } from './PipeMediaSection';
import {
  exportProjectCSV,
  exportProjectDXF,
  exportProjectEpanetINP,
  exportProjectExcel,
  exportProjectKML,
  exportProjectKMZ,
} from '../utils/exporters';
import {
  computeNetworkQuantitySummary,
  computePipeLinkLength,
  computeRouteStats,
  formatDistance,
} from '../utils/geometry';
import { DriveBackupSummary } from '../utils/googleDriveSync';
import {
  exportProjectPackageZip,
  ImportedPackageData,
  parseProjectPackageZip,
} from '../utils/packageIO';
import { exportProjectPdfReport } from '../utils/pdfReport';
import { parseReferenceLayerFile } from '../utils/referenceLayers';
import { formatCoordVN, formatMeridianLabel, getEffectiveCentralMeridian } from '../utils/vn2000';
import { User } from 'firebase/auth';
import { CloudSyncCard } from './CloudSyncCard';
import { DxfImportModal } from './DxfImportModal';
import { ElevationProfileCard } from './ElevationProfileCard';
import { MergeProjectsModal } from './MergeProjectsModal';
import { NetworkQaModal } from './NetworkQaModal';
import { PdfReportPreviewModal } from './PdfReportPreviewModal';
import { DXF_COLOR_PRESETS, parseDxfText, ParsedDxfDocument } from '../utils/dxfImport';
import { auditProjectNetwork } from '../utils/networkTools';

type PanelTab = 'points' | 'quantities' | 'export' | 'photos' | 'projects';

interface ProjectsAndExportViewProps {
  initialTab?: PanelTab;
  projects: SurveyProject[];
  activeProject: SurveyProject;
  activeRouteId: 'main' | string;
  activePoints: SurveyPoint[];
  photos: GeoPhoto[];
  pipeMedia?: PipeMediaItem[];
  customSurfaces: SurfaceMeta[];
  nodeTypes?: NodeMeta[];
  routeColor?: string;
  onSelectRoute: (routeId: 'main' | string) => void;
  onCreateBranch: (parentPoint?: SurveyPoint) => void;
  onDeleteBranch: (branchId: string) => void;
  onClearMainRoute: () => void;
  onClearStandalonePoints: () => void;
  onFetchElevations?: () => Promise<void>;
  onInsertPointAfter: (point: SurveyPoint) => void;
  onAddReferenceLayer: (layer: ReferenceLayer) => void;
  onUpdateReferenceLayer?: (layerId: string, patch: Partial<ReferenceLayer>) => void;
  onToggleReferenceLayer: (layerId: string) => void;
  onDeleteReferenceLayer: (layerId: string) => void;
  onFocusReferenceLayer: (layer: ReferenceLayer) => void;
  onSelectProject: (projectId: string) => void;
  onCreateProject: (name: string, notes: string) => void;
  onUpdateProjectMeta: (projectId: string, name: string, notes: string) => void;
  onDeleteProject: (projectId: string) => void;
  onLoadSampleProject: () => void;
  onFocusPoint: (pt: SurveyPoint) => void;
  onEditPoint: (pt: SurveyPoint) => void;
  onEditSegment: (routeId: 'main' | string, toPointId: string) => void;
  onEditPipeLink?: (linkId: string) => void;
  onStartConnectPipe?: (pt: SurveyPoint) => void;
  onRepositionPoint: (pt: SurveyPoint) => void;
  onStartStakeout?: (pt: SurveyPoint) => void;
  onRenumberRoute?: (mode: 'normal_only' | 'all_by_type' | 'topology_normal' | 'topology_all') => void;
  onMergeProjects?: (opts: {
    selectedProjectIds: string[];
    mergedName: string;
    baseProjectId: string;
  }) => Promise<void>;
  onDeletePhoto: (photoId: string) => void;
  onDeletePipeMedia?: (mediaId: string) => Promise<void>;
  onOpenRdp: () => void;
  onImportPackage: (data: ImportedPackageData, strategy: 'overwrite' | 'merge' | 'copy') => Promise<void>;
  cloudUser: User | null;
  onOpenOuterSignIn: () => void;
  onSwitchAccount: () => void;
  onCloudSignOut: () => void;
  driveAutoUploadPhotos: boolean;
  onToggleDriveAutoUpload: (enabled: boolean) => void;
  driveRootLink: string | null;
  driveBackups: DriveBackupSummary[];
  driveBusy: boolean;
  driveProgress: string | null;
  driveError: string | null;
  onRefreshDrive: () => void;
  onBackupActiveToDrive: () => void;
  onRestoreFromDrive: (backup: DriveBackupSummary) => void;
  onDeleteDriveBackup: (backup: DriveBackupSummary) => void;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

export const ProjectsAndExportView: React.FC<ProjectsAndExportViewProps> = ({
  initialTab = 'points',
  projects,
  activeProject,
  activeRouteId,
  activePoints,
  photos,
  pipeMedia = [],
  customSurfaces,
  nodeTypes,
  routeColor = '#0EA5E9',
  onSelectRoute,
  onCreateBranch,
  onDeleteBranch,
  onClearMainRoute,
  onClearStandalonePoints,
  onFetchElevations,
  onInsertPointAfter,
  onAddReferenceLayer,
  onUpdateReferenceLayer,
  onToggleReferenceLayer,
  onDeleteReferenceLayer,
  onFocusReferenceLayer,
  onSelectProject,
  onCreateProject,
  onUpdateProjectMeta,
  onDeleteProject,
  onLoadSampleProject,
  onFocusPoint,
  onEditPoint,
  onEditSegment,
  onEditPipeLink,
  onStartConnectPipe,
  onRepositionPoint,
  onStartStakeout,
  onRenumberRoute,
  onMergeProjects,
  onDeletePhoto,
  onDeletePipeMedia,
  onOpenRdp,
  onImportPackage,
  cloudUser,
  onOpenOuterSignIn,
  onSwitchAccount,
  onCloudSignOut,
  driveAutoUploadPhotos,
  onToggleDriveAutoUpload,
  driveRootLink,
  driveBackups,
  driveBusy,
  driveProgress,
  driveError,
  onRefreshDrive,
  onBackupActiveToDrive,
  onRestoreFromDrive,
  onDeleteDriveBackup,
  onClose,
  onNotify,
}) => {
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const refLayerInputRef = useRef<HTMLInputElement | null>(null);
  const [tab, setTab] = useState<PanelTab>(initialTab);
  const [listSubTab, setListSubTab] = useState<'nodes' | 'pipes'>('nodes');
  const [pointQuery, setPointQuery] = useState('');
  const [pointFilter, setPointFilter] = useState<'all' | 'special' | 'normal'>('all');
  const [expandedPointId, setExpandedPointId] = useState<string | null>(null);
  const [showNewForm, setShowNewForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newNotes, setNewNotes] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [dxfSwapAxes, setDxfSwapAxes] = useState(true);
  const [showPdfPreview, setShowPdfPreview] = useState(false);
  const [dxfTextHeight, setDxfTextHeight] = useState(2.2);
  const [inpCoordSystem, setInpCoordSystem] = useState<'vn2000' | 'wgs84'>('vn2000');
  const [inpDiameterMode, setInpDiameterMode] = useState<'inner' | 'nominal'>('inner');
  const [inpHeadloss, setInpHeadloss] = useState<'H-W' | 'D-W'>('H-W');
  const [inpSubtractBurial, setInpSubtractBurial] = useState(false);
  const [exportingKmz, setExportingKmz] = useState(false);
  const [exportingZip, setExportingZip] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [pendingImport, setPendingImport] = useState<{
    data: ImportedPackageData;
    existing: SurveyProject;
  } | null>(null);
  const [confirmDeleteRoute, setConfirmDeleteRoute] = useState<
    | { kind: 'main'; count: number }
    | { kind: 'standalone'; count: number }
    | { kind: 'branch'; id: string; name: string; count: number }
    | null
  >(null);
  const [pendingDeleteProject, setPendingDeleteProject] = useState<SurveyProject | null>(null);
  const [showRenumberModal, setShowRenumberModal] = useState(false);
  const [showMergeModal, setShowMergeModal] = useState(false);
  const [showQaModal, setShowQaModal] = useState(false);
  const [viewerPipeMedia, setViewerPipeMedia] = useState<PipeMediaItem | null>(null);
  const [pendingDxfDoc, setPendingDxfDoc] = useState<ParsedDxfDocument | null>(null);
  const [stylingRefLayerId, setStylingRefLayerId] = useState<string | null>(null);

  const qaReport = useMemo(
    () => auditProjectNetwork(activeProject, photos, nodeTypes),
    [activeProject, photos, nodeTypes]
  );

  const province = getProvinceById(activeProject.provinceId);
  const effMeridian = getEffectiveCentralMeridian(province.centralMeridian, activeProject.zone);
  const branches = activeProject.branches || [];
  const standalonePoints = activeProject.standalonePoints || [];
  const referenceLayers = activeProject.referenceLayers || [];
  const resolvedPipeLinks = useMemo(
    () => resolveProjectPipeLinks(activeProject),
    [activeProject]
  );
  const isUnified = Boolean(activeProject.unifiedGraph);
  const isStandaloneRoute = !isUnified && activeRouteId === STANDALONE_ROUTE_ID;
  const totalProjectPoints =
    activeProject.points.length +
    branches.reduce((sum, b) => sum + b.points.length, 0) +
    standalonePoints.length;
  const activeRouteLabel = isUnified
    ? activeProject.name
    : activeRouteId === 'main'
      ? 'Tuyến chính'
      : isStandaloneRoute
        ? 'Điểm độc lập'
        : branches.find((b) => b.id === activeRouteId)?.name || 'Nhánh';

  const routeStats = useMemo(
    () => computeRouteStats(activePoints),
    [activePoints]
  );

  const quantitySummary = useMemo(
    () =>
      computeNetworkQuantitySummary(
        activeProject.points,
        branches,
        activeProject.pipeLinks || [],
        standalonePoints,
        isUnified
      ),
    [activeProject.points, branches, activeProject.pipeLinks, standalonePoints, isUnified]
  );

  const pipeMediaCountByKey = useMemo(() => {
    const map: Record<string, number> = {};
    for (const item of pipeMedia) {
      map[item.pipeKey] = (map[item.pipeKey] || 0) + 1;
    }
    return map;
  }, [pipeMedia]);

  const photoCountByPoint = useMemo(() => {
    const map = new Map<string, number>();
    for (const ph of photos) {
      map.set(ph.pointId, (map.get(ph.pointId) || 0) + 1);
    }
    return map;
  }, [photos]);

  const filteredPoints = useMemo(() => {
    const q = pointQuery.trim().toLowerCase();
    return activePoints
      .map((pt, idx) => ({ pt, idx }))
      .filter(({ pt }) => {
        if (pointFilter === 'special' && pt.nodeType === 'normal') return false;
        if (pointFilter === 'normal' && pt.nodeType !== 'normal') return false;
        if (!q) return true;
        const nodeMeta = getNodeMeta(pt.nodeType, nodeTypes);
        const nodeLabel = nodeMeta.label.toLowerCase();
        return (
          pt.name.toLowerCase().includes(q) ||
          nodeLabel.includes(q) ||
          nodeMeta.code.toLowerCase().includes(q) ||
          pt.note.toLowerCase().includes(q)
        );
      });
  }, [activePoints, nodeTypes, pointFilter, pointQuery]);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    onCreateProject(newName.trim(), newNotes.trim());
    setNewName('');
    setNewNotes('');
    setShowNewForm(false);
    setTab('points');
  };

  const handleStartEdit = (p: SurveyProject) => {
    setEditingId(p.id);
    setEditName(p.name);
    setEditNotes(p.notes);
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingId || !editName.trim()) return;
    onUpdateProjectMeta(editingId, editName.trim(), editNotes.trim());
    setEditingId(null);
  };

  const handleExport = async (kind: 'csv' | 'xlsx' | 'kml' | 'kmz' | 'dxf' | 'inp' | 'zip' | 'pdf') => {
    if (kind !== 'zip' && kind !== 'pdf' && totalProjectPoints === 0) {
      onNotify('Chưa có điểm khảo sát.');
      return;
    }
    if (kind === 'pdf') {
      setExportingPdf(true);
      try {
        await exportProjectPdfReport(activeProject, photos, routeColor, customSurfaces);
        onNotify('Đã xuất báo cáo PDF trọn gói kèm bản đồ OSM.');
      } catch {
        onNotify('Không xuất được PDF. Vui lòng thử lại.');
      } finally {
        setExportingPdf(false);
      }
    } else if (kind === 'zip') {
      setExportingZip(true);
      try {
        await exportProjectPackageZip(
          activeProject,
          photos,
          { dxfSwapAxes, dxfTextHeight },
          nodeTypes,
          pipeMedia
        );
        onNotify(
          `Đã đóng gói ${totalProjectPoints} điểm, ${photos.length} ảnh điểm${pipeMedia.length > 0 ? ` & ${pipeMedia.length} media ống` : ''} (.zip).`
        );
      } finally {
        setExportingZip(false);
      }
    } else if (kind === 'csv') {
      exportProjectCSV(activeProject, photos);
      onNotify('Đã xuất CSV kèm tên file ảnh.');
    } else if (kind === 'xlsx') {
      exportProjectExcel(activeProject, photos);
      onNotify('Đã xuất Excel (.xlsx) kèm cột ảnh.');
    } else if (kind === 'kml') {
      exportProjectKML(activeProject, photos, routeColor);
      onNotify('Đã xuất KML (Google My Maps).');
    } else if (kind === 'kmz') {
      setExportingKmz(true);
      try {
        await exportProjectKMZ(activeProject, photos, routeColor);
        onNotify('Đã xuất KMZ nhúng sẵn ảnh.');
      } finally {
        setExportingKmz(false);
      }
    } else if (kind === 'dxf') {
      exportProjectDXF(activeProject, { dxfSwapAxes, dxfTextHeight });
      onNotify(
        standalonePoints.length > 0
          ? 'Đã xuất AutoCAD DXF (4 layer, gồm điểm độc lập).'
          : 'Đã xuất AutoCAD DXF (3 layer).'
      );
    } else if (kind === 'inp') {
      const res = exportProjectEpanetINP(activeProject, {
        coordSystem: inpCoordSystem,
        diameterMode: inpDiameterMode,
        headlossFormula: inpHeadloss,
        subtractBurialDepth: inpSubtractBurial,
      });
      onNotify(
        `Đã xuất EPANET (.inp): ${res.junctionCount} nút, ${res.pipeCount} ống${res.vertexCount > 0 ? `, ${res.vertexCount} điểm uốn` : ''}.`
      );
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const data = await parseProjectPackageZip(file);
      const existing = projects.find((p) => p.id === data.project.id);
      if (existing) {
        setPendingImport({ data, existing });
      } else {
        await onImportPackage(data, 'overwrite');
        onClose();
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Không đọc được tệp ZIP.');
    }
  };

  const handleImportReferenceFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.dxf')) {
        const text = await file.text();
        const parsed = parseDxfText(text, file.name);
        setPendingDxfDoc(parsed);
        return;
      }
      const layer = await parseReferenceLayerFile(file, referenceLayers.length);
      onAddReferenceLayer(layer);
      onNotify(
        `Đã nhập lớp ${layer.format.toUpperCase()} "${layer.name}" (${layer.features.length} đối tượng).`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Không đọc được tệp DXF/KMZ/KML/GeoJSON.');
    }
  };

  const totalMediaCount = photos.length + pipeMedia.length;
  const tabs: { id: PanelTab; label: string }[] = [
    { id: 'points', label: isUnified ? `Nút (${activePoints.length})` : `Điểm (${activePoints.length})` },
    { id: 'quantities', label: 'KL' },
    { id: 'export', label: 'Xuất' },
    { id: 'photos', label: `Ảnh (${totalMediaCount})` },
    { id: 'projects', label: 'Dự án' },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        className="flex h-[78dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mt-2 h-1 w-9 shrink-0 rounded-full bg-slate-300" />

        {/* Hidden package importer input */}
        <input
          ref={importInputRef}
          type="file"
          accept=".zip,application/zip,application/x-zip-compressed,application/octet-stream"
          className="sr-only"
          onChange={handleImportFile}
        />
        {/* Hidden DXF / KMZ / KML / GeoJSON reference importer input */}
        <input
          ref={refLayerInputRef}
          type="file"
          accept=".dxf,.kmz,.kml,.geojson,.json,application/dxf,image/vnd.dxf,application/vnd.google-earth.kmz,application/vnd.google-earth.kml+xml,application/zip,application/geo+json,application/json,application/xml,text/xml,text/plain"
          className="sr-only"
          onChange={handleImportReferenceFile}
        />

        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-2">
          <div className="min-w-0">
            <h2 className="truncate text-sm font-bold text-slate-900">{activeProject.name}</h2>
            <p className="truncate font-mono text-[10px] text-slate-500">
              {province.name.replace('TP. ', '')} · {formatMeridianLabel(effMeridian)}/{activeProject.zone}° ·{' '}
              {isUnified
                ? `${activeProject.points.length} nút · ${resolvedPipeLinks.length} ống · ${formatDistance(quantitySummary.totalLength)}`
                : isStandaloneRoute
                  ? `Điểm rời (${standalonePoints.length}đ)`
                  : formatDistance(routeStats.totalLength)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        {/* 5-col Compact Tabs (always fits 360px with zero horizontal scroll) */}
        <div className="grid grid-cols-5 gap-1 border-b border-slate-100 bg-slate-50 px-2.5 py-1.5">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`h-8 rounded-lg px-1 text-[11px] font-semibold whitespace-nowrap transition ${
                tab === t.id
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-600 active:bg-slate-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-3.5 py-2.5 pb-safe">
          {tab === 'points' && (
            <div>
              {isUnified ? (
                /* Unified Graph 2-tab switcher: Nút | Ống */
                <div className="mb-2.5 grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1">
                  <button
                    type="button"
                    onClick={() => setListSubTab('nodes')}
                    className={`flex h-8 items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition ${
                      listSubTab === 'nodes'
                        ? 'bg-slate-900 text-white shadow-xs'
                        : 'text-slate-600 active:bg-slate-200'
                    }`}
                  >
                    <MapPin className="h-3.5 w-3.5" />
                    Nút ({activeProject.points.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setListSubTab('pipes')}
                    className={`flex h-8 items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition ${
                      listSubTab === 'pipes'
                        ? 'bg-teal-600 text-white shadow-xs'
                        : 'text-slate-600 active:bg-slate-200'
                    }`}
                  >
                    <Link2 className="h-3.5 w-3.5" />
                    Ống ({resolvedPipeLinks.length})
                  </button>
                </div>
              ) : (
                /* Legacy Route / Branch Switcher Strip */
                <div className="mb-2 flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                  <div className="flex shrink-0 items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() => onSelectRoute('main')}
                      className={`h-7.5 shrink-0 rounded-lg px-2.5 text-[11px] font-semibold transition whitespace-nowrap ${
                        activeRouteId === 'main'
                          ? 'bg-slate-900 text-white'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      Chính ({activeProject.points.length})
                    </button>
                    {activeRouteId === 'main' && activeProject.points.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmDeleteRoute({
                            kind: 'main',
                            count: activeProject.points.length,
                          })
                        }
                        title="Xóa toàn bộ điểm tuyến chính"
                        aria-label="Xóa toàn bộ điểm tuyến chính"
                        className="flex h-7 w-7 items-center justify-center rounded-lg bg-rose-50 text-rose-600 active:bg-rose-100"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() => onSelectRoute(STANDALONE_ROUTE_ID)}
                      className={`inline-flex h-7.5 shrink-0 items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold transition whitespace-nowrap ${
                        isStandaloneRoute
                          ? 'bg-violet-600 text-white'
                          : 'bg-violet-50 text-violet-800'
                      }`}
                    >
                      <MapPin className="h-3 w-3" />
                      Điểm rời ({standalonePoints.length})
                    </button>
                    {isStandaloneRoute && standalonePoints.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmDeleteRoute({
                            kind: 'standalone',
                            count: standalonePoints.length,
                          })
                        }
                        title="Xóa toàn bộ điểm độc lập"
                        aria-label="Xóa toàn bộ điểm độc lập"
                        className="flex h-7 w-7 items-center justify-center rounded-lg bg-rose-50 text-rose-600 active:bg-rose-100"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                  {branches.map((br) => (
                    <div key={br.id} className="flex shrink-0 items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => onSelectRoute(br.id)}
                        className={`inline-flex h-7.5 items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold transition whitespace-nowrap ${
                          activeRouteId === br.id
                            ? 'bg-slate-900 text-white'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {br.name} ({br.points.length})
                      </button>
                      {activeRouteId === br.id && (
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmDeleteRoute({
                              kind: 'branch',
                              id: br.id,
                              name: br.name,
                              count: br.points.length,
                            })
                          }
                          title="Xóa nhánh này"
                          aria-label="Xóa nhánh này"
                          className="flex h-7 w-7 items-center justify-center rounded-lg bg-rose-50 text-rose-600 active:bg-rose-100"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() => onCreateBranch()}
                    className="inline-flex h-7.5 shrink-0 items-center gap-1 rounded-lg border border-dashed border-slate-300 bg-white px-2 text-[10.5px] font-semibold text-slate-700 whitespace-nowrap"
                  >
                    <GitBranch className="h-3 w-3" />
                    + Nhánh
                  </button>
                </div>
              )}

              {isUnified && listSubTab === 'pipes' ? (
                <div>
                  {resolvedPipeLinks.length === 0 ? (
                    <div className="py-10 text-center">
                      <Link2 className="mx-auto h-8 w-8 text-teal-300" />
                      <p className="mt-2 text-xs font-semibold text-slate-700">
                        Chưa có đoạn ống nào
                      </p>
                      <p className="mx-auto mt-1 max-w-[260px] text-[11px] leading-relaxed text-slate-500">
                        Nhấn nút <strong className="text-teal-700">Vẽ ống</strong> ở màn hình bản đồ để nối giữa các nút (có thể chấm thêm điểm uốn theo tim đường).
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between rounded-xl bg-teal-50 px-3 py-2 text-[11px]">
                        <span className="font-bold text-teal-950">
                          Tổng {resolvedPipeLinks.length} đoạn ống
                        </span>
                        <span className="font-mono font-bold text-teal-700">
                          {formatDistance(quantitySummary.totalLength)}
                        </span>
                      </div>
                      {resolvedPipeLinks.map(({ link, fromPoint, toPoint }) => {
                        const len = computePipeLinkLength(fromPoint, toPoint, link.waypoints);
                        const bendCount = link.waypoints?.length || 0;
                        const surfLabel = resolveSurfaceShortLabel(link.surface, customSurfaces);
                        const spec = [link.diameter, link.material, surfLabel].filter(Boolean).join(' · ');
                        const mediaCnt = pipeMediaCountByKey[buildLinkPipeKey(link.id)] || 0;
                        return (
                          <button
                            key={link.id}
                            type="button"
                            onClick={() => onEditPipeLink?.(link.id)}
                            className="flex w-full items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-left transition active:bg-teal-50"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <span className="truncate font-mono text-xs font-bold text-slate-900">
                                  {fromPoint.name} → {toPoint.name}
                                </span>
                                <span className="shrink-0 rounded bg-sky-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-sky-700">
                                  {len.toFixed(1)}m
                                </span>
                                {bendCount > 0 && (
                                  <span className="shrink-0 rounded bg-teal-50 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-teal-700 ring-1 ring-teal-200/80">
                                    {bendCount} uốn
                                  </span>
                                )}
                              </div>
                              <div className="mt-0.5 truncate text-[10.5px] text-slate-500">
                                {spec || 'Chưa gắn quy cách'}
                                {mediaCnt > 0 ? ` · ${mediaCnt} ảnh/video` : ''}
                              </div>
                            </div>
                            <Pencil className="h-3.5 w-3.5 shrink-0 text-teal-600" />
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : (
                <>
              {((!isUnified && !isStandaloneRoute && activePoints.length >= 2) ||
                (isUnified && activePoints.length > 0)) && (
                <div className="mb-2 flex items-center justify-between gap-1.5 rounded-xl bg-sky-50 px-2.5 py-1.5">
                  <span className="truncate text-[11px] font-medium text-sky-900">
                    {isUnified
                      ? `Công cụ nút (${activePoints.length} nút)`
                      : `Công cụ tuyến (${activePoints.length} cọc)`}
                  </span>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setShowQaModal(true)}
                      title="Kiểm tra lỗi hồ sơ (QA/QC)"
                      className={`inline-flex h-7 items-center gap-1 rounded-lg px-2 text-[10.5px] font-semibold ring-1 active:opacity-85 ${
                        qaReport.errorCount > 0
                          ? 'bg-rose-50 text-rose-700 ring-rose-200'
                          : qaReport.warnCount > 0
                            ? 'bg-amber-50 text-amber-800 ring-amber-200'
                            : 'bg-emerald-50 text-emerald-700 ring-emerald-200'
                      }`}
                    >
                      <ShieldCheck className="h-3 w-3" />
                      {qaReport.errorCount + qaReport.warnCount > 0
                        ? `QA (${qaReport.errorCount + qaReport.warnCount})`
                        : 'QA'}
                    </button>
                    {onRenumberRoute && activePoints.length >= 2 && (
                      <button
                        type="button"
                        onClick={() => setShowRenumberModal(true)}
                        className="inline-flex h-7 items-center gap-1 rounded-lg bg-white px-2 text-[10.5px] font-semibold text-slate-800 ring-1 ring-slate-200 active:bg-slate-100"
                      >
                        <Hash className="h-3 w-3 text-emerald-600" />
                        Đánh lại số
                      </button>
                    )}
                    {!isUnified && activePoints.length >= 3 && (
                      <button
                        type="button"
                        onClick={onOpenRdp}
                        className="inline-flex h-7 items-center gap-1 rounded-lg bg-sky-600 px-2.5 text-[10.5px] font-semibold text-white"
                      >
                        <SlidersHorizontal className="h-3 w-3" />
                        RDP
                      </button>
                    )}
                    {isUnified && activePoints.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmDeleteRoute({
                            kind: 'main',
                            count: activeProject.points.length,
                          })
                        }
                        title="Xóa toàn bộ nút & ống"
                        aria-label="Xóa toàn bộ nút"
                        className="flex h-7 w-7 items-center justify-center rounded-lg bg-rose-50 text-rose-600 ring-1 ring-rose-200/70 active:bg-rose-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              )}

              {activePoints.length > 0 && (
                <div className="mb-2 space-y-1.5">
                  <input
                    type="search"
                    value={pointQuery}
                    onChange={(e) => setPointQuery(e.target.value)}
                    placeholder="Tìm tên cọc, loại van, ghi chú..."
                    className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 focus:border-sky-600 focus:bg-white focus:outline-none"
                  />
                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        { id: 'all', label: `Tất cả (${activePoints.length})` },
                        {
                          id: 'special',
                          label: `Nút (${activePoints.filter((p) => p.nodeType !== 'normal').length})`,
                        },
                        {
                          id: 'normal',
                          label: `Cọc (${activePoints.filter((p) => p.nodeType === 'normal').length})`,
                        },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setPointFilter(f.id)}
                        className={`h-7 rounded-lg text-[10.5px] font-semibold transition ${
                          pointFilter === f.id
                            ? 'bg-sky-600 text-white'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {activePoints.length === 0 ? (
                <div className="py-8 text-center">
                  <MapPin className={`mx-auto h-8 w-8 ${isStandaloneRoute ? 'text-violet-300' : 'text-slate-300'}`} />
                  <p className="mt-2 text-xs font-semibold text-slate-700">
                    {activeRouteId === 'main'
                      ? 'Chưa có điểm khảo sát'
                      : isStandaloneRoute
                        ? 'Chưa có điểm độc lập'
                        : `Nhánh "${activeRouteLabel}" chưa có điểm`}
                  </p>
                  {isStandaloneRoute && (
                    <p className="mt-1 text-[11px] text-slate-500">
                      Bật chế độ Điểm rời trên màn hình bản đồ để chấm các nút không nối dây.
                    </p>
                  )}
                  {activeRouteId === 'main' && (
                    <button
                      type="button"
                      onClick={onLoadSampleProject}
                      className="mt-3 inline-flex h-9 items-center rounded-xl bg-slate-900 px-3.5 text-xs font-semibold text-white"
                    >
                      Tải dữ liệu mẫu (học cách dùng)
                    </button>
                  )}
                </div>
              ) : filteredPoints.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500">Không tìm thấy điểm phù hợp.</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {filteredPoints.map(({ pt, idx }) => {
                    const st = routeStats.perPoint.get(pt.id);
                    const node = getNodeMeta(pt.nodeType, nodeTypes);
                    const surfLabel = resolveSurfaceShortLabel(pt.surface, customSurfaces);
                    const prevPt = !isUnified && !isStandaloneRoute && idx > 0 ? activePoints[idx - 1] : null;
                    const segSpecLabel = [pt.diameter, pt.material, surfLabel].filter(Boolean).join(' · ');
                    const isExpanded = expandedPointId === pt.id;
                    const badgeBg =
                      isStandaloneRoute && pt.nodeType === 'normal' ? '#7C3AED' : node.color;
                    const badgeShape =
                      isStandaloneRoute && pt.nodeType === 'normal' && node.shape === 'circle'
                        ? 'square'
                        : node.shape;
                    const photoCnt = photoCountByPoint.get(pt.id) || 0;
                    return (
                      <div key={pt.id} className="py-1.5">
                        {prevPt && (
                          <button
                            type="button"
                            onClick={() => onEditSegment(activeRouteId, pt.id)}
                            className="mb-1 flex w-full items-center justify-between gap-2 rounded-lg border border-dashed border-sky-200 bg-sky-50/70 px-2 py-1 text-left transition active:bg-sky-100"
                          >
                            <span className="truncate font-mono text-[10px] font-semibold text-sky-900">
                              │ {prevPt.name} → {pt.name} · {st ? st.segmentLength.toFixed(1) : '0.0'}m
                            </span>
                            <span className="flex shrink-0 items-center gap-1 text-[10px] font-semibold text-slate-600">
                              <span className={segSpecLabel ? 'font-mono text-slate-800' : 'text-slate-400'}>
                                {segSpecLabel || 'Chưa gắn ống'}
                              </span>
                              <Pencil className="h-2.5 w-2.5 text-sky-600" />
                            </span>
                          </button>
                        )}
                        <div
                          onClick={() => setExpandedPointId((prev) => (prev === pt.id ? null : pt.id))}
                          className={`flex cursor-pointer items-start gap-2 rounded-xl px-1.5 py-1.5 transition ${
                            isExpanded
                              ? isStandaloneRoute
                                ? 'bg-violet-50/80 ring-1 ring-violet-200/80'
                                : 'bg-sky-50/80 ring-1 ring-sky-200/80'
                              : 'active:bg-slate-50'
                          }`}
                        >
                          <div className="mt-0.5 shrink-0">
                            <NodeShapeBadge
                              shape={badgeShape}
                              color={badgeBg}
                              label={pt.nodeType === 'normal' ? String(idx + 1) : node.code}
                              size={26}
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-baseline justify-between gap-2">
                              <span className="truncate text-xs font-bold text-slate-900">
                                {pt.name} · {node.shortLabel}
                              </span>
                              {isStandaloneRoute && (
                                <span className="shrink-0 rounded bg-violet-100 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-violet-700">
                                  Độc lập
                                </span>
                              )}
                            </div>
                            <div className="truncate font-mono text-[10px] tabular-nums text-slate-500">
                              {!isUnified && !isStandaloneRoute && st?.stationLabel ? `${st.stationLabel} · ` : ''}
                              X {formatCoordVN(pt.northing, 1)} · Y {formatCoordVN(pt.easting, 1)}
                              {typeof pt.elevation === 'number' ? ` · Z ${pt.elevation.toFixed(1)}m` : ''}
                              {typeof pt.burialDepth === 'number' ? ` · H ${pt.burialDepth}m` : ''}
                            </div>
                            {(photoCnt > 0 || pt.offsetRef || pt.note) && (
                              <div className="truncate text-[10.5px] text-slate-600">
                                {photoCnt > 0 && (
                                  <span
                                    className={`font-semibold ${
                                      isStandaloneRoute ? 'text-violet-700' : 'text-sky-700'
                                    }`}
                                  >
                                    {photoCnt} ảnh
                                  </span>
                                )}
                                {pt.offsetRef && (
                                  <span className="font-medium text-emerald-700">
                                    {photoCnt > 0 ? ' · ' : ''}
                                    {pt.offsetRef}
                                  </span>
                                )}
                                {pt.note && (
                                  <span>
                                    {photoCnt > 0 || pt.offsetRef ? ' · ' : ''}
                                    {pt.note}
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                          <div className="flex shrink-0 items-center gap-0.5">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onRepositionPoint(pt);
                              }}
                              aria-label={`Dời vị trí ${pt.name}`}
                              title="Điều chỉnh vị trí"
                              className="flex h-8 w-8 items-center justify-center rounded-lg text-amber-600 active:bg-amber-100"
                            >
                              <Move className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onEditPoint(pt);
                              }}
                              aria-label={`Sửa ${pt.name}`}
                              title="Chỉnh sửa thông tin"
                              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 active:bg-slate-200"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        {isExpanded && (
                          <div className="mt-1.5 space-y-1.5 px-1">
                            <div className={`grid gap-1.5 ${onStartStakeout ? 'grid-cols-4' : 'grid-cols-3'}`}>
                              <button
                                type="button"
                                onClick={() => onFocusPoint(pt)}
                                className="flex h-8 items-center justify-center gap-1 rounded-lg bg-slate-100 text-[11px] font-semibold text-slate-800 active:bg-slate-200"
                              >
                                <MapPin className="h-3.5 w-3.5 text-sky-700" />
                                Xem
                              </button>
                              {onStartStakeout && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    onStartStakeout(pt);
                                    onClose();
                                  }}
                                  className="flex h-8 items-center justify-center gap-1 rounded-lg bg-emerald-600 text-[11px] font-semibold text-white active:scale-[0.98]"
                                >
                                  <Compass className="h-3.5 w-3.5" />
                                  Tìm
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => onEditPoint(pt)}
                                className="flex h-8 items-center justify-center gap-1 rounded-lg bg-sky-600 text-[11px] font-semibold text-white active:scale-[0.98]"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                                Sửa
                              </button>
                              <button
                                type="button"
                                onClick={() => onRepositionPoint(pt)}
                                className="flex h-8 items-center justify-center gap-1 rounded-lg bg-amber-500 text-[11px] font-bold text-slate-950 active:scale-[0.98]"
                              >
                                <Move className="h-3.5 w-3.5" />
                                Dời
                              </button>
                            </div>
                            {isUnified ? (
                              onStartConnectPipe ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    onStartConnectPipe(pt);
                                    onClose();
                                  }}
                                  className="flex h-7.5 w-full items-center justify-center gap-1 rounded-lg border border-teal-200 bg-teal-50/70 text-[10.5px] font-semibold text-teal-800 active:bg-teal-100"
                                >
                                  <Link2 className="h-3 w-3 text-teal-600" />
                                  Vẽ ống từ nút này
                                </button>
                              ) : null
                            ) : (
                              <div className={`grid gap-1.5 ${isStandaloneRoute ? 'grid-cols-1' : 'grid-cols-2'}`}>
                                {!isStandaloneRoute && (
                                  <button
                                    type="button"
                                    onClick={() => onInsertPointAfter(pt)}
                                    className="flex h-7.5 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white text-[10.5px] font-semibold text-slate-700"
                                  >
                                    <Plus className="h-3 w-3 text-emerald-600" />
                                    Chèn cọc sau
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => onCreateBranch(pt)}
                                  className="flex h-7.5 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white text-[10.5px] font-semibold text-slate-700"
                                >
                                  <GitBranch className="h-3 w-3 text-sky-700" />
                                  Rẽ nhánh từ đây
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {!isUnified && resolvedPipeLinks.length > 0 && (
                <div className="mt-3 rounded-xl border border-teal-200 bg-teal-50/55 p-2.5">
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="flex items-center gap-1 text-[11px] font-bold text-teal-900">
                      <Link2 className="h-3.5 w-3.5 text-teal-600" />
                      Ống nối giữa 2 nút ({resolvedPipeLinks.length})
                    </span>
                    <span className="font-mono text-[10px] font-semibold text-teal-700">
                      {formatDistance(quantitySummary.linkLength)}
                    </span>
                  </div>
                  <div className="space-y-1">
                    {resolvedPipeLinks.map(({ link, fromPoint, toPoint }) => {
                      const len = computePipeLinkLength(fromPoint, toPoint, link.waypoints);
                      const bendCount = link.waypoints?.length || 0;
                      const surfLabel = resolveSurfaceShortLabel(link.surface, customSurfaces);
                      const spec = [link.diameter, link.material, surfLabel].filter(Boolean).join(' · ');
                      const mediaCnt = pipeMediaCountByKey[buildLinkPipeKey(link.id)] || 0;
                      return (
                        <button
                          key={link.id}
                          type="button"
                          onClick={() => onEditPipeLink?.(link.id)}
                          className="flex w-full items-center justify-between gap-2 rounded-lg bg-white px-2.5 py-1.5 text-left ring-1 ring-teal-200/70 active:bg-teal-50"
                        >
                          <div className="min-w-0">
                            <div className="truncate font-mono text-[11px] font-bold text-slate-900">
                              {fromPoint.name} → {toPoint.name} · {len.toFixed(1)}m
                              {bendCount > 0 ? ` (${bendCount} uốn)` : ''}
                            </div>
                            <div className="truncate text-[10px] text-slate-500">
                              {spec || 'Chưa gắn quy cách'}
                              {mediaCnt > 0 ? ` · ${mediaCnt} ảnh/video` : ''}
                            </div>
                          </div>
                          <Pencil className="h-3.5 w-3.5 shrink-0 text-teal-600" />
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
                </>
              )}
            </div>
          )}

          {tab === 'quantities' && (
            <div className="space-y-3">
              <div className="flex items-baseline justify-between rounded-xl bg-slate-900 px-3.5 py-2.5 text-white">
                <div>
                  <div className="text-[10px] text-slate-300">
                    {isUnified
                      ? `Tổng mạng lưới (${activeProject.points.length} nút · ${resolvedPipeLinks.length} ống)`
                      : `Tổng mạng lưới ${branches.length > 0 ? `(Chính + ${branches.length} nhánh)` : ''}`}
                  </div>
                  <div className="font-mono text-xl font-bold tabular-nums text-sky-300">
                    {formatDistance(quantitySummary.totalLength)}
                  </div>
                </div>
                {isUnified ? (
                  <div className="text-right font-mono text-[10px] text-slate-400">
                    <div className="text-teal-300">Số ống: {resolvedPipeLinks.length}</div>
                    <div>
                      Điểm uốn:{' '}
                      {resolvedPipeLinks.reduce((s, r) => s + (r.link.waypoints?.length || 0), 0)}
                    </div>
                  </div>
                ) : (
                  <div className="text-right font-mono text-[10px] text-slate-400">
                    <div>Chính: {quantitySummary.mainLength.toFixed(0)}m</div>
                    {branches.length > 0 && <div>Nhánh: {quantitySummary.branchLength.toFixed(0)}m</div>}
                    {quantitySummary.linkLength > 0 && (
                      <div className="text-teal-300">Ống nối: {quantitySummary.linkLength.toFixed(0)}m</div>
                    )}
                    {standalonePoints.length > 0 && (
                      <div className="text-violet-300">Điểm rời: {standalonePoints.length}đ</div>
                    )}
                  </div>
                )}
              </div>

              {quantitySummary.totalLength > 0 && (
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-xl border border-amber-200/80 bg-amber-50/70 px-3 py-2">
                    <div className="text-[10px] font-semibold text-amber-800">
                      Cắt &amp; hoàn trả mặt đường
                    </div>
                    <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-slate-900">
                      {quantitySummary.totalSurfaceAreaM2.toFixed(1)} m²
                    </div>
                  </div>
                  <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/70 px-3 py-2">
                    <div className="text-[10px] font-semibold text-emerald-800">
                      Đào đất mương ống (ước tính)
                    </div>
                    <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-slate-900">
                      {quantitySummary.totalExcavationVolumeM3.toFixed(1)} m³
                    </div>
                  </div>
                </div>
              )}

              <ElevationProfileCard
                points={isStandaloneRoute ? activeProject.points : activePoints}
                routeLabel={isStandaloneRoute ? 'Tuyến chính' : activeRouteLabel}
                onFocusPoint={onFocusPoint}
                onFetchElevations={onFetchElevations}
              />

              <div className="space-y-2">
                {(() => {
                  const allSurfs = getAllSurfaces(customSurfaces);
                  const surfaceItems = [
                    ...allSurfs.filter((s) => (quantitySummary.bySurface[s.type] || 0) > 0),
                  ];
                  const unsetLen =
                    (quantitySummary.bySurface[''] || 0) +
                    (quantitySummary.bySurface['nhua'] || 0);
                  if (unsetLen > 0) {
                    surfaceItems.push({
                      type: '',
                      label: 'Chưa chọn lớp phủ',
                      shortLabel: 'Chưa chọn',
                      color: '#0EA5E9',
                      kmlColor: 'ffE9A50E',
                    });
                  }
                  if (surfaceItems.length === 0) {
                    return (
                      <p className="text-[11px] text-slate-500">Chưa có đoạn tuyến để thống kê lớp phủ.</p>
                    );
                  }
                  return surfaceItems.map((s) => {
                    const len =
                      s.type === ''
                        ? unsetLen
                        : quantitySummary.bySurface[s.type] || 0;
                    const pct =
                      quantitySummary.totalLength > 0
                        ? (len / quantitySummary.totalLength) * 100
                        : 0;
                    return (
                      <div key={s.type || '__empty__'} className="space-y-0.5">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-medium text-slate-700">{s.shortLabel}</span>
                          <span className="font-mono font-semibold tabular-nums text-slate-900">
                            {len.toFixed(1)} m ({pct.toFixed(0)}%)
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                          <div
                            className="h-full rounded-full"
                            style={{ width: `${pct}%`, backgroundColor: s.color }}
                          />
                        </div>
                      </div>
                    );
                  });
                })()}
              </div>

              {quantitySummary.byCombo.length > 0 && (
                <div className="overflow-hidden rounded-xl border border-slate-200">
                  <table className="w-full text-left text-[11px]">
                    <thead className="bg-slate-50 font-semibold text-slate-600">
                      <tr>
                        <th className="px-2 py-1.5">Quy cách</th>
                        <th className="px-2 py-1.5">Mặt đường</th>
                        <th className="px-2 py-1.5 text-right">Dài (m)</th>
                        <th className="px-2 py-1.5 text-right">Đào (m³)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {quantitySummary.byCombo.map((row) => {
                        const surf = getSurfaceMeta(row.surface, customSurfaces);
                        return (
                          <tr key={row.key}>
                            <td className="px-2 py-1.5 font-mono font-semibold text-slate-900">
                              {[row.diameter, row.material].filter(Boolean).join(' ') || 'Chưa chọn'}
                            </td>
                            <td className="px-2 py-1.5 text-slate-600">
                              {surf.type ? surf.shortLabel : '—'}
                            </td>
                            <td className="px-2 py-1.5 text-right font-mono font-semibold tabular-nums text-sky-700">
                              {row.lengthMeters.toFixed(1)}
                            </td>
                            <td className="px-2 py-1.5 text-right font-mono font-semibold tabular-nums text-emerald-700">
                              {row.excavationVolumeM3.toFixed(1)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {tab === 'export' && (
            <div className="space-y-2.5">
              {/* QA/QC Pre-Export Audit Card */}
              <div
                className={`rounded-xl border p-3 ${
                  qaReport.errorCount > 0
                    ? 'border-rose-200 bg-rose-50/60'
                    : qaReport.warnCount > 0
                      ? 'border-amber-200 bg-amber-50/70'
                      : 'border-emerald-200 bg-emerald-50/70'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                    <ShieldCheck
                      className={`h-4 w-4 ${
                        qaReport.errorCount > 0
                          ? 'text-rose-600'
                          : qaReport.warnCount > 0
                            ? 'text-amber-600'
                            : 'text-emerald-600'
                      }`}
                    />
                    Kiểm tra lỗi hồ sơ (QA/QC)
                  </div>
                  <span
                    className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                      qaReport.errorCount > 0
                        ? 'bg-rose-600 text-white'
                        : qaReport.warnCount > 0
                          ? 'bg-amber-500 text-slate-950'
                          : 'bg-emerald-600 text-white'
                    }`}
                  >
                    {qaReport.errorCount > 0
                      ? `${qaReport.errorCount} lỗi${qaReport.warnCount > 0 ? ` · ${qaReport.warnCount} cảnh báo` : ''}`
                      : qaReport.warnCount > 0
                        ? `${qaReport.warnCount} cảnh báo`
                        : 'Đạt chuẩn'}
                  </span>
                </div>
                <p className="mt-1 text-[10.5px] text-slate-700">
                  Quét nhanh ống thiếu đường kính/vật liệu, nút trùng sát, cọc chưa nối ống, chiều dài bất thường & nút đặc biệt thiếu ảnh.
                </p>
                <button
                  type="button"
                  onClick={() => setShowQaModal(true)}
                  className="mt-2 flex h-9 w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 text-xs font-bold text-white active:scale-[0.98]"
                >
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                  Mở bảng kiểm tra lỗi ({qaReport.issues.length} mục)
                </button>
              </div>

              {/* PDF Field Survey Report Card */}
              <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-rose-950">
                    <FileDown className="h-4 w-4 text-rose-600" />
                    Báo cáo PDF trọn gói (.pdf)
                  </div>
                  <span className="font-mono text-[9.5px] font-semibold text-rose-700">Tiếng Việt</span>
                </div>
                <p className="mt-1 text-[10.5px] text-rose-900/80">
                  Mặt bằng rải nút trên nền bản đồ đường phố OSM, tách riêng tuyến chính, tuyến nhánh, cọc độc lập, bảng đường ống & ảnh hiện trường.
                </p>
                <div className="mt-2 flex gap-1.5">
                  <button
                    type="button"
                    disabled={exportingPdf}
                    onClick={() => setShowPdfPreview(true)}
                    className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-rose-600 text-xs font-bold text-white active:scale-[0.98] disabled:opacity-60"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    Xem trước & Xuất PDF
                  </button>
                  <button
                    type="button"
                    disabled={exportingPdf}
                    onClick={() => handleExport('pdf')}
                    title="Xuất nhanh file PDF không cần xem trước"
                    className="flex h-10 shrink-0 items-center justify-center gap-1 rounded-xl bg-white px-3 text-xs font-bold text-rose-700 ring-1 ring-rose-200 active:scale-[0.98] disabled:opacity-60"
                  >
                    <FileDown className="h-3.5 w-3.5" />
                    {exportingPdf ? 'Đang xuất...' : 'Xuất nhanh'}
                  </button>
                </div>
              </div>

              {/* Primary Full Project Package Card */}
              <div className="rounded-xl bg-slate-900 p-3 text-white">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold">
                    <Archive className="h-4 w-4 text-sky-300" />
                    Gói hồ sơ đầy đủ (.zip)
                  </div>
                  <span className="font-mono text-[10px] text-sky-200">
                    {totalProjectPoints}đ · {photos.length} ảnh
                  </span>
                </div>
                <p className="mt-1 text-[10.5px] text-slate-300">
                  Lưu trọn bộ dữ liệu + ảnh + DXF + Excel + KMZ nhúng ảnh để mở lại hoặc ghi đè ở phiên sau.
                </p>
                <div className="mt-2.5 grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    disabled={exportingZip}
                    onClick={() => handleExport('zip')}
                    className="flex h-10 items-center justify-center gap-1.5 rounded-xl bg-sky-500 text-xs font-bold text-white active:scale-[0.98] disabled:opacity-60"
                  >
                    <Download className="h-3.5 w-3.5" />
                    {exportingZip ? 'Đang đóng gói...' : 'Đóng gói (.zip)'}
                  </button>
                  <button
                    type="button"
                    onClick={() => importInputRef.current?.click()}
                    className="flex h-10 items-center justify-center gap-1.5 rounded-xl bg-white/12 text-xs font-semibold text-white ring-1 ring-white/20 active:bg-white/20"
                  >
                    <Upload className="h-3.5 w-3.5 text-sky-300" />
                    Nhập gói (.zip)
                  </button>
                </div>
              </div>

              <div className="rounded-xl bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
                VN-2000: <strong className="text-slate-900">{province.name}</strong> ({formatMeridianLabel(effMeridian)}/{activeProject.zone}°)
              </div>

              {/* DXF Compact Box */}
              <div className="rounded-xl border border-slate-200 p-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                    <FileCode2 className="h-4 w-4 text-sky-600" />
                    AutoCAD DXF
                  </div>
                  <span className="font-mono text-[9.5px] text-slate-400">
                    {standalonePoints.length > 0 ? '4 layer' : '3 layer'}
                  </span>
                </div>
                <div className="mt-2 flex items-center justify-between gap-2 text-[11px]">
                  <label className="flex cursor-pointer items-center gap-1.5 text-slate-700">
                    <input
                      type="checkbox"
                      checked={dxfSwapAxes}
                      onChange={(e) => setDxfSwapAxes(e.target.checked)}
                      className="h-3.5 w-3.5 accent-sky-600"
                    />
                    <span>Đảo trục CAD (Y→X)</span>
                  </label>
                  <label className="flex items-center gap-1 text-slate-600">
                    <span>Chữ</span>
                    <input
                      type="number"
                      min="0.5"
                      max="15"
                      step="0.5"
                      value={dxfTextHeight}
                      onChange={(e) => setDxfTextHeight(Number(e.target.value) || 2.0)}
                      className="h-7 w-14 rounded-md border border-slate-300 px-1.5 text-right font-mono text-[11px] font-semibold"
                    />
                  </label>
                </div>
                <button
                  type="button"
                  onClick={() => handleExport('dxf')}
                  className="mt-2.5 flex h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-sky-600 text-xs font-bold text-white active:scale-[0.98]"
                >
                  <Download className="h-3.5 w-3.5" />
                  Tải DXF
                </button>
              </div>

              {/* EPANET 2.2 (.INP) Hydraulic Network Export Card */}
              <div className="rounded-xl border border-teal-200 bg-teal-50/40 p-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                    <GitBranch className="h-4 w-4 text-teal-600" />
                    Thủy lực EPANET (.INP)
                  </div>
                  <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-teal-700 ring-1 ring-teal-200">
                    EPANET 2.2 · LPS
                  </span>
                </div>
                <p className="mt-1 text-[10.5px] text-slate-600">
                  Xuất chuẩn nút <span className="font-mono">[JUNCTIONS]</span>, ống{' '}
                  <span className="font-mono">[PIPES]</span>, tọa độ &amp; điểm uốn{' '}
                  <span className="font-mono">[VERTICES]</span> kèm độ nhám theo vật liệu.
                </p>

                <div className="mt-2 grid grid-cols-3 gap-1.5 text-[10.5px]">
                  <label className="flex flex-col gap-0.5 text-slate-600">
                    <span className="font-semibold">Tọa độ</span>
                    <select
                      value={inpCoordSystem}
                      onChange={(e) => setInpCoordSystem(e.target.value as 'vn2000' | 'wgs84')}
                      className="h-7 rounded-md border border-slate-300 bg-white px-1.5 text-[10.5px] font-semibold text-slate-800"
                    >
                      <option value="vn2000">VN-2000 (m)</option>
                      <option value="wgs84">WGS-84 (°)</option>
                    </select>
                  </label>
                  <label className="flex flex-col gap-0.5 text-slate-600">
                    <span className="font-semibold">Đường kính</span>
                    <select
                      value={inpDiameterMode}
                      onChange={(e) => setInpDiameterMode(e.target.value as 'inner' | 'nominal')}
                      className="h-7 rounded-md border border-slate-300 bg-white px-1.5 text-[10.5px] font-semibold text-slate-800"
                    >
                      <option value="inner">ĐK trong (PN)</option>
                      <option value="nominal">DN danh nghĩa</option>
                    </select>
                  </label>
                  <label className="flex flex-col gap-0.5 text-slate-600">
                    <span className="font-semibold">Tổn thất</span>
                    <select
                      value={inpHeadloss}
                      onChange={(e) => setInpHeadloss(e.target.value as 'H-W' | 'D-W')}
                      className="h-7 rounded-md border border-slate-300 bg-white px-1.5 text-[10.5px] font-semibold text-slate-800"
                    >
                      <option value="H-W">Hazen-Williams</option>
                      <option value="D-W">Darcy-Weisbach</option>
                    </select>
                  </label>
                </div>

                <label className="mt-2 flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-700">
                  <input
                    type="checkbox"
                    checked={inpSubtractBurial}
                    onChange={(e) => setInpSubtractBurial(e.target.checked)}
                    className="h-3.5 w-3.5 accent-teal-600"
                  />
                  <span>Trừ độ sâu chôn ống vào cao độ Z (ra cao độ tim ống)</span>
                </label>

                <button
                  type="button"
                  onClick={() => handleExport('inp')}
                  className="mt-2.5 flex h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-teal-600 text-xs font-bold text-white shadow-sm active:scale-[0.98]"
                >
                  <Download className="h-3.5 w-3.5" />
                  Tải EPANET (.inp)
                </button>
              </div>

              {/* Google My Maps & Google Earth Card */}
              <div className="rounded-xl border border-slate-200 p-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                    <Globe2 className="h-4 w-4 text-emerald-600" />
                    Google My Maps / Earth
                  </div>
                  <a
                    href="https://www.google.com/maps/d/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[10.5px] font-semibold text-sky-700 underline underline-offset-2"
                  >
                    Mở My Maps
                  </a>
                </div>
                <p className="mt-1 text-[10.5px] text-slate-500">
                  Kèm đầy đủ bảng thuộc tính (tọa độ VN-2000, loại nút, đường kính, mặt đường).
                </p>
                <div className="mt-2 grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleExport('kml')}
                    className="flex h-10 items-center justify-center gap-1.5 rounded-xl bg-slate-900 text-xs font-bold text-white active:scale-[0.98]"
                  >
                    <Download className="h-3.5 w-3.5 text-sky-300" />
                    KML (My Maps)
                  </button>
                  <button
                    type="button"
                    disabled={exportingKmz}
                    onClick={() => handleExport('kmz')}
                    className="flex h-10 items-center justify-center gap-1.5 rounded-xl bg-slate-100 text-xs font-semibold text-slate-800 active:bg-slate-200 disabled:opacity-60"
                  >
                    <Globe2 className="h-3.5 w-3.5 text-sky-700" />
                    {exportingKmz ? 'Đang nén...' : 'KMZ'}
                  </button>
                </div>
                <ol className="mt-2 list-decimal space-y-0.5 pl-4 text-[10.5px] text-slate-600">
                  <li>Mở <strong>Google My Maps</strong> → <strong>Nhập</strong> tệp <strong>.kml</strong> hoặc <strong>.kmz</strong> để xem tuyến &amp; bảng thuộc tính</li>
                  <li><strong>Xem ảnh trực tiếp:</strong> mở tệp <strong>.kmz</strong> bằng <strong>Google Earth Pro (máy tính)</strong>. Google My Maps và bản web Earth hiện không tự hiển thị ảnh nội bộ từ file .kmz (trên My Maps cần bấm biểu tượng máy ảnh ở từng điểm để gắn ảnh).</li>
                </ol>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleExport('xlsx')}
                  className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800 active:bg-slate-50"
                >
                  <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
                  Excel (.xlsx)
                </button>
                <button
                  type="button"
                  onClick={() => handleExport('csv')}
                  className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800 active:bg-slate-50"
                >
                  <FileText className="h-4 w-4 text-slate-600" />
                  CSV
                </button>
              </div>
            </div>
          )}

          {tab === 'photos' && (
            <div className="space-y-3">
              {pipeMedia.length > 0 && (
                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900">
                      Ảnh &amp; Video theo đoạn ống ({pipeMedia.length})
                    </span>
                    <span className="font-mono text-[10px] text-teal-700">
                      Chạm để xem
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {pipeMedia.map((item) => (
                      <div
                        key={item.id}
                        className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-900"
                      >
                        <button
                          type="button"
                          onClick={() => setViewerPipeMedia(item)}
                          className="relative flex aspect-square w-full items-center justify-center focus:outline-none"
                        >
                          {item.thumbnailUrl ? (
                            <img
                              src={item.thumbnailUrl}
                              alt={item.pipeLabel}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex flex-col items-center gap-1 text-slate-300">
                              <Film className="h-6 w-6 text-teal-400" />
                              <span className="font-mono text-[9px] uppercase">
                                {item.kind === 'video' ? 'Video' : 'Ảnh'}
                              </span>
                            </div>
                          )}
                          {item.kind === 'video' && (
                            <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-slate-950/25">
                              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-950/75 text-white ring-1 ring-white/40">
                                <Play className="ml-0.5 h-3.5 w-3.5 fill-current" />
                              </span>
                            </span>
                          )}
                          <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/85 via-slate-950/40 to-transparent px-1.5 pb-1 pt-3 text-left">
                            <div className="truncate font-mono text-[9px] font-bold text-white">
                              {item.pipeLabel}
                            </div>
                            <div className="flex items-center justify-between font-mono text-[8.5px] text-slate-300">
                              <span>{formatFileSize(item.sizeBytes)}</span>
                              {item.kind === 'video' && item.durationSec ? (
                                <span className="text-teal-300">{formatVideoDuration(item.durationSec)}</span>
                              ) : null}
                            </div>
                          </div>
                        </button>
                        {onDeletePipeMedia && (
                          <button
                            type="button"
                            onClick={() => void onDeletePipeMedia(item.id)}
                            aria-label="Xóa tệp"
                            className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-slate-950/70 text-white active:bg-rose-600"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div>
                {pipeMedia.length > 0 && photos.length > 0 && (
                  <div className="mb-1.5 text-xs font-bold text-slate-900">
                    Ảnh tọa độ theo điểm cọc ({photos.length})
                  </div>
                )}
                {photos.length === 0 && pipeMedia.length === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-500">
                    Chưa có ảnh/video. Nhấn <strong className="text-slate-800">Ảnh</strong> để chụp theo cọc, hoặc chạm vào đoạn ống trên bản đồ để gắn ảnh &amp; video cho ống.
                  </p>
                ) : photos.length === 0 ? null : (
                  <div className="grid grid-cols-1 gap-2.5">
                    {photos.map((ph) => (
                      <div key={ph.id} className="overflow-hidden rounded-xl border border-slate-200">
                        <img
                          src={ph.dataUrl}
                          alt={ph.pointName}
                          className="max-h-44 w-full bg-slate-900 object-cover"
                        />
                        <div className="flex items-center justify-between gap-2 px-2.5 py-2">
                          <div className="min-w-0">
                            <div className="truncate text-xs font-bold text-slate-900">{ph.pointName}</div>
                            <div className="font-mono text-[10px] text-slate-500">
                              X {formatCoordVN(ph.northing, 1)} · Y {formatCoordVN(ph.easting, 1)}
                            </div>
                          </div>
                          <div className="flex shrink-0 gap-1">
                            <a
                              href={ph.dataUrl}
                              download={`${ph.pointName}_VN2000.jpg`}
                              className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-700"
                              title="Tải"
                            >
                              <Download className="h-3.5 w-3.5" />
                            </a>
                            <button
                              type="button"
                              onClick={() => onDeletePhoto(ph.id)}
                              className="flex h-8 w-8 items-center justify-center rounded-lg bg-rose-50 text-rose-600"
                              title="Xóa"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'projects' && (
            <div className="space-y-2.5">
              {/* Unified Google Drive Backup Card */}
              <CloudSyncCard
                user={cloudUser}
                activeProjectId={activeProject.id}
                activeProjectName={activeProject.name}
                activePhotoCount={photos.length}
                localProjectIds={new Set(projects.map((p) => p.id))}
                onOpenOuterSignIn={onOpenOuterSignIn}
                onSwitchAccount={onSwitchAccount}
                onSignOut={onCloudSignOut}
                driveAutoUploadPhotos={driveAutoUploadPhotos}
                onToggleDriveAutoUpload={onToggleDriveAutoUpload}
                driveRootLink={driveRootLink}
                driveBackups={driveBackups}
                driveBusy={driveBusy}
                driveProgress={driveProgress}
                driveError={driveError}
                onRefreshDrive={onRefreshDrive}
                onBackupActiveToDrive={onBackupActiveToDrive}
                onRestoreFromDrive={onRestoreFromDrive}
                onDeleteDriveBackup={onDeleteDriveBackup}
              />

              {/* Reference Layer Overlay Importer (DXF / KML / GeoJSON) */}
              <div className="rounded-xl border border-indigo-200/90 bg-indigo-50/45 p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                    <Layers className="h-3.5 w-3.5 text-indigo-600" />
                    Bản vẽ nền (DXF / KMZ / KML / GeoJSON)
                  </span>
                  <button
                    type="button"
                    onClick={() => refLayerInputRef.current?.click()}
                    className="inline-flex h-7 items-center gap-1 rounded-lg bg-indigo-600 px-2.5 text-[10.5px] font-semibold text-white active:scale-95"
                  >
                    <Upload className="h-3 w-3" />
                    Nhập DXF / KMZ / KML
                  </button>
                </div>
                {referenceLayers.length === 0 ? (
                  <p className="text-[10.5px] text-slate-500">
                    Chồng bản vẽ AutoCAD (.dxf hệ VN-2000), dữ liệu Google Earth (.kmz / .kml) hoặc .geojson lên bản đồ vệ tinh để đối chiếu &amp; ẩn/hiện nhanh ngoài thực địa.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {referenceLayers.map((layer) => {
                      const isStyling = stylingRefLayerId === layer.id;
                      const isDxf = layer.format === 'dxf';
                      const hiddenSet = new Set(layer.hiddenSubLayers || []);
                      return (
                        <div
                          key={layer.id}
                          className="rounded-xl bg-white p-2 ring-1 ring-slate-200"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => onFocusReferenceLayer(layer)}
                              className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                            >
                              <span
                                className="h-3 w-3 shrink-0 rounded-full ring-1 ring-slate-900/20"
                                style={{
                                  background:
                                    isDxf && layer.useOriginalColors
                                      ? 'conic-gradient(#EF4444, #FACC15, #22C55E, #06B6D4, #EC4899, #EF4444)'
                                      : layer.color,
                                }}
                              />
                              <div className="min-w-0">
                                <div className="truncate text-[11px] font-bold text-slate-900">
                                  {layer.name}
                                </div>
                                <div className="font-mono text-[9.5px] text-slate-500">
                                  {layer.format.toUpperCase()} · {layer.features.length} đối tượng
                                  {isDxf && layer.useOriginalColors ? ' · Màu CAD' : ''}
                                </div>
                              </div>
                            </button>
                            <div className="flex shrink-0 items-center gap-1">
                              {onUpdateReferenceLayer && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setStylingRefLayerId((prev) =>
                                      prev === layer.id ? null : layer.id
                                    )
                                  }
                                  title="Đổi màu & kiểu hiển thị"
                                  aria-label="Đổi màu lớp"
                                  className={`flex h-7 items-center gap-1 rounded-md px-1.5 text-[10px] font-bold transition ${
                                    isStyling
                                      ? 'bg-indigo-600 text-white'
                                      : 'bg-indigo-50 text-indigo-700 active:bg-indigo-100'
                                  }`}
                                >
                                  <Palette className="h-3.5 w-3.5" />
                                  Màu
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => onToggleReferenceLayer(layer.id)}
                                aria-label="Ẩn/hiện lớp"
                                className="flex h-7 w-7 items-center justify-center rounded-md bg-slate-100 text-slate-700"
                              >
                                {layer.visible ? (
                                  <Eye className="h-3.5 w-3.5" />
                                ) : (
                                  <EyeOff className="h-3.5 w-3.5" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteReferenceLayer(layer.id)}
                                aria-label="Xóa lớp"
                                className="flex h-7 w-7 items-center justify-center rounded-md bg-rose-50 text-rose-600"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>

                          {/* Inline Color, Opacity, Line Width & Sub-Layer Customizer */}
                          {isStyling && onUpdateReferenceLayer && (
                            <div className="mt-2 space-y-2 border-t border-slate-100 pt-2">
                              {isDxf && (
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[10px] font-bold text-slate-600">
                                    Chế độ màu DXF
                                  </span>
                                  <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-[10px] font-bold">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onUpdateReferenceLayer(layer.id, {
                                          useOriginalColors: false,
                                        })
                                      }
                                      className={`rounded-md px-2 py-0.5 ${
                                        !layer.useOriginalColors
                                          ? 'bg-indigo-600 text-white'
                                          : 'text-slate-600'
                                      }`}
                                    >
                                      Đổi 1 màu
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onUpdateReferenceLayer(layer.id, {
                                          useOriginalColors: true,
                                        })
                                      }
                                      className={`rounded-md px-2 py-0.5 ${
                                        layer.useOriginalColors
                                          ? 'bg-indigo-600 text-white'
                                          : 'text-slate-600'
                                      }`}
                                    >
                                      Màu CAD gốc
                                    </button>
                                  </div>
                                </div>
                              )}

                              <div className="flex flex-wrap items-center gap-1.5">
                                {DXF_COLOR_PRESETS.map((preset) => {
                                  const active =
                                    !layer.useOriginalColors &&
                                    layer.color.toUpperCase() === preset.hex.toUpperCase();
                                  return (
                                    <button
                                      key={preset.hex}
                                      type="button"
                                      title={preset.label}
                                      onClick={() =>
                                        onUpdateReferenceLayer(layer.id, {
                                          color: preset.hex,
                                          useOriginalColors: false,
                                        })
                                      }
                                      className={`flex h-6 w-6 items-center justify-center rounded-md border transition active:scale-95 ${
                                        active
                                          ? 'scale-105 border-slate-900 ring-2 ring-indigo-500'
                                          : 'border-slate-300'
                                      }`}
                                      style={{ backgroundColor: preset.hex }}
                                    >
                                      {active && (
                                        <Check
                                          className={`h-3 w-3 ${
                                            preset.hex === '#FFFFFF' || preset.hex === '#FACC15'
                                              ? 'text-slate-950'
                                              : 'text-white'
                                          }`}
                                        />
                                      )}
                                    </button>
                                  );
                                })}
                                <label
                                  title="Chọn màu tùy chỉnh"
                                  className="flex h-6 cursor-pointer items-center gap-1 rounded-md border border-slate-300 bg-slate-50 px-1.5 text-[9.5px] font-semibold text-slate-700"
                                >
                                  <input
                                    type="color"
                                    value={layer.color}
                                    onChange={(e) =>
                                      onUpdateReferenceLayer(layer.id, {
                                        color: e.target.value,
                                        useOriginalColors: false,
                                      })
                                    }
                                    className="h-3.5 w-3.5 cursor-pointer border-0 bg-transparent p-0"
                                  />
                                  Khác
                                </label>
                              </div>

                              <div className="grid grid-cols-2 gap-2">
                                <div>
                                  <div className="flex justify-between text-[9.5px] font-semibold text-slate-500">
                                    <span>Độ rõ</span>
                                    <span className="font-mono">
                                      {Math.round((layer.opacity ?? 0.92) * 100)}%
                                    </span>
                                  </div>
                                  <input
                                    type="range"
                                    min={0.25}
                                    max={1}
                                    step={0.05}
                                    value={layer.opacity ?? 0.92}
                                    onChange={(e) =>
                                      onUpdateReferenceLayer(layer.id, {
                                        opacity: parseFloat(e.target.value),
                                      })
                                    }
                                    className="mt-0.5 h-1.5 w-full accent-indigo-600"
                                  />
                                </div>
                                <div>
                                  <div className="mb-0.5 text-[9.5px] font-semibold text-slate-500">
                                    Độ dày nét
                                  </div>
                                  <div className="grid grid-cols-3 gap-1 text-[9.5px] font-bold">
                                    {[
                                      { val: 1.4, lbl: 'Mảnh' },
                                      { val: 2.2, lbl: 'Vừa' },
                                      { val: 3.2, lbl: 'Đậm' },
                                    ].map((opt) => (
                                      <button
                                        key={opt.val}
                                        type="button"
                                        onClick={() =>
                                          onUpdateReferenceLayer(layer.id, {
                                            lineWeight: opt.val,
                                          })
                                        }
                                        className={`h-5 rounded ring-1 ${
                                          Math.abs((layer.lineWeight ?? 2.2) - opt.val) < 0.25
                                            ? 'bg-indigo-600 text-white ring-indigo-600'
                                            : 'bg-slate-50 text-slate-700 ring-slate-200'
                                        }`}
                                      >
                                        {opt.lbl}
                                      </button>
                                    ))}
                                  </div>
                                </div>
                              </div>

                              {isDxf && layer.subLayers && layer.subLayers.length > 0 && (() => {
                                const visibleSubCount = layer.subLayers.filter(
                                  (sl) => !sl.omittedFromCache && !hiddenSet.has(sl.name)
                                ).length;
                                return (
                                  <div className="pt-0.5">
                                    <div className="mb-1 flex items-center justify-between gap-2">
                                      <span className="text-[9.5px] font-bold text-slate-500">
                                        Bật/tắt Layer CAD ({visibleSubCount}/{layer.subLayers.length})
                                      </span>
                                      <div className="flex items-center gap-1.5 text-[9.5px] font-semibold">
                                        <button
                                          type="button"
                                          onClick={() =>
                                            onUpdateReferenceLayer(layer.id, {
                                              hiddenSubLayers: layer.subLayers!
                                                .filter((sl) => sl.omittedFromCache)
                                                .map((sl) => sl.name),
                                            })
                                          }
                                          className="text-indigo-600 hover:underline"
                                        >
                                          Hiện hết
                                        </button>
                                        <span className="text-slate-300">·</span>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            onUpdateReferenceLayer(layer.id, {
                                              hiddenSubLayers: layer.subLayers!.map(
                                                (sl) => sl.name
                                              ),
                                            })
                                          }
                                          className="text-slate-500 hover:underline"
                                        >
                                          Ẩn hết
                                        </button>
                                      </div>
                                    </div>
                                    <div className="flex max-h-28 flex-wrap gap-1 overflow-y-auto">
                                      {layer.subLayers.map((sl) => {
                                        const isOmitted = Boolean(sl.omittedFromCache);
                                        const isHidden = isOmitted || hiddenSet.has(sl.name);
                                        return (
                                          <button
                                            key={sl.name}
                                            type="button"
                                            disabled={isOmitted}
                                            title={
                                              isOmitted
                                                ? 'Lớp quá nặng chưa nạp sẵn — nạp lại DXF để bật'
                                                : `${sl.name} (${sl.count.toLocaleString('vi-VN')})`
                                            }
                                            onClick={() => {
                                              if (isOmitted) return;
                                              const next = new Set(hiddenSet);
                                              if (hiddenSet.has(sl.name)) next.delete(sl.name);
                                              else next.add(sl.name);
                                              onUpdateReferenceLayer(layer.id, {
                                                hiddenSubLayers: Array.from(next),
                                              });
                                            }}
                                            className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-mono text-[9.5px] font-semibold ring-1 transition ${
                                              isOmitted
                                                ? 'cursor-not-allowed bg-slate-100 text-slate-400 opacity-60 ring-slate-200'
                                                : isHidden
                                                  ? 'bg-slate-100 text-slate-400 line-through ring-slate-200'
                                                  : 'bg-indigo-50 text-indigo-900 ring-indigo-200'
                                            }`}
                                          >
                                            <span
                                              className="h-2 w-2 rounded-full"
                                              style={{
                                                backgroundColor: layer.useOriginalColors
                                                  ? sl.color
                                                  : layer.color,
                                              }}
                                            />
                                            {sl.name}
                                          </button>
                                        );
                                      })}
                                    </div>
                                  </div>
                                );
                              })()}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowNewForm((v) => !v)}
                  className="flex h-9 items-center justify-center gap-1 rounded-xl bg-sky-600 text-[11px] font-semibold text-white"
                >
                  <FolderPlus className="h-3.5 w-3.5" />
                  Tạo mới
                </button>
                <button
                  type="button"
                  onClick={() => importInputRef.current?.click()}
                  className="flex h-9 items-center justify-center gap-1 rounded-xl bg-slate-900 text-[11px] font-semibold text-white"
                >
                  <Upload className="h-3.5 w-3.5 text-sky-300" />
                  Nhập .zip
                </button>
                <button
                  type="button"
                  onClick={onLoadSampleProject}
                  className="h-9 rounded-xl bg-slate-100 px-2 text-[11px] font-semibold text-slate-700 whitespace-nowrap"
                >
                  Dữ liệu mẫu
                </button>
              </div>

              {projects.length >= 2 && onMergeProjects && (
                <button
                  type="button"
                  onClick={() => setShowMergeModal(true)}
                  className="flex h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 text-xs font-bold text-indigo-800 transition active:bg-indigo-100"
                >
                  <Merge className="h-3.5 w-3.5 text-indigo-600" />
                  Gộp nhiều dự án thành 1 bản vẽ tổng ({projects.length} dự án)
                </button>
              )}

              {showNewForm && (
                <form onSubmit={handleCreate} className="space-y-2 rounded-xl border border-sky-200 bg-sky-50/60 p-2.5">
                  <input
                    type="text"
                    required
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="Tên tuyến..."
                    className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium"
                  />
                  <input
                    type="text"
                    value={newNotes}
                    onChange={(e) => setNewNotes(e.target.value)}
                    placeholder="Ghi chú..."
                    className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowNewForm(false)}
                      className="h-7 rounded-md px-2 text-xs text-slate-600"
                    >
                      Hủy
                    </button>
                    <button
                      type="submit"
                      className="h-7 rounded-md bg-sky-600 px-3 text-xs font-semibold text-white"
                    >
                      Tạo
                    </button>
                  </div>
                </form>
              )}

              <div className="space-y-1.5">
                {projects.map((p) => {
                  const isActive = p.id === activeProject.id;
                  const pProv = getProvinceById(p.provinceId);
                  const stats = p.unifiedGraph
                    ? null
                    : computeRouteStats(p.points);
                  const unifiedLen = p.unifiedGraph
                    ? computeNetworkQuantitySummary(p.points, [], p.pipeLinks || [], [], true).totalLength
                    : 0;
                  const isEditing = editingId === p.id;

                  return (
                    <div
                      key={p.id}
                      className={`rounded-xl border p-2.5 ${
                        isActive ? 'border-sky-600 bg-sky-50/60' : 'border-slate-200 bg-white'
                      }`}
                    >
                      {isEditing ? (
                        <form onSubmit={handleSaveEdit} className="space-y-1.5">
                          <input
                            type="text"
                            required
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            className="h-8 w-full rounded-lg border border-slate-300 bg-white px-2 text-xs font-semibold"
                          />
                          <input
                            type="text"
                            value={editNotes}
                            onChange={(e) => setEditNotes(e.target.value)}
                            placeholder="Ghi chú..."
                            className="h-8 w-full rounded-lg border border-slate-300 bg-white px-2 text-xs"
                          />
                          <div className="flex justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="h-7 px-2 text-xs text-slate-600"
                            >
                              Hủy
                            </button>
                            <button
                              type="submit"
                              className="h-7 rounded-md bg-slate-900 px-2.5 text-xs font-semibold text-white"
                            >
                              Lưu
                            </button>
                          </div>
                        </form>
                      ) : (
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => onSelectProject(p.id)}
                            className="min-w-0 flex-1 text-left"
                          >
                            <div className="truncate text-xs font-bold text-slate-900">{p.name}</div>
                            <div className="font-mono text-[10px] text-slate-500">
                              {pProv.name.replace('TP. ', '')}
                              {p.unifiedGraph
                                ? ` · ${p.points.length} nút · ${(p.pipeLinks || []).length} ống · ${formatDistance(unifiedLen)}`
                                : p.points.length === 0 && (p.standalonePoints || []).length > 0
                                  ? ` · ${p.standalonePoints!.length} nút rời`
                                  : ` · ${p.points.length}đ${
                                      (p.standalonePoints || []).length > 0
                                        ? ` + ${p.standalonePoints!.length} rời`
                                        : ''
                                    } · ${formatDistance(stats?.totalLength || 0)}`}
                            </div>
                          </button>
                          <div className="flex shrink-0 gap-1">
                            <button
                              type="button"
                              onClick={() => handleStartEdit(p)}
                              aria-label="Sửa"
                              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 active:bg-slate-200"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            {projects.length > 1 && (
                              <button
                                type="button"
                                onClick={() => setPendingDeleteProject(p)}
                                aria-label="Xóa"
                                className="flex h-8 w-8 items-center justify-center rounded-lg text-rose-600 active:bg-rose-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Delete Local Project Confirmation Dialog */}
      {pendingDeleteProject && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-[1px]"
          onClick={() => setPendingDeleteProject(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white p-4 shadow-2xl ring-1 ring-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-100 text-rose-600">
                <AlertTriangle className="h-4.5 w-4.5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900">Xóa dự án này?</h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  Bạn có chắc muốn xóa dự án{' '}
                  <strong className="text-slate-900">&ldquo;{pendingDeleteProject.name}&rdquo;</strong>{' '}
                  {pendingDeleteProject.unifiedGraph
                    ? `(${pendingDeleteProject.points.length} nút, ${(pendingDeleteProject.pipeLinks || []).length} ống)`
                    : `(${pendingDeleteProject.points.length} điểm tuyến chính${
                        (pendingDeleteProject.branches || []).length > 0
                          ? `, ${(pendingDeleteProject.branches || []).length} nhánh`
                          : ''
                      }${
                        (pendingDeleteProject.standalonePoints || []).length > 0
                          ? `, ${(pendingDeleteProject.standalonePoints || []).length} điểm rời`
                          : ''
                      })`}{' '}
                  khỏi thiết bị này không? Toàn bộ dữ liệu và ảnh cục bộ của dự án sẽ không thể khôi phục (bản sao lưu trên Google Drive nếu có vẫn được giữ nguyên).
                </p>
              </div>
            </div>

            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingDeleteProject(null)}
                className="h-9 rounded-xl bg-slate-100 px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-200"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => {
                  const targetId = pendingDeleteProject.id;
                  setPendingDeleteProject(null);
                  onDeleteProject(targetId);
                }}
                className="h-9 rounded-xl bg-rose-600 px-3.5 text-xs font-bold text-white hover:bg-rose-700 active:scale-[0.98]"
              >
                Xóa dự án
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Conflict Resolution Sheet when importing a ZIP matching an existing project ID */}
      {pendingImport && (
        <div
          className="fixed inset-0 z-[60] flex items-end justify-center bg-slate-950/70 backdrop-blur-[1px]"
          onClick={() => setPendingImport(null)}
        >
          <div
            className="w-full max-w-md rounded-t-3xl bg-white px-4 pb-safe pt-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-2 h-1 w-9 rounded-full bg-slate-300" />
            <h3 className="text-sm font-bold text-slate-900">Công trình đã tồn tại trên máy</h3>
            <p className="mt-1 text-xs text-slate-600">
              <strong>{pendingImport.data.project.name}</strong>
            </p>
            <div className="mt-2.5 grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-2.5 text-[11px]">
              <div>
                <div className="text-slate-500">Bản trên máy</div>
                <div className="font-mono font-bold text-slate-900">
                  {pendingImport.existing.points.length} điểm
                </div>
                <div className="text-[10px] text-slate-400">
                  {new Date(pendingImport.existing.updatedAt).toLocaleString('vi-VN')}
                </div>
              </div>
              <div>
                <div className="text-sky-700">Bản trong tệp ZIP</div>
                <div className="font-mono font-bold text-sky-800">
                  {pendingImport.data.project.points.length} điểm · {pendingImport.data.photos.length} ảnh
                </div>
                <div className="text-[10px] text-slate-400">
                  {new Date(pendingImport.data.project.updatedAt).toLocaleString('vi-VN')}
                </div>
              </div>
            </div>

            <div className="mt-3 space-y-2">
              <button
                type="button"
                onClick={async () => {
                  const data = pendingImport.data;
                  setPendingImport(null);
                  await onImportPackage(data, 'overwrite');
                  onClose();
                }}
                className="flex h-11 w-full flex-col items-center justify-center rounded-xl bg-sky-600 text-white active:scale-[0.98]"
              >
                <span className="text-xs font-bold">Ghi đè bản hiện tại</span>
                <span className="text-[10px] text-sky-100">Cập nhật nguyên bản mới từ tệp ZIP</span>
              </button>

              <button
                type="button"
                onClick={async () => {
                  const data = pendingImport.data;
                  setPendingImport(null);
                  await onImportPackage(data, 'merge');
                  onClose();
                }}
                className="flex h-11 w-full flex-col items-center justify-center rounded-xl bg-slate-900 text-white active:scale-[0.98]"
              >
                <span className="text-xs font-bold">Gộp thêm ảnh & giữ bản mới nhất</span>
                <span className="text-[10px] text-slate-300">Giữ lại toàn bộ ảnh của cả 2 phiên</span>
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    const data = pendingImport.data;
                    setPendingImport(null);
                    await onImportPackage(data, 'copy');
                    onClose();
                  }}
                  className="h-10 rounded-xl bg-slate-100 text-xs font-semibold text-slate-800"
                >
                  Lưu thành bản sao
                </button>
                <button
                  type="button"
                  onClick={() => setPendingImport(null)}
                  className="h-10 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600"
                >
                  Hủy
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {confirmDeleteRoute && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-[1px]"
          onClick={() => setConfirmDeleteRoute(null)}
        >
          <div
            className="w-full max-w-xs rounded-2xl bg-white p-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-2.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
                <Trash2 className="h-4.5 w-4.5" />
              </span>
              <div className="min-w-0 flex-1">
                <h3 className="text-sm font-bold text-slate-900">
                  {confirmDeleteRoute.kind === 'main'
                    ? isUnified
                      ? 'Xóa toàn bộ nút & ống?'
                      : 'Xóa tuyến chính?'
                    : confirmDeleteRoute.kind === 'standalone'
                      ? 'Xóa điểm độc lập?'
                      : 'Xóa tuyến nhánh?'}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  {confirmDeleteRoute.kind === 'main'
                    ? isUnified
                      ? `Bạn có chắc muốn xóa toàn bộ ${confirmDeleteRoute.count} nút (và các đoạn ống đang nối) trong dự án này?`
                      : `Bạn có chắc muốn xóa toàn bộ ${confirmDeleteRoute.count} điểm trên tuyến chính?`
                    : confirmDeleteRoute.kind === 'standalone'
                      ? `Bạn có chắc muốn xóa toàn bộ ${confirmDeleteRoute.count} điểm độc lập?`
                      : `Bạn có chắc muốn xóa "${confirmDeleteRoute.name}" (${confirmDeleteRoute.count} điểm)?`}
                </p>
              </div>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteRoute(null)}
                className="h-10 rounded-xl bg-slate-100 text-xs font-semibold text-slate-800 active:bg-slate-200"
              >
                Không
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = confirmDeleteRoute;
                  setConfirmDeleteRoute(null);
                  if (target.kind === 'main') {
                    onClearMainRoute();
                  } else if (target.kind === 'standalone') {
                    onClearStandalonePoints();
                  } else {
                    onDeleteBranch(target.id);
                  }
                }}
                className="h-10 rounded-xl bg-rose-600 text-xs font-bold text-white active:scale-[0.98]"
              >
                Có
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Auto-Renumber Route Dialog */}
      {showRenumberModal && onRenumberRoute && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-[1px]"
          onClick={() => setShowRenumberModal(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white p-4 shadow-2xl ring-1 ring-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-2.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
                <Hash className="h-4.5 w-4.5" />
              </span>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900">
                  Đánh lại số cọc ({activeRouteLabel})
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  Tự động đánh lại thứ tự tên cọc theo chiều dài tuyến. Bạn có thể bấm Hoàn tác nếu muốn quay lại tên cũ.
                </p>
              </div>
            </div>

            <div className="mt-3.5 space-y-2">
              {isUnified && resolvedPipeLinks.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setShowRenumberModal(false);
                      onRenumberRoute('topology_normal');
                    }}
                    className="flex w-full flex-col items-start rounded-xl border border-sky-300 bg-sky-50/80 px-3 py-2.5 text-left transition active:bg-sky-100"
                  >
                    <span className="text-xs font-bold text-sky-950">
                      Theo Tuyến chính & Nhánh (giữ nút đặc biệt)
                    </span>
                    <span className="mt-0.5 text-[10.5px] text-sky-800/85">
                      Tuyến chính: C1, C2... · Nhánh: N1.1, N1.2... · Độc lập: DL1... (giữ Van/ĐH)
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowRenumberModal(false);
                      onRenumberRoute('topology_all');
                    }}
                    className="flex w-full flex-col items-start rounded-xl border border-indigo-200 bg-indigo-50/70 px-3 py-2.5 text-left transition active:bg-indigo-100"
                  >
                    <span className="text-xs font-bold text-indigo-950">
                      Theo Tuyến chính & Nhánh (đánh lại tất cả)
                    </span>
                    <span className="mt-0.5 text-[10.5px] text-indigo-800/85">
                      Đặt lại tên mọi cọc theo sơ đồ nối ống thực tế: C1.., N1.1.., DL1..
                    </span>
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={() => {
                  setShowRenumberModal(false);
                  onRenumberRoute('normal_only');
                }}
                className="flex w-full flex-col items-start rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2.5 text-left transition active:bg-emerald-100"
              >
                <span className="text-xs font-bold text-emerald-950">
                  Chỉ đánh lại cọc thường (C1, C2, C3...)
                </span>
                <span className="mt-0.5 text-[10.5px] text-emerald-800/80">
                  Giữ nguyên tên các nút đặc biệt (Van, Đấu nối, Đồng hồ...)
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowRenumberModal(false);
                  onRenumberRoute('all_by_type');
                }}
                className="flex w-full flex-col items-start rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-left transition active:bg-slate-100"
              >
                <span className="text-xs font-bold text-slate-900">
                  Đánh lại tất cả theo tiền tố loại cọc
                </span>
                <span className="mt-0.5 text-[10.5px] text-slate-600">
                  VD: C1, C2... · VC1, VC2... · DH1, DH2...
                </span>
              </button>

              <button
                type="button"
                onClick={() => setShowRenumberModal(false)}
                className="h-9 w-full rounded-xl bg-slate-100 text-xs font-semibold text-slate-600 active:bg-slate-200"
              >
                Hủy
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Merge Multiple Projects Modal */}
      {onMergeProjects && (
        <MergeProjectsModal
          open={showMergeModal}
          projects={projects}
          activeProjectId={activeProject.id}
          onClose={() => setShowMergeModal(false)}
          onConfirmMerge={async (opts) => {
            await onMergeProjects(opts);
            setShowMergeModal(false);
            onClose();
          }}
        />
      )}

      <PipeMediaLightbox
        item={viewerPipeMedia}
        onClose={() => setViewerPipeMedia(null)}
        onDelete={onDeletePipeMedia}
      />

      {showPdfPreview && (
        <PdfReportPreviewModal
          project={activeProject}
          photos={photos}
          routeColor={routeColor || '#0284C7'}
          customSurfaces={customSurfaces}
          onClose={() => setShowPdfPreview(false)}
          onExported={() => onNotify('Đã xuất báo cáo PDF trọn gói kèm bản đồ OSM.')}
        />
      )}

      {showQaModal && (
        <NetworkQaModal
          project={activeProject}
          photos={photos}
          nodeTypes={nodeTypes}
          onClose={() => setShowQaModal(false)}
          onFocusPoint={(pointId) => {
            const allPts = [
              ...activeProject.points,
              ...branches.flatMap((b) => b.points),
              ...standalonePoints,
            ];
            const found = allPts.find((p) => p.id === pointId);
            if (found) {
              setShowQaModal(false);
              onFocusPoint(found);
            }
          }}
          onEditPipeLink={(linkId) => {
            setShowQaModal(false);
            onClose();
            onEditPipeLink?.(linkId);
          }}
        />
      )}

      {pendingDxfDoc && (
        <DxfImportModal
          doc={pendingDxfDoc}
          defaultProvinceId={activeProject.provinceId}
          defaultZone={activeProject.zone}
          onClose={() => setPendingDxfDoc(null)}
          onConfirmImport={(layer) => {
            onAddReferenceLayer(layer);
            setPendingDxfDoc(null);
            onClose();
            onNotify(
              `Đã chồng bản vẽ DXF "${layer.name}" (${layer.features.length} đối tượng) lên bản đồ.`
            );
          }}
        />
      )}
    </div>
  );
};
