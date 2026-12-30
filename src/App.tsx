import {
  AlertTriangle,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Eye,
  EyeOff,
  GitCommitHorizontal,
  Hand,
  Layers,
  Link2,
  List,
  MapPin,
  Move,
  Navigation,
  Paintbrush,
  Palette,
  Pause,
  PenLine,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Route,
  Ruler,
  Search,
  Square,
  Trash2,
  Undo2,
  Upload,
  WifiOff,
  Wrench,
  X,
} from 'lucide-react';
import { onAuthStateChanged, User } from 'firebase/auth';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  auth,
  clearDriveAccessToken,
  consumeGoogleRedirectResult,
  getDriveAccessToken,
  isGoogleSigningIn,
  signInWithGoogle,
  signOutFirebase,
} from './firebase';
import { formatCloudErrorMessage } from './utils/cloudSync';
import {
  DriveAuthError,
  DriveBackupSummary,
  backupProjectAndPhotosToDrive,
  clearDriveFolderCache,
  deleteDriveBackupFolder,
  formatDriveErrorMessage,
  listDriveBackups,
  restoreProjectAndPhotosFromDrive,
  updateRenamedPhotoOnDrive,
  uploadSinglePhotoToDrive,
} from './utils/googleDriveSync';
import {
  EditPointSheet,
  EditSegmentSheet,
  PipeAttributeSheet,
  QuickNodeSheet,
} from './components/AttributeSheet';
import {
  CreatePointModal,
  InsertPointContext,
  PendingPointDraft,
} from './components/CreatePointModal';
import { DxfImportModal } from './components/DxfImportModal';
import { DxfLayersEditorModal } from './components/DxfLayersEditorModal';
import { GoogleAuthGate } from './components/GoogleAuthGate';
import { MAP_TOOL_BTN_ACTIVE, MAP_TOOL_BTN_IDLE } from './components/MapLockIcon';
import { MapSearchPanel, SearchablePointItem } from './components/MapSearchPanel';
import { NodeTypesModal } from './components/NodeTypesModal';
import { PhotoWatermarkModal } from './components/PhotoWatermarkModal';
import { PrintViewportModal } from './components/PrintViewportModal';
import { PWAInstallFloatingButton } from './components/PWAInstallFloatingButton';
import { ProjectsAndExportView } from './components/ProjectsAndExportView';
import { RdpReviewModal } from './components/RdpReviewModal';
import { SaveFileLocationModal } from './components/SaveFileLocationModal';
import { SettingsAndRoadmapModal } from './components/SettingsAndRoadmapModal';
import { StakeoutOverlay } from './components/StakeoutOverlay';
import { ViewPointPhotoSheet } from './components/ViewPointPhotoSheet';
import { MapboxSurveyMap } from './components/MapboxSurveyMap';
import { SurveyMap } from './components/SurveyMap';
import { DXF_COLOR_PRESETS, parseDxfText, ParsedDxfDocument } from './utils/dxfImport';
import { parseReferenceLayerFile } from './utils/referenceLayers';
import { getProvinceById } from './data/vnProvinces';
import { useMobileLandscape } from './hooks/useMobileLandscape';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { TempCoordinatePin } from './utils/coordinateParser';
import { MapViewportCapture } from './utils/mapViewportPrint';
import {
  BasemapType,
  GeoPhoto,
  getPipeDiameterColor,
  GPSFilterConfig,
  MapBounds,
  NodeMeta,
  NodeType,
  PIPE_DIAMETER_META_LIST,
  PIPE_DIAMETERS,
  PIPE_MATERIALS,
  PipeAttributes,
  PipeBendVertex,
  PipeDiameter,
  PipeMaterial,
  PipeMediaItem,
  PipeSegmentTarget,
  ProjectionZone,
  RecordingState,
  ReferenceLayer,
  STANDALONE_ROUTE_ID,
  SurfaceMeta,
  SurfaceType,
  SurveyBranch,
  SurveyMode,
  SurveyPipeLink,
  SurveyPoint,
  SurveyProject,
  isMapboxBasemap,
} from './types/survey';
import {
  computeSuggestedPointName,
  getNodeMeta,
  loadNodeTypes,
  mergeImportedNodeTypes,
  sanitizeNodeCode,
  saveNodeTypes,
} from './utils/nodeTypes';
import {
  createCustomSurface,
  getAllSurfaces,
  getSurfaceMeta,
  loadCustomSurfaces,
  resolveSurfaceShortLabel,
  saveCustomSurfaces,
} from './utils/surfaces';
import {
  MapQuotaConfig,
  MapQuotaUsage,
  getQuotaStatus,
  isMapboxConfigured,
  loadMapQuotaConfig,
  loadMapQuotaUsage,
  loadUserMapboxToken,
  recordMapOpen,
  resetMapQuotaUsage,
  saveMapQuotaConfig,
  saveUserMapboxToken,
} from './utils/mapQuota';
import {
  computeNetworkQuantitySummary,
  computePipeLinkLength,
  computePolygonAreaMeters2,
  computeRouteStats,
  findClosestPipeLinkSplit,
  findClosestSegmentIndex,
  findClosestSubSegmentOnLink,
  formatArea,
  formatDistance,
  getPipeLinkMidpoint,
  haversineDistance,
  planarDistance,
} from './utils/geometry';
import { migrateProjectToUnifiedGraph } from './utils/projectMigration';
import { fetchElevations } from './utils/elevation';
import { createSampleDemoBundle } from './utils/sampleRoute';
import {
  deletePhotoById,
  deletePipeMediaById,
  deleteProjectById,
  loadAllProjects,
  loadPhotosByProject,
  loadPipeMediaByProject,
  loadSettings,
  replaceProjectAndPhotos,
  savePhoto,
  savePipeMedia,
  saveProject,
  saveSettings,
} from './utils/storage';
import {
  buildAllPointsMap,
  buildLinkPipeKey,
  buildSegmentPipeKey,
  createPipeMediaItemFromFile,
} from './utils/pipeMedia';
import { ImportedPackageData } from './utils/packageIO';
import {
  formatCoordVN,
  formatLatLon,
  formatMeridianLabel,
  getEffectiveCentralMeridian,
  wgs84ToVN2000,
} from './utils/vn2000';
import { reStampWatermarkedPhotoDataUrl } from './utils/watermark';
import { renumberProjectByTopology } from './utils/networkTools';

const DEFAULT_PIPE_ATTRS: PipeAttributes = {
  diameter: '',
  material: '',
  surface: '',
};

const MAX_HISTORY_STEPS = 50;

interface RouteSnapshot {
  points: SurveyPoint[];
  branches: SurveyBranch[];
  standalonePoints: SurveyPoint[];
  pipeLinks: SurveyPipeLink[];
  activeRouteId: 'main' | string;
}

function cloneRouteSnapshot(proj: SurveyProject, routeId: 'main' | string): RouteSnapshot {
  return {
    points: proj.points.map((pt) => ({ ...pt })),
    branches: (proj.branches || []).map((br) => ({
      ...br,
      points: br.points.map((pt) => ({ ...pt })),
    })),
    standalonePoints: (proj.standalonePoints || []).map((pt) => ({ ...pt })),
    pipeLinks: (proj.pipeLinks || []).map((lk) => ({
      ...lk,
      waypoints: lk.waypoints ? lk.waypoints.map((wp) => ({ ...wp })) : undefined,
    })),
    activeRouteId: routeId,
  };
}

function createEmptyProject(name: string, provinceId: string, zone: ProjectionZone, notes = ''): SurveyProject {
  const now = Date.now();
  return {
    id: `proj_${now}_${Math.random().toString(36).slice(2, 6)}`,
    name,
    notes,
    provinceId,
    zone,
    unifiedGraph: true,
    points: [],
    branches: [],
    standalonePoints: [],
    pipeLinks: [],
    createdAt: now,
    updatedAt: now,
  };
}

export default function App() {
  const isOnline = useOnlineStatus();
  const { isMobileLandscape, isLandscapeLocked, isMobileDevice, toggleLandscapeMode } =
    useMobileLandscape();
  const initialSettings = useMemo(() => loadSettings(), []);
  const captureViewportRef = useRef<(() => MapViewportCapture | null) | null>(null);
  const [showPrintModal, setShowPrintModal] = useState(false);
  const [printCapture, setPrintCapture] = useState<MapViewportCapture | null>(null);

  const [projects, setProjects] = useState<SurveyProject[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(initialSettings.activeProjectId);
  const [photos, setPhotos] = useState<GeoPhoto[]>([]);
  const [pipeMedia, setPipeMedia] = useState<PipeMediaItem[]>([]);
  const [hydrated, setHydrated] = useState(false);

  const [basemap, setBasemap] = useState<BasemapType>(initialSettings.defaultBasemap);
  const [waybackReleaseId, setWaybackReleaseId] = useState<string>(initialSettings.waybackReleaseId);
  const [showWaybackLabels, setShowWaybackLabels] = useState<boolean>(initialSettings.showWaybackLabels);
  const [quotaConfig, setQuotaConfig] = useState<MapQuotaConfig>(() => loadMapQuotaConfig());
  const [quotaUsage, setQuotaUsage] = useState<MapQuotaUsage>(() => loadMapQuotaUsage());
  const [userMapboxToken, setUserMapboxToken] = useState<string>(() => loadUserMapboxToken());
  const [dismissedQuotaBanner, setDismissedQuotaBanner] = useState(false);
  const [mapboxForceDisabled, setMapboxForceDisabled] = useState(false);
  const hasCountedInitialLoadRef = useRef(false);
  const [mode, setMode] = useState<SurveyMode>('crosshair');
  const [isViewMode, setIsViewMode] = useState(false);
  const [coordDisplay, setCoordDisplay] = useState<'vn2000' | 'wgs84'>(initialSettings.coordDisplay);
  const [showPointLabels, setShowPointLabels] = useState<boolean>(initialSettings.showPointLabels);
  const [showPipeLabels, setShowPipeLabels] = useState<boolean>(() => {
    try {
      return localStorage.getItem('thuylo_show_pipe_labels') !== 'false';
    } catch {
      return true;
    }
  });
  const handleChangeShowPipeLabels = useCallback((v: boolean) => {
    setShowPipeLabels(v);
    try {
      localStorage.setItem('thuylo_show_pipe_labels', v ? 'true' : 'false');
    } catch {
      // ignore storage errors
    }
  }, []);
  const [showDiameterLegend, setShowDiameterLegend] = useState(false);
  const [showRefLayersPopover, setShowRefLayersPopover] = useState(false);
  const [editingDxfLayersId, setEditingDxfLayersId] = useState<string | null>(null);
  const [hideBasemap, setHideBasemap] = useState(false);
  const [quickDxfDoc, setQuickDxfDoc] = useState<ParsedDxfDocument | null>(null);
  const quickDxfInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedRefPoint, setSelectedRefPoint] = useState<{
    lat: number;
    lon: number;
    label: string;
    layerName?: string;
  } | null>(null);
  const [pointPrefix, setPointPrefix] = useState<string>(initialSettings.pointPrefix);
  const [routeColor, setRouteColor] = useState<string>(initialSettings.routeColor || '#0EA5E9');
  const [autoFetchDem, setAutoFetchDem] = useState<boolean>(initialSettings.autoFetchDem ?? true);
  const autoFetchDemRef = useRef<boolean>(autoFetchDem);
  useEffect(() => {
    autoFetchDemRef.current = autoFetchDem;
  }, [autoFetchDem]);
  const [recordingState, setRecordingState] = useState<RecordingState>('idle');
  const [isSimulating, setIsSimulating] = useState(false);
  const [wakeLockActive, setWakeLockActive] = useState(false);

  const [gpsFilter, setGpsFilter] = useState<GPSFilterConfig>(initialSettings.gpsFilter);
  const [pipeAttrs, setPipeAttrs] = useState<PipeAttributes>(DEFAULT_PIPE_ATTRS);
  const [customSurfaces, setCustomSurfaces] = useState<SurfaceMeta[]>(() => loadCustomSurfaces());
  const [nodeTypes, setNodeTypes] = useState<NodeMeta[]>(() => loadNodeTypes());

  const handleChangeNodeTypes = useCallback((next: NodeMeta[]) => {
    setNodeTypes(next);
    saveNodeTypes(next);
    const normalMeta = next.find((n) => n.type === 'normal');
    if (normalMeta && normalMeta.code) {
      setPointPrefix(normalMeta.code);
    }
  }, []);

  const handleChangePointPrefix = useCallback((prefix: string) => {
    const clean = sanitizeNodeCode(prefix, 'C');
    setPointPrefix(clean);
    setNodeTypes((prev) => {
      const next = prev.map((n) => (n.type === 'normal' ? { ...n, code: clean } : n));
      saveNodeTypes(next);
      return next;
    });
  }, []);

  const handleCreateCustomSurface = useCallback((label: string, color: string): SurfaceMeta => {
    const created = createCustomSurface(label, color, customSurfaces);
    const next = [...customSurfaces, created];
    setCustomSurfaces(next);
    saveCustomSurfaces(next);
    return created;
  }, [customSurfaces]);

  const handleDeleteCustomSurface = useCallback((type: SurfaceType) => {
    setCustomSurfaces((prev) => {
      const next = prev.filter((s) => s.type !== type);
      saveCustomSurfaces(next);
      return next;
    });
  }, []);

  const [centerCoord, setCenterCoord] = useState<{ lat: number; lon: number }>({
    lat: 10.9288,
    lon: 108.1002,
  });
  const [userLocation, setUserLocation] = useState<{
    lat: number;
    lon: number;
    accuracy: number;
    speed: number | null;
  } | null>(null);
  const [recenterTrigger, setRecenterTrigger] = useState<{
    lat: number;
    lon: number;
    zoom?: number;
    seq: number;
  } | null>(null);
  const [fitTrigger, setFitTrigger] = useState(0);

  // Modals / Bottom Sheets
  const [showPipeSheet, setShowPipeSheet] = useState(false);
  const [showNodeSheet, setShowNodeSheet] = useState(false);
  const [showNodeTypesModal, setShowNodeTypesModal] = useState(false);
  const [pendingNewPoint, setPendingNewPoint] = useState<PendingPointDraft | null>(null);
  const [editingPoint, setEditingPoint] = useState<SurveyPoint | null>(null);
  const [viewingPoint, setViewingPoint] = useState<{ point: SurveyPoint; routeId: 'main' | string } | null>(null);
  const [showSearchPanel, setShowSearchPanel] = useState(false);
  const [tempCoordPin, setTempCoordPin] = useState<TempCoordinatePin | null>(null);
  const [tempPinCardCollapsed, setTempPinCardCollapsed] = useState(false);
  const [highlightedPointId, setHighlightedPointId] = useState<string | null>(null);
  const [syncingChanges, setSyncingChanges] = useState(false);
  const [editingSegment, setEditingSegment] = useState<PipeSegmentTarget | null>(null);
  const [repositioningPoint, setRepositioningPoint] = useState<SurveyPoint | null>(null);
  const [showPhotoModal, setShowPhotoModal] = useState(false);
  const [photoTargetPoint, setPhotoTargetPoint] = useState<SurveyPoint | null>(null);
  const [showProjectsModal, setShowProjectsModal] = useState(false);
  const [projectsSheetTab, setProjectsSheetTab] = useState<'points' | 'quantities' | 'export' | 'photos' | 'projects'>('points');
  const [showInfoBar, setShowInfoBar] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [isMapLocked, setIsMapLocked] = useState(false);
  const [showRdpModal, setShowRdpModal] = useState(false);
  const [rdpSourcePoints, setRdpSourcePoints] = useState<SurveyPoint[]>([]);
  const [activeRouteId, setActiveRouteId] = useState<'main' | string>('main');
  const [currentBounds, setCurrentBounds] = useState<MapBounds | null>(null);

  // Field tools: Stakeout (find stake), Map Ruler, Insert Stake mode, Connect Pipe mode
  const [stakeoutTarget, setStakeoutTarget] = useState<SurveyPoint | null>(null);
  const [rulerActive, setRulerActive] = useState(false);
  const [rulerPoints, setRulerPoints] = useState<{ lat: number; lon: number }[]>([]);
  const [insertModeActive, setInsertModeActive] = useState(false);
  const [insertSelection, setInsertSelection] = useState<{
    routeId: 'main' | string;
    insertIndex: number;
  } | null>(null);
  const [insertLinkId, setInsertLinkId] = useState<string | null>(null);
  const [connectPipeActive, setConnectPipeActive] = useState(false);
  const [connectFromPoint, setConnectFromPoint] = useState<SurveyPoint | null>(null);
  const [connectWaypoints, setConnectWaypoints] = useState<PipeBendVertex[]>([]);
  const [connectRedoWaypoints, setConnectRedoWaypoints] = useState<PipeBendVertex[]>([]);
  const [lastCreatedLinkId, setLastCreatedLinkId] = useState<string | null>(null);
  const [copyPipeStyleActive, setCopyPipeStyleActive] = useState(false);
  const [copiedPipeStyle, setCopiedPipeStyle] = useState<{
    sourceLabel: string;
    sourceLinkId?: string;
    sourceRouteId?: 'main' | string;
    sourceToPointId?: string;
    diameter: PipeDiameter | '';
    material: PipeMaterial | '';
    surface: SurfaceType | '';
    burialDepth?: number;
  } | null>(null);
  const [copyPipeFields, setCopyPipeFields] = useState({
    diameter: true,
    material: true,
    surface: true,
    burialDepth: true,
  });
  const [editingBendsLinkId, setEditingBendsLinkId] = useState<string | null>(null);
  const [selectedBendIndex, setSelectedBendIndex] = useState<number | null>(null);
  useEffect(() => {
    setEditingBendsLinkId(null);
    setSelectedBendIndex(null);
    setSelectedRefPoint(null);
    setShowRefLayersPopover(false);
    setEditingDxfLayersId(null);
  }, [activeProjectId]);
  const [copyPipeAppliedCount, setCopyPipeAppliedCount] = useState(0);
  const [autoConnectOnGps, setAutoConnectOnGps] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('thuylo_auto_connect_gps');
      return saved === null ? true : saved === '1';
    } catch {
      return true;
    }
  });
  const autoConnectOnGpsRef = useRef<boolean>(autoConnectOnGps);
  autoConnectOnGpsRef.current = autoConnectOnGps;
  const lastGpsRecordedPointIdRef = useRef<string | null>(null);
  const stakeoutWatchIdRef = useRef<number | null>(null);

  // Single outer Google Auth & Google Drive Backup state
  const [authReady, setAuthReady] = useState(false);
  const [cloudUser, setCloudUser] = useState<User | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [sessionEntered, setSessionEntered] = useState(false);
  const [driveToken, setDriveToken] = useState<string | null>(() => getDriveAccessToken());
  const [driveAutoUploadPhotos, setDriveAutoUploadPhotos] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('thuylo_drive_auto_photo');
      return saved === null ? true : saved === '1';
    } catch {
      return true;
    }
  });
  const [driveRootLink, setDriveRootLink] = useState<string | null>(null);
  const [driveBackups, setDriveBackups] = useState<DriveBackupSummary[]>([]);
  const [driveBusy, setDriveBusy] = useState(false);
  const [driveProgress, setDriveProgress] = useState<string | null>(null);
  const [driveError, setDriveError] = useState<string | null>(null);
  const [offlineBypassAuth, setOfflineBypassAuth] = useState(false);

  // Short toast notification
  const [toast, setToast] = useState<{ text: string; tone: 'info' | 'warn' | 'error' } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const notify = useCallback((text: string, tone: 'info' | 'warn' | 'error' = 'info') => {
    setToast({ text, tone });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2400);
  }, []);

  const handleToggleMapLock = useCallback(() => {
    setIsMapLocked((prev) => {
      const next = !prev;
      notify(
        next
          ? 'Đã khóa vùng bản đồ — làm việc trên ảnh cắt, không tải thêm nền'
          : 'Đã mở khóa bản đồ — tải lại nền trực tiếp'
      );
      return next;
    });
  }, [notify]);

  // Refs for tracking loops
  const watchIdRef = useRef<number | null>(null);
  const simTimerRef = useRef<number | null>(null);
  const simStepRef = useRef(0);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);
  const activeProjectRef = useRef<SurveyProject | null>(null);
  const photosRef = useRef<GeoPhoto[]>(photos);
  photosRef.current = photos;
  const historyRef = useRef<{
    past: RouteSnapshot[];
    future: RouteSnapshot[];
    projectId: string | null;
  }>({ past: [], future: [], projectId: null });
  const [historyState, setHistoryState] = useState({
    canUndo: false,
    canRedo: false,
  });

  const syncHistoryState = useCallback(() => {
    const h = historyRef.current;
    setHistoryState({
      canUndo: h.past.length > 0,
      canRedo: h.future.length > 0,
    });
  }, []);

  const pushHistorySnapshot = useCallback(
    (proj: SurveyProject, routeId: 'main' | string) => {
      const h = historyRef.current;
      if (h.projectId !== proj.id) {
        h.past = [];
        h.future = [];
        h.projectId = proj.id;
      }
      h.past = [...h.past.slice(-(MAX_HISTORY_STEPS - 1)), cloneRouteSnapshot(proj, routeId)];
      h.future = [];
      syncHistoryState();
    },
    [syncHistoryState]
  );
  const pipeAttrsRef = useRef(pipeAttrs);
  const gpsFilterRef = useRef(gpsFilter);
  const recordingStateRef = useRef(recordingState);

  pipeAttrsRef.current = pipeAttrs;
  gpsFilterRef.current = gpsFilter;
  recordingStateRef.current = recordingState;

  useEffect(() => {
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.has('_r')) {
        url.searchParams.delete('_r');
        window.history.replaceState({}, '', url.toString());
      }
    } catch {
      // ignore
    }
    let mounted = true;
    (async () => {
      try {
        const existing = await loadAllProjects();
        if (!mounted) return;
        if (existing.length === 0) {
          const defaultProvId = initialSettings.provinceId || 'binh-thuan';
          const defaultZone: ProjectionZone = initialSettings.zone || 3;
          const empty = createEmptyProject('Tuyến khảo sát mới', defaultProvId, defaultZone);
          empty.branches = [];
          empty.referenceLayers = [];
          await saveProject(empty).catch(() => {});
          setProjects([empty]);
          setActiveProjectId(empty.id);
          const prov = getProvinceById(defaultProvId);
          setRecenterTrigger({ lat: prov.defaultLat, lon: prov.defaultLon, zoom: 16, seq: Date.now() });
        } else {
          // Silently migrate any legacy projects into unified node-first + pipeLinks graph
          const migratedList: SurveyProject[] = [];
          for (const rawProj of existing) {
            const needsCheck =
              !rawProj.unifiedGraph ||
              (rawProj.branches && rawProj.branches.length > 0) ||
              (rawProj.standalonePoints && rawProj.standalonePoints.length > 0);
            if (needsCheck) {
              try {
                const [projPhotos, projMedia] = await Promise.all([
                  loadPhotosByProject(rawProj.id),
                  loadPipeMediaByProject(rawProj.id),
                ]);
                const res = migrateProjectToUnifiedGraph(rawProj, projMedia, projPhotos);
                if (res.migrated) {
                  await saveProject(res.project).catch(() => {});
                  await Promise.all(res.remappedPhotos.map((ph) => savePhoto(ph).catch(() => {})));
                  await Promise.all(res.remappedMedia.map((m) => savePipeMedia(m).catch(() => {})));
                }
                migratedList.push(res.project);
              } catch {
                migratedList.push(rawProj);
              }
            } else {
              migratedList.push(rawProj);
            }
          }
          if (!mounted) return;
          setProjects(migratedList);
          const chosen =
            migratedList.find((p) => p.id === initialSettings.activeProjectId) || migratedList[0];
          setActiveProjectId(chosen.id);
          if (
            chosen.points.length > 0 ||
            (chosen.branches || []).some((b) => b.points.length > 0) ||
            (chosen.standalonePoints || []).length > 0
          ) {
            setFitTrigger((c) => c + 1);
          } else {
            const prov = getProvinceById(chosen.provinceId);
            setRecenterTrigger({ lat: prov.defaultLat, lon: prov.defaultLon, zoom: 16, seq: Date.now() });
          }
        }
      } catch {
        if (!mounted) return;
        const defaultProvId = initialSettings.provinceId || 'binh-thuan';
        const defaultZone: ProjectionZone = initialSettings.zone || 3;
        const empty = createEmptyProject('Tuyến khảo sát mới', defaultProvId, defaultZone);
        empty.branches = [];
        empty.referenceLayers = [];
        setProjects([empty]);
        setActiveProjectId(empty.id);
      } finally {
        if (mounted) setHydrated(true);
      }
    })();
    return () => {
      mounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const activeProject = useMemo(() => {
    return projects.find((p) => p.id === activeProjectId) || projects[0] || null;
  }, [projects, activeProjectId]);

  activeProjectRef.current = activeProject;

  useEffect(() => {
    setActiveRouteId('main');
    historyRef.current = {
      past: [],
      future: [],
      projectId: activeProject?.id ?? null,
    };
    syncHistoryState();
    if (!activeProject) {
      setPhotos([]);
      setPipeMedia([]);
      return;
    }
    loadPhotosByProject(activeProject.id).then(setPhotos);
    loadPipeMediaByProject(activeProject.id).then(setPipeMedia);
  }, [activeProject?.id, syncHistoryState]);

  useEffect(() => {
    if (!activeProject) return;
    saveSettings({
      provinceId: activeProject.provinceId,
      zone: activeProject.zone,
      activeProjectId: activeProject.id,
      defaultBasemap: basemap,
      waybackReleaseId,
      showWaybackLabels,
      coordDisplay,
      showPointLabels,
      pointPrefix,
      routeColor,
      autoFetchDem,
      gpsFilter,
    });
  }, [
    activeProject?.provinceId,
    activeProject?.zone,
    activeProject?.id,
    basemap,
    waybackReleaseId,
    showWaybackLabels,
    coordDisplay,
    showPointLabels,
    pointPrefix,
    routeColor,
    autoFetchDem,
    gpsFilter,
  ]);

  // Count initial free-layer open once per session load (Mapbox GL JS counts itself on instance init)
  useEffect(() => {
    if (!hydrated || hasCountedInitialLoadRef.current) return;
    hasCountedInitialLoadRef.current = true;
    const isRealMapbox = isMapboxBasemap(basemap) && isMapboxConfigured();
    if (isRealMapbox) {
      const currentStatus = getQuotaStatus(quotaUsage, quotaConfig);
      if (currentStatus.level === 'limit' && quotaConfig.autoFallbackOnLimit) {
        setBasemap('hybrid_carto');
        setDismissedQuotaBanner(false);
        notify('Mapbox đạt 100% giới hạn tháng — tự chuyển về Esri + Carto.', 'warn');
      }
      return;
    }
    const res = recordMapOpen(basemap, false, quotaConfig);
    setQuotaUsage(res.usage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated]);

  const handleMapboxSessionStarted = useCallback(() => {
    const res = recordMapOpen(basemap, true, quotaConfig);
    setQuotaUsage(res.usage);
    setDismissedQuotaBanner(false);
    if (res.level === 'limit' && quotaConfig.autoFallbackOnLimit) {
      setBasemap('hybrid_carto');
      notify('Mapbox đã chạm 100% giới hạn tháng — tự chuyển về Esri + Carto.', 'warn');
    } else if (res.level === 'limit') {
      notify('Mapbox đã chạm 100% giới hạn cảnh báo tháng!', 'error');
    } else if (res.level === 'critical') {
      notify(`Cảnh báo cao: Mapbox đạt ${res.percent.toFixed(0)}% hạn mức tháng.`, 'error');
    } else if (res.level === 'warn') {
      notify(`Lưu ý: Mapbox đạt ${res.percent.toFixed(0)}% hạn mức tháng.`, 'warn');
    }
  }, [basemap, notify, quotaConfig]);

  const handleMapboxFallback = useCallback(
    (reason: string, isAuthError = false) => {
      setMapboxForceDisabled(true);
      if (!isAuthError && isMapboxBasemap(basemap) && isMapboxConfigured()) {
        notify('Đang hiển thị Mapbox ở chế độ ảnh vệ tinh 2D tương thích.');
        return;
      }
      setBasemap('hybrid_carto');
      notify(`${reason} Đang dùng nền Esri miễn phí.`, 'warn');
    },
    [basemap, notify]
  );

  const handleMapboxStaticFallback = useCallback(
    (reason: string) => {
      setMapboxForceDisabled(true);
      setBasemap('hybrid_carto');
      notify(`${reason} Đang dùng nền Esri miễn phí.`, 'warn');
    },
    [notify]
  );

  const handleChangeBasemap = useCallback(
    (next: BasemapType) => {
      setIsMapLocked(false);
      const mapboxTarget = isMapboxBasemap(next);
      const mapboxReady = isMapboxConfigured();

      if (mapboxTarget && mapboxReady) {
        const currentStatus = getQuotaStatus(quotaUsage, quotaConfig);
        if (currentStatus.level === 'limit' && quotaConfig.autoFallbackOnLimit) {
          setBasemap('hybrid_carto');
          setDismissedQuotaBanner(false);
          notify('Mapbox đã đạt 100% hạn mức tháng. Đã giữ nền Esri miễn phí.', 'warn');
          return;
        }
        setMapboxForceDisabled(false);
        setBasemap(next);
        setDismissedQuotaBanner(false);
        return;
      }

      setBasemap(next);
      if (mapboxTarget && !mapboxReady) {
        notify('Chưa nhập khóa Mapbox — vào Cài đặt → Bản đồ để nhập khóa (pk.) của bạn.', 'warn');
        return;
      }
      if (next !== basemap) {
        const res = recordMapOpen(next, false, quotaConfig);
        setQuotaUsage(res.usage);
      }
    },
    [basemap, notify, quotaConfig, quotaUsage]
  );

  const mapboxReadyNow = Boolean(userMapboxToken) || isMapboxConfigured();
  const useStandaloneMapbox =
    isMapboxBasemap(basemap) && mapboxReadyNow && !mapboxForceDisabled;

  const handleChangeMapboxToken = useCallback(
    (nextToken: string) => {
      const clean = nextToken.trim();
      saveUserMapboxToken(clean);
      setUserMapboxToken(clean);
      setMapboxForceDisabled(false);
      setDismissedQuotaBanner(false);
      if (clean) {
        if (!isMapboxBasemap(basemap)) {
          setBasemap('mapbox_hybrid');
        }
        notify('Đã lưu khóa Mapbox — đang tải nền Mapbox Hỗn hợp');
      } else {
        if (isMapboxBasemap(basemap) && !isMapboxConfigured()) {
          setBasemap('hybrid_carto');
        }
        notify('Đã xóa khóa Mapbox trên thiết bị');
      }
    },
    [basemap, notify]
  );

  const handleChangeQuotaConfig = useCallback((next: MapQuotaConfig) => {
    setQuotaConfig(next);
    saveMapQuotaConfig(next);
    setDismissedQuotaBanner(false);
  }, []);

  const handleResetQuotaUsage = useCallback(() => {
    const fresh = resetMapQuotaUsage();
    setQuotaUsage(fresh);
    setDismissedQuotaBanner(false);
    notify('Đã đặt lại bộ đếm lượt mở API tháng này');
  }, [notify]);

  const quotaStatus = useMemo(
    () => getQuotaStatus(quotaUsage, quotaConfig),
    [quotaUsage, quotaConfig]
  );

  const activeProvince = getProvinceById(activeProject?.provinceId || 'binh-thuan');
  const activeZone: ProjectionZone = activeProject?.zone || 3;
  const effMeridian = getEffectiveCentralMeridian(activeProvince.centralMeridian, activeZone);

  const crosshairVN = useMemo(() => {
    return wgs84ToVN2000(centerCoord.lat, centerCoord.lon, activeProvince.centralMeridian, activeZone);
  }, [centerCoord.lat, centerCoord.lon, activeProvince.centralMeridian, activeZone]);

  const isUnified = Boolean(activeProject?.unifiedGraph);
  const activeBranches = activeProject?.branches || [];
  const activeStandalonePoints = activeProject?.standalonePoints || [];
  const activeReferenceLayers = activeProject?.referenceLayers || [];
  const isStandaloneActive = !isUnified && activeRouteId === STANDALONE_ROUTE_ID;
  const activeBranch = useMemo(
    () =>
      isUnified || activeRouteId === 'main' || activeRouteId === STANDALONE_ROUTE_ID
        ? null
        : activeBranches.find((b) => b.id === activeRouteId) || null,
    [activeBranches, activeRouteId, isUnified]
  );
  const effectiveRouteId: 'main' | string = isUnified
    ? 'main'
    : isStandaloneActive
      ? STANDALONE_ROUTE_ID
      : activeBranch
        ? activeBranch.id
        : 'main';
  const activePoints = useMemo(
    () =>
      isUnified
        ? activeProject?.points || []
        : isStandaloneActive
          ? activeStandalonePoints
          : activeBranch
            ? activeBranch.points
            : activeProject?.points || [],
    [activeBranch, activeProject?.points, activeStandalonePoints, isStandaloneActive, isUnified]
  );

  const routeStats = useMemo(
    () => computeRouteStats(activePoints),
    [activePoints]
  );

  const networkQty = useMemo(
    () =>
      activeProject
        ? computeNetworkQuantitySummary(
            activeProject.points,
            activeProject.branches || [],
            activeProject.pipeLinks || [],
            activeProject.standalonePoints || [],
            isUnified
          )
        : null,
    [activeProject, isUnified]
  );

  const connectLiveLengthMeters = useMemo(() => {
    if (!connectPipeActive || !connectFromPoint) return 0;
    const endPt: SurveyPoint = {
      ...connectFromPoint,
      lat: centerCoord.lat,
      lon: centerCoord.lon,
      northing: crosshairVN.northing,
      easting: crosshairVN.easting,
    };
    return computePipeLinkLength(connectFromPoint, endPt, connectWaypoints);
  }, [
    centerCoord.lat,
    centerCoord.lon,
    connectFromPoint,
    connectPipeActive,
    connectWaypoints,
    crosshairVN.easting,
    crosshairVN.northing,
  ]);

  const photoPointIds = useMemo(
    () => new Set(photos.map((ph) => ph.pointId)),
    [photos]
  );

  const pipeMediaCountByKey = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const item of pipeMedia) {
      counts[item.pipeKey] = (counts[item.pipeKey] || 0) + 1;
    }
    return counts;
  }, [pipeMedia]);

  const outOfSyncPhotoCount = useMemo(() => {
    if (!activeProject || photos.length === 0) return 0;
    const byId = new Map<string, SurveyPoint>();
    for (const pt of activeProject.points) byId.set(pt.id, pt);
    for (const br of activeProject.branches || []) {
      for (const pt of br.points) byId.set(pt.id, pt);
    }
    for (const pt of activeProject.standalonePoints || []) byId.set(pt.id, pt);

    let count = 0;
    for (const ph of photos) {
      const pt = byId.get(ph.pointId);
      if (!pt) continue;
      const expectedNodeLabel = getNodeMeta(pt.nodeType, nodeTypes).label;
      if (
        ph.pointName !== pt.name ||
        ph.nodeLabel !== expectedNodeLabel ||
        Math.abs(ph.lat - pt.lat) > 1e-6 ||
        Math.abs(ph.lon - pt.lon) > 1e-6
      ) {
        count++;
      }
    }
    return count;
  }, [activeProject, nodeTypes, photos]);

  const viewingPointResolved = useMemo(() => {
    if (!viewingPoint || !activeProject) return null;
    const { routeId } = viewingPoint;
    const targetId = viewingPoint.point.id;
    let livePoint: SurveyPoint | undefined;
    let routeLabel = 'Tuyến chính';
    let isStandalone = false;

    if (routeId === STANDALONE_ROUTE_ID) {
      livePoint = (activeProject.standalonePoints || []).find((p) => p.id === targetId);
      routeLabel = 'Điểm rời';
      isStandalone = true;
    } else if (routeId === 'main') {
      livePoint = activeProject.points.find((p) => p.id === targetId);
      routeLabel = activeProject.unifiedGraph ? 'Nút khảo sát' : 'Tuyến chính';
    } else {
      const br = (activeProject.branches || []).find((b) => b.id === routeId);
      livePoint = br?.points.find((p) => p.id === targetId);
      routeLabel = br?.name || 'Nhánh';
    }

    const pt = livePoint || viewingPoint.point;
    const pointPhotos = photos.filter((ph) => ph.pointId === pt.id);
    return {
      point: pt,
      routeId,
      routeLabel,
      isStandalone,
      photos: pointPhotos,
    };
  }, [activeProject, photos, viewingPoint]);

  useEffect(() => {
    setViewingPoint(null);
    setShowSearchPanel(false);
    setHighlightedPointId(null);
    setStakeoutTarget(null);
    setRulerActive(false);
    setRulerPoints([]);
    setInsertModeActive(false);
    setInsertSelection(null);
    setInsertLinkId(null);
    setConnectPipeActive(false);
    setConnectFromPoint(null);
    setConnectWaypoints([]);
    setLastCreatedLinkId(null);
    lastGpsRecordedPointIdRef.current = null;
  }, [activeProjectId]);

  // Continuous live GPS watch while Stakeout navigation overlay is active
  useEffect(() => {
    if (!stakeoutTarget || !navigator.geolocation) {
      if (stakeoutWatchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(stakeoutWatchIdRef.current);
        stakeoutWatchIdRef.current = null;
      }
      return;
    }

    const id = navigator.geolocation.watchPosition(
      (pos) => {
        setUserLocation({
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
          speed: pos.coords.speed,
        });
      },
      () => {
        // Keep last known fix silently
      },
      { enableHighAccuracy: true, maximumAge: 1000, timeout: 15000 }
    );
    stakeoutWatchIdRef.current = id;

    return () => {
      if (stakeoutWatchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(stakeoutWatchIdRef.current);
        stakeoutWatchIdRef.current = null;
      }
    };
  }, [stakeoutTarget]);

  const applyEmbeddedNodeTypes = useCallback((incoming?: NodeMeta[]) => {
    if (!incoming || incoming.length === 0) return;
    setNodeTypes((prev) => {
      const merged = mergeImportedNodeTypes(prev, incoming, 'merge');
      saveNodeTypes(merged);
      return merged;
    });
  }, []);

  const resolvedInsertTarget = useMemo<{
    linkId?: string;
    splitWaypointIndex?: number;
    waypoints?: PipeBendVertex[];
    routeId: 'main' | string;
    routeLabel: string;
    insertIndex: number;
    from: SurveyPoint;
    to: SurveyPoint;
    totalSegments: number;
  } | null>(() => {
    if (!insertModeActive || !activeProject) return null;

    if (activeProject.unifiedGraph) {
      const ptMap = buildAllPointsMap(activeProject);
      const validLinks = (activeProject.pipeLinks || [])
        .map((link) => {
          const from = ptMap.get(link.fromPointId);
          const to = ptMap.get(link.toPointId);
          return from && to ? { link, from, to } : null;
        })
        .filter((x): x is { link: SurveyPipeLink; from: SurveyPoint; to: SurveyPoint } => x !== null);
      if (validLinks.length === 0) return null;

      if (insertLinkId) {
        const chosenIdx = validLinks.findIndex((item) => item.link.id === insertLinkId);
        if (chosenIdx >= 0) {
          const item = validLinks[chosenIdx];
          const { splitWaypointIndex } = findClosestSubSegmentOnLink(
            item.from,
            item.to,
            item.link.waypoints,
            centerCoord.lat,
            centerCoord.lon
          );
          return {
            linkId: item.link.id,
            splitWaypointIndex,
            waypoints: item.link.waypoints,
            routeId: 'main',
            routeLabel: 'Ống nối',
            insertIndex: chosenIdx + 1,
            from: item.from,
            to: item.to,
            totalSegments: validLinks.length,
          };
        }
      }

      const closest = findClosestPipeLinkSplit(
        activeProject.pipeLinks || [],
        ptMap,
        centerCoord.lat,
        centerCoord.lon
      );
      if (!closest) return null;
      const idx = validLinks.findIndex((item) => item.link.id === closest.link.id);
      return {
        linkId: closest.link.id,
        splitWaypointIndex: closest.splitWaypointIndex,
        waypoints: closest.link.waypoints,
        routeId: 'main',
        routeLabel: 'Ống nối',
        insertIndex: idx >= 0 ? idx + 1 : 1,
        from: closest.from,
        to: closest.to,
        totalSegments: validLinks.length,
      };
    }

    const getRouteData = (rid: 'main' | string) => {
      if (rid === 'main') {
        return { routeId: 'main' as const, routeLabel: 'Tuyến chính', pts: activeProject.points };
      }
      const br = (activeProject.branches || []).find((b) => b.id === rid);
      return br ? { routeId: br.id, routeLabel: br.name, pts: br.points } : null;
    };

    if (insertSelection) {
      const data = getRouteData(insertSelection.routeId);
      if (
        data &&
        data.pts.length >= 2 &&
        insertSelection.insertIndex >= 1 &&
        insertSelection.insertIndex < data.pts.length
      ) {
        return {
          routeId: data.routeId,
          routeLabel: data.routeLabel,
          insertIndex: insertSelection.insertIndex,
          from: data.pts[insertSelection.insertIndex - 1],
          to: data.pts[insertSelection.insertIndex],
          totalSegments: data.pts.length - 1,
        };
      }
    }

    // Fallback: active connected route (if >=2 pts), else main, else first branch with >=2 pts
    let candidate =
      effectiveRouteId !== STANDALONE_ROUTE_ID ? getRouteData(effectiveRouteId) : null;
    if (!candidate || candidate.pts.length < 2) {
      candidate = getRouteData('main');
    }
    if (!candidate || candidate.pts.length < 2) {
      const firstBr = (activeProject.branches || []).find((b) => b.points.length >= 2);
      candidate = firstBr
        ? { routeId: firstBr.id, routeLabel: firstBr.name, pts: firstBr.points }
        : null;
    }
    if (!candidate || candidate.pts.length < 2) return null;

    const closestIdx = findClosestSegmentIndex(candidate.pts, centerCoord.lat, centerCoord.lon);
    const idx = closestIdx >= 1 ? closestIdx : candidate.pts.length - 1;
    return {
      routeId: candidate.routeId,
      routeLabel: candidate.routeLabel,
      insertIndex: idx,
      from: candidate.pts[idx - 1],
      to: candidate.pts[idx],
      totalSegments: candidate.pts.length - 1,
    };
  }, [
    activeProject,
    centerCoord.lat,
    centerCoord.lon,
    effectiveRouteId,
    insertLinkId,
    insertModeActive,
    insertSelection,
  ]);

  const rulerStats = useMemo(() => {
    let savedLength = 0;
    for (let i = 1; i < rulerPoints.length; i++) {
      savedLength += haversineDistance(
        rulerPoints[i - 1].lat,
        rulerPoints[i - 1].lon,
        rulerPoints[i].lat,
        rulerPoints[i].lon
      );
    }
    const lastPt = rulerPoints.length > 0 ? rulerPoints[rulerPoints.length - 1] : null;
    const liveSegment = lastPt
      ? haversineDistance(lastPt.lat, lastPt.lon, centerCoord.lat, centerCoord.lon)
      : 0;
    const areaM2 = rulerPoints.length >= 3 ? computePolygonAreaMeters2(rulerPoints) : 0;
    return {
      savedLength,
      liveSegment,
      liveTotalLength: savedLength + liveSegment,
      areaM2,
    };
  }, [centerCoord.lat, centerCoord.lon, rulerPoints]);

  const activeRouteIdRef = useRef<'main' | string>(effectiveRouteId);
  activeRouteIdRef.current = effectiveRouteId;
  const lastConnectedRouteIdRef = useRef<'main' | string>('main');
  useEffect(() => {
    if (effectiveRouteId !== STANDALONE_ROUTE_ID) {
      lastConnectedRouteIdRef.current = effectiveRouteId;
    }
  }, [effectiveRouteId]);

  const handleToggleStandaloneMode = useCallback(
    (toStandalone: boolean) => {
      if (recordingState !== 'idle') {
        notify('Kết thúc ghi GPS trước khi đổi chế độ điểm rời.', 'warn');
        return;
      }
      if (toStandalone) {
        if (effectiveRouteId !== STANDALONE_ROUTE_ID) {
          lastConnectedRouteIdRef.current = effectiveRouteId;
        }
        setActiveRouteId(STANDALONE_ROUTE_ID);
        notify('Chế độ điểm rời — chấm nút không nối dây');
      } else {
        const prev = lastConnectedRouteIdRef.current;
        const stillExists =
          prev === 'main' || (activeProjectRef.current?.branches || []).some((b) => b.id === prev);
        const target = stillExists ? prev : 'main';
        setActiveRouteId(target);
        const brName =
          target === 'main'
            ? 'Tuyến chính'
            : activeProjectRef.current?.branches?.find((b) => b.id === target)?.name || 'Tuyến chính';
        notify(`Quay lại nối tuyến (${brName})`);
      }
    },
    [effectiveRouteId, notify, recordingState]
  );

  const nextPointName = useCallback(
    (project: SurveyProject | null, nodeType: NodeType, _routeId: 'main' | string = activeRouteIdRef.current) => {
      return computeSuggestedPointName(project, nodeType, nodeTypes, pointPrefix);
    },
    [nodeTypes, pointPrefix]
  );

  const persistProjectUpdate = useCallback((updater: (proj: SurveyProject) => SurveyProject) => {
    setProjects((prev) => {
      const targetId = activeProjectRef.current?.id;
      if (!targetId) return prev;
      return prev.map((p) => {
        if (p.id !== targetId) return p;
        const updated = updater(p);
        saveProject(updated).catch(() => {});
        return updated;
      });
    });
  }, []);

  const updateActivePoints = useCallback(
    (updater: (pts: SurveyPoint[], proj: SurveyProject) => SurveyPoint[]) => {
      const routeId = activeRouteIdRef.current;
      const currentProj = activeProjectRef.current;
      if (currentProj) {
        pushHistorySnapshot(currentProj, routeId);
      }
      persistProjectUpdate((p) => {
        if (routeId === 'main') {
          return { ...p, points: updater(p.points, p), updatedAt: Date.now() };
        }
        if (routeId === STANDALONE_ROUTE_ID) {
          return {
            ...p,
            standalonePoints: updater(p.standalonePoints || [], p),
            updatedAt: Date.now(),
          };
        }
        return {
          ...p,
          branches: (p.branches || []).map((br) =>
            br.id === routeId
              ? { ...br, points: updater(br.points, p), updatedAt: Date.now() }
              : br
          ),
          updatedAt: Date.now(),
        };
      });
    },
    [persistProjectUpdate, pushHistorySnapshot]
  );

  const addPoint = useCallback(
    (
      lat: number,
      lon: number,
      opts: {
        nodeType?: NodeType;
        name?: string;
        note?: string;
        burialDepth?: number;
        offsetRef?: string;
        accuracy?: number;
        elevation?: number;
        source: SurveyPoint['source'];
        autoLinkFromPointId?: string | null;
      }
    ) => {
      const proj = activeProjectRef.current;
      if (!proj) return null;
      const unified = Boolean(proj.unifiedGraph);
      const routeId = unified ? 'main' : activeRouteIdRef.current;
      const currentPts =
        routeId === 'main'
          ? proj.points
          : routeId === STANDALONE_ROUTE_ID
            ? proj.standalonePoints || []
            : proj.branches?.find((b) => b.id === routeId)?.points || [];
      const prov = getProvinceById(proj.provinceId);
      const vn = wgs84ToVN2000(lat, lon, prov.centralMeridian, proj.zone);
      const nodeType = opts.nodeType ?? 'normal';
      const attrs = pipeAttrsRef.current;
      const isNodeOnly = unified || routeId === STANDALONE_ROUTE_ID || currentPts.length === 0;
      const now = Date.now();

      const newPt: SurveyPoint = {
        id: `pt_${now}_${Math.random().toString(36).slice(2, 6)}`,
        order: currentPts.length + 1,
        name: opts.name?.trim() || nextPointName(proj, nodeType, routeId),
        nodeType,
        lat,
        lon,
        northing: vn.northing,
        easting: vn.easting,
        elevation:
          typeof opts.elevation === 'number' && Number.isFinite(opts.elevation)
            ? Number(opts.elevation.toFixed(1))
            : undefined,
        accuracy: opts.accuracy,
        diameter: isNodeOnly ? '' : attrs.diameter,
        material: isNodeOnly ? '' : attrs.material,
        surface: isNodeOnly ? '' : attrs.surface,
        burialDepth: isNodeOnly
          ? opts.burialDepth
          : opts.burialDepth ?? attrs.burialDepth,
        offsetRef: opts.offsetRef?.trim() || undefined,
        note: opts.note || '',
        timestamp: now,
        source: opts.source,
      };

      if (unified && opts.autoLinkFromPointId) {
        const fromId = opts.autoLinkFromPointId;
        const autoLink: SurveyPipeLink = {
          id: `plink_${now}_${Math.random().toString(36).slice(2, 6)}`,
          fromPointId: fromId,
          toPointId: newPt.id,
          diameter: attrs.diameter,
          material: attrs.material,
          surface: attrs.surface,
          burialDepth: attrs.burialDepth,
          createdAt: now,
          updatedAt: now,
        };
        pushHistorySnapshot(proj, 'main');
        persistProjectUpdate((p) => {
          const hasFrom = p.points.some((pt) => pt.id === fromId);
          return {
            ...p,
            points: [...p.points, newPt],
            pipeLinks: hasFrom ? [...(p.pipeLinks || []), autoLink] : p.pipeLinks || [],
            updatedAt: now,
          };
        });
      } else {
        updateActivePoints((pts) => [...pts, newPt]);
      }

      if (autoFetchDemRef.current && newPt.elevation === undefined) {
        const targetProjectId = proj.id;
        const targetRouteId = routeId;
        const targetPointId = newPt.id;
        void fetchElevations([{ lat, lon }])
          .then((vals) => {
            const z = vals[0];
            if (typeof z !== 'number' || !Number.isFinite(z)) return;
            persistProjectUpdate((p) => {
              if (p.id !== targetProjectId) return p;
              if (targetRouteId === 'main') {
                return {
                  ...p,
                  points: p.points.map((pt) =>
                    pt.id === targetPointId && pt.elevation === undefined
                      ? { ...pt, elevation: z }
                      : pt
                  ),
                };
              }
              if (targetRouteId === STANDALONE_ROUTE_ID) {
                return {
                  ...p,
                  standalonePoints: (p.standalonePoints || []).map((pt) =>
                    pt.id === targetPointId && pt.elevation === undefined
                      ? { ...pt, elevation: z }
                      : pt
                  ),
                };
              }
              return {
                ...p,
                branches: (p.branches || []).map((br) =>
                  br.id === targetRouteId
                    ? {
                        ...br,
                        points: br.points.map((pt) =>
                          pt.id === targetPointId && pt.elevation === undefined
                            ? { ...pt, elevation: z }
                            : pt
                        ),
                      }
                    : br
                ),
              };
            });
          })
          .catch(() => {
            // Silent when offline or API unavailable
          });
      }

      return newPt;
    },
    [nextPointName, persistProjectUpdate, pushHistorySnapshot, updateActivePoints]
  );

  const requestWakeLock = async () => {
    try {
      const nav = navigator as unknown as {
        wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
      };
      if (nav.wakeLock) {
        wakeLockRef.current = await nav.wakeLock.request('screen');
        setWakeLockActive(true);
      }
    } catch {
      setWakeLockActive(false);
    }
  };

  const releaseWakeLock = async () => {
    try {
      await wakeLockRef.current?.release();
    } catch {
      // ignore
    }
    wakeLockRef.current = null;
    setWakeLockActive(false);
  };

  const stopTrackingLoops = useCallback(() => {
    if (watchIdRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    if (simTimerRef.current !== null) {
      window.clearInterval(simTimerRef.current);
      simTimerRef.current = null;
    }
    setIsSimulating(false);
    releaseWakeLock();
  }, []);

  useEffect(() => () => stopTrackingLoops(), [stopTrackingLoops]);

  const handleIncomingGPSFix = useCallback(
    (
      lat: number,
      lon: number,
      accuracy: number,
      speed: number | null,
      source: 'auto_gps' | 'sim_gps',
      altitude?: number | null
    ) => {
      setUserLocation({ lat, lon, accuracy, speed });
      if (recordingStateRef.current !== 'recording') return;

      const filter = gpsFilterRef.current;
      if (accuracy > filter.maxAccuracyMeters) {
        notify(`Bỏ qua nhiễu ±${accuracy.toFixed(1)}m`, 'warn');
        return;
      }

      const proj = activeProjectRef.current;
      const unified = Boolean(proj?.unifiedGraph);
      const routeId = unified ? 'main' : activeRouteIdRef.current;
      const pts =
        routeId === 'main'
          ? proj?.points || []
          : routeId === STANDALONE_ROUTE_ID
            ? proj?.standalonePoints || []
            : proj?.branches?.find((b) => b.id === routeId)?.points || [];
      const prevRecorded =
        unified && lastGpsRecordedPointIdRef.current
          ? pts.find((p) => p.id === lastGpsRecordedPointIdRef.current) || null
          : null;
      const last = prevRecorded || (pts.length > 0 ? pts[pts.length - 1] : null);
      const elev = typeof altitude === 'number' && Number.isFinite(altitude) ? altitude : undefined;
      const linkFromId =
        unified && autoConnectOnGpsRef.current ? lastGpsRecordedPointIdRef.current : null;

      if (!last) {
        const created = addPoint(lat, lon, {
          accuracy,
          elevation: elev,
          source,
          autoLinkFromPointId: linkFromId,
        });
        if (created) lastGpsRecordedPointIdRef.current = created.id;
        setRecenterTrigger({ lat, lon, seq: Date.now() });
        return;
      }

      const dist = haversineDistance(last.lat, last.lon, lat, lon);
      if (speed !== null && speed < filter.minSpeedMps && dist < filter.minDistanceMeters * 1.6) {
        return;
      }
      if (dist >= filter.minDistanceMeters) {
        const created = addPoint(lat, lon, {
          accuracy,
          elevation: elev,
          source,
          autoLinkFromPointId: linkFromId,
        });
        if (created) lastGpsRecordedPointIdRef.current = created.id;
        setRecenterTrigger({ lat, lon, seq: Date.now() });
      }
    },
    [addPoint, notify]
  );

  const startAutoRecording = (simulate = false) => {
    if (!activeProject) return;
    stopTrackingLoops();
    lastGpsRecordedPointIdRef.current = null;
    setRecordingState('recording');
    requestWakeLock();

    if (simulate) {
      setIsSimulating(true);
      simStepRef.current = 0;
      const basePt =
        activePoints.length > 0
          ? {
              lat: activePoints[activePoints.length - 1].lat,
              lon: activePoints[activePoints.length - 1].lon,
            }
          : { lat: centerCoord.lat, lon: centerCoord.lon };

      notify('Đang mô phỏng ghi tuyến GPS...');

      simTimerRef.current = window.setInterval(() => {
        if (recordingStateRef.current !== 'recording') return;
        const step = simStepRef.current++;
        const jitterLat = Math.sin(step * 2.1) * 0.000018;
        const jitterLon = Math.cos(step * 1.7) * 0.000018;
        let lat = basePt.lat;
        let lon = basePt.lon;
        if (step <= 8) {
          lat += step * 0.000068 + jitterLat;
          lon += step * 0.000014 + jitterLon;
        } else {
          lat += 8 * 0.000068 + (step - 8) * 0.00001 + jitterLat;
          lon += 8 * 0.000014 + (step - 8) * 0.000072 + jitterLon;
        }
        const accuracy = step === 5 ? 21.4 : 3.2 + (step % 3) * 0.8;
        const simAlt = 5.0 + Math.sin(step * 0.65) * 1.6;
        handleIncomingGPSFix(lat, lon, accuracy, 1.35, 'sim_gps', simAlt);
      }, 1300);
      return;
    }

    if (!navigator.geolocation) {
      notify('Thiết bị không hỗ trợ GPS.', 'error');
      setRecordingState('idle');
      releaseWakeLock();
      return;
    }

    notify('Đang ghi tuyến GPS tự động.');
    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        handleIncomingGPSFix(
          pos.coords.latitude,
          pos.coords.longitude,
          pos.coords.accuracy,
          pos.coords.speed,
          'auto_gps',
          pos.coords.altitude
        );
      },
      (err) => {
        notify(`Lỗi GPS: ${err.message}`, 'error');
      },
      { enableHighAccuracy: true, maximumAge: 1000, timeout: 15000 }
    );
  };

  const togglePauseRecording = () => {
    setRecordingState((prev) => {
      const next = prev === 'recording' ? 'paused' : 'recording';
      notify(next === 'paused' ? 'Đã tạm dừng.' : 'Tiếp tục ghi.');
      return next;
    });
  };

  const finishAutoRecording = () => {
    stopTrackingLoops();
    setRecordingState('idle');
    lastGpsRecordedPointIdRef.current = null;
    const pts = activePoints;
    if (!isUnified && pts.length >= 4) {
      setRdpSourcePoints(pts);
      setShowRdpModal(true);
    } else {
      notify(
        isUnified
          ? `Đã kết thúc ghi GPS (${pts.length} nút, ${(activeProject?.pipeLinks || []).length} ống).`
          : `Đã lưu ${pts.length} điểm.`
      );
    }
  };

  const handleLocateMe = () => {
    if (!navigator.geolocation) {
      notify('Không hỗ trợ GPS.', 'warn');
      return;
    }
    notify('Đang định vị...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude, accuracy, speed } = pos.coords;
        setUserLocation({ lat: latitude, lon: longitude, accuracy, speed });
        setRecenterTrigger({ lat: latitude, lon: longitude, zoom: 18, seq: Date.now() });
        notify(`GPS ±${accuracy.toFixed(1)}m`);
      },
      (err) => notify(`Lỗi: ${err.message}`, 'warn'),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const applyHistorySnapshot = useCallback(
    (snapshot: RouteSnapshot, label: string) => {
      const proj = activeProjectRef.current;
      if (!proj) return;
      const nextRouteId =
        snapshot.activeRouteId === 'main' ||
        snapshot.activeRouteId === STANDALONE_ROUTE_ID ||
        snapshot.branches.some((b) => b.id === snapshot.activeRouteId)
          ? snapshot.activeRouteId
          : 'main';
      persistProjectUpdate((p) => ({
        ...p,
        points: snapshot.points.map((pt) => ({ ...pt })),
        branches: snapshot.branches.map((br) => ({
          ...br,
          points: br.points.map((pt) => ({ ...pt })),
        })),
        standalonePoints: (snapshot.standalonePoints || []).map((pt) => ({ ...pt })),
        pipeLinks: (snapshot.pipeLinks || []).map((lk) => ({
          ...lk,
          waypoints: lk.waypoints ? lk.waypoints.map((wp) => ({ ...wp })) : undefined,
        })),
        updatedAt: Date.now(),
      }));
      setActiveRouteId(nextRouteId);
      setEditingPoint(null);
      setViewingPoint(null);
      setEditingSegment(null);
      setRepositioningPoint(null);
      notify(label);
    },
    [notify, persistProjectUpdate]
  );

  const handleUndo = useCallback(() => {
    const proj = activeProjectRef.current;
    const h = historyRef.current;
    if (!proj || h.projectId !== proj.id || h.past.length === 0) return;
    const prev = h.past[h.past.length - 1];
    h.past = h.past.slice(0, -1);
    h.future = [
      ...h.future.slice(-(MAX_HISTORY_STEPS - 1)),
      cloneRouteSnapshot(proj, activeRouteIdRef.current),
    ];
    syncHistoryState();
    applyHistorySnapshot(prev, 'Đã hoàn tác');
  }, [applyHistorySnapshot, syncHistoryState]);

  const handleRedo = useCallback(() => {
    const proj = activeProjectRef.current;
    const h = historyRef.current;
    if (!proj || h.projectId !== proj.id || h.future.length === 0) return;
    const next = h.future[h.future.length - 1];
    h.future = h.future.slice(0, -1);
    h.past = [
      ...h.past.slice(-(MAX_HISTORY_STEPS - 1)),
      cloneRouteSnapshot(proj, activeRouteIdRef.current),
    ];
    syncHistoryState();
    applyHistorySnapshot(next, 'Đã làm lại');
  }, [applyHistorySnapshot, syncHistoryState]);

  const handleChangeProvince = (provinceId: string, jumpTo: boolean) => {
    const prov = getProvinceById(provinceId);
    persistProjectUpdate((p) => {
      const reproject = (pt: SurveyPoint): SurveyPoint => {
        const vn = wgs84ToVN2000(pt.lat, pt.lon, prov.centralMeridian, p.zone);
        return { ...pt, northing: vn.northing, easting: vn.easting };
      };
      const reprojectBend = (wp: PipeBendVertex): PipeBendVertex => {
        const vn = wgs84ToVN2000(wp.lat, wp.lon, prov.centralMeridian, p.zone);
        return { ...wp, northing: vn.northing, easting: vn.easting };
      };
      return {
        ...p,
        provinceId,
        points: p.points.map(reproject),
        branches: (p.branches || []).map((br) => ({
          ...br,
          points: br.points.map(reproject),
        })),
        standalonePoints: (p.standalonePoints || []).map(reproject),
        pipeLinks: (p.pipeLinks || []).map((lk) => ({
          ...lk,
          waypoints: lk.waypoints ? lk.waypoints.map(reprojectBend) : undefined,
        })),
        updatedAt: Date.now(),
      };
    });
    if (jumpTo) {
      setIsMapLocked(false);
      setRecenterTrigger({ lat: prov.defaultLat, lon: prov.defaultLon, zoom: 16, seq: Date.now() });
    }
    notify(`${prov.name} · ${formatMeridianLabel(prov.centralMeridian)}`);
  };

  const handleChangeZone = (zone: ProjectionZone) => {
    persistProjectUpdate((p) => {
      const prov = getProvinceById(p.provinceId);
      const reproject = (pt: SurveyPoint): SurveyPoint => {
        const vn = wgs84ToVN2000(pt.lat, pt.lon, prov.centralMeridian, zone);
        return { ...pt, northing: vn.northing, easting: vn.easting };
      };
      const reprojectBend = (wp: PipeBendVertex): PipeBendVertex => {
        const vn = wgs84ToVN2000(wp.lat, wp.lon, prov.centralMeridian, zone);
        return { ...wp, northing: vn.northing, easting: vn.easting };
      };
      return {
        ...p,
        zone,
        points: p.points.map(reproject),
        branches: (p.branches || []).map((br) => ({
          ...br,
          points: br.points.map(reproject),
        })),
        standalonePoints: (p.standalonePoints || []).map(reproject),
        pipeLinks: (p.pipeLinks || []).map((lk) => ({
          ...lk,
          waypoints: lk.waypoints ? lk.waypoints.map(reprojectBend) : undefined,
        })),
        updatedAt: Date.now(),
      };
    });
    notify(`Múi chiếu ${zone}°`);
  };

  const openCreatePointDialogAt = useCallback(
    (
      lat: number,
      lon: number,
      opts: {
        accuracy?: number;
        elevation?: number;
        source: SurveyPoint['source'];
        initialNodeType?: NodeType;
        insertContext?: InsertPointContext;
      }
    ) => {
      const proj = activeProjectRef.current;
      if (!proj) return;
      const prov = getProvinceById(proj.provinceId);
      const vn = wgs84ToVN2000(lat, lon, prov.centralMeridian, proj.zone);
      setPendingNewPoint({
        lat,
        lon,
        northing: vn.northing,
        easting: vn.easting,
        accuracy: opts.accuracy,
        elevation: opts.elevation,
        source: opts.source,
        initialNodeType: opts.initialNodeType ?? 'normal',
        insertContext: opts.insertContext,
      });
    },
    []
  );

  const handleConfirmNewPoint = useCallback(
    (data: {
      nodeType: NodeType;
      name: string;
      note: string;
      burialDepth?: number;
      offsetRef?: string;
    }) => {
      if (!pendingNewPoint) return;

      // Insert mode: split a SurveyPipeLink (unified graph) or splice into legacy route segment
      if (pendingNewPoint.insertContext) {
        const proj = activeProjectRef.current;
        if (!proj) return;

        if (pendingNewPoint.insertContext.linkId) {
          const targetLinkId = pendingNewPoint.insertContext.linkId;
          const targetLink = (proj.pipeLinks || []).find((lk) => lk.id === targetLinkId);
          if (!targetLink) {
            setPendingNewPoint(null);
            notify('Không tìm thấy đoạn ống để chèn nút.', 'warn');
            return;
          }
          const ptMap = buildAllPointsMap(proj);
          const fromPt = ptMap.get(targetLink.fromPointId) || null;
          const toPt = ptMap.get(targetLink.toPointId) || null;
          const existingBends = targetLink.waypoints || [];
          const splitIdx = Math.max(
            0,
            Math.min(pendingNewPoint.insertContext.splitWaypointIndex ?? 0, existingBends.length)
          );
          const firstBends = existingBends.slice(0, splitIdx);
          const secondBends = existingBends.slice(splitIdx);
          const interpolatedElev =
            typeof pendingNewPoint.elevation === 'number' && Number.isFinite(pendingNewPoint.elevation)
              ? Number(pendingNewPoint.elevation.toFixed(1))
              : typeof fromPt?.elevation === 'number' && typeof toPt?.elevation === 'number'
                ? Number(((fromPt.elevation + toPt.elevation) / 2).toFixed(1))
                : fromPt?.elevation;
          const now = Date.now();
          const insertedPt: SurveyPoint = {
            id: `pt_${now}_${Math.random().toString(36).slice(2, 6)}`,
            order: proj.points.length + 1,
            name: data.name.trim() || nextPointName(proj, data.nodeType, 'main'),
            nodeType: data.nodeType,
            lat: pendingNewPoint.lat,
            lon: pendingNewPoint.lon,
            northing: pendingNewPoint.northing,
            easting: pendingNewPoint.easting,
            elevation: interpolatedElev,
            accuracy: pendingNewPoint.accuracy,
            diameter: '',
            material: '',
            surface: '',
            burialDepth: data.burialDepth ?? targetLink.burialDepth,
            offsetRef: data.offsetRef?.trim() || undefined,
            note: data.note,
            timestamp: now,
            source: pendingNewPoint.source,
          };

          const linkA: SurveyPipeLink = {
            ...targetLink,
            id: `plink_${now}_a_${Math.random().toString(36).slice(2, 5)}`,
            fromPointId: targetLink.fromPointId,
            toPointId: insertedPt.id,
            waypoints: firstBends.length > 0 ? firstBends : undefined,
            updatedAt: now,
          };
          const linkB: SurveyPipeLink = {
            ...targetLink,
            id: `plink_${now}_b_${Math.random().toString(36).slice(2, 5)}`,
            fromPointId: insertedPt.id,
            toPointId: targetLink.toPointId,
            waypoints: secondBends.length > 0 ? secondBends : undefined,
            updatedAt: now,
          };

          pushHistorySnapshot(proj, 'main');
          persistProjectUpdate((p) => {
            const nextLinks: SurveyPipeLink[] = [];
            for (const lk of p.pipeLinks || []) {
              if (lk.id === targetLinkId) {
                nextLinks.push(linkA, linkB);
              } else {
                nextLinks.push(lk);
              }
            }
            return {
              ...p,
              points: [...p.points, insertedPt],
              pipeLinks: nextLinks,
              updatedAt: now,
            };
          });

          if (autoFetchDemRef.current && insertedPt.elevation === undefined) {
            const targetProjectId = proj.id;
            const targetPointId = insertedPt.id;
            void fetchElevations([{ lat: insertedPt.lat, lon: insertedPt.lon }])
              .then((vals) => {
                const z = vals[0];
                if (typeof z !== 'number' || !Number.isFinite(z)) return;
                persistProjectUpdate((p) =>
                  p.id !== targetProjectId
                    ? p
                    : {
                        ...p,
                        points: p.points.map((pt) =>
                          pt.id === targetPointId && pt.elevation === undefined
                            ? { ...pt, elevation: z }
                            : pt
                        ),
                      }
                );
              })
              .catch(() => {});
          }

          setPendingNewPoint(null);
          setInsertModeActive(false);
          setInsertSelection(null);
          setInsertLinkId(null);
          notify(
            `Đã chèn nút ${insertedPt.name} vào giữa ống ${pendingNewPoint.insertContext.fromName} → ${pendingNewPoint.insertContext.toName}`
          );
          return;
        }

        const { routeId = 'main', insertIndex = 0, fromName, toName } = pendingNewPoint.insertContext;
        const routePts =
          routeId === 'main'
            ? proj.points
            : (proj.branches || []).find((b) => b.id === routeId)?.points || [];
        const safeIdx = Math.max(0, Math.min(insertIndex, routePts.length));
        const prevPt = safeIdx > 0 ? routePts[safeIdx - 1] : null;
        const nextPt = safeIdx < routePts.length ? routePts[safeIdx] : null;
        const fallbackAttrs = pipeAttrsRef.current;
        const interpolatedElev =
          typeof pendingNewPoint.elevation === 'number' && Number.isFinite(pendingNewPoint.elevation)
            ? Number(pendingNewPoint.elevation.toFixed(1))
            : typeof prevPt?.elevation === 'number' && typeof nextPt?.elevation === 'number'
              ? Number(((prevPt.elevation + nextPt.elevation) / 2).toFixed(1))
              : prevPt?.elevation;

        const insertedPt: SurveyPoint = {
          id: `pt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          order: safeIdx + 1,
          name: data.name.trim() || nextPointName(proj, data.nodeType, routeId),
          nodeType: data.nodeType,
          lat: pendingNewPoint.lat,
          lon: pendingNewPoint.lon,
          northing: pendingNewPoint.northing,
          easting: pendingNewPoint.easting,
          elevation: interpolatedElev,
          accuracy: pendingNewPoint.accuracy,
          diameter: nextPt ? nextPt.diameter : fallbackAttrs.diameter,
          material: nextPt ? nextPt.material : fallbackAttrs.material,
          surface: nextPt ? nextPt.surface : fallbackAttrs.surface,
          burialDepth:
            data.burialDepth ?? (nextPt ? nextPt.burialDepth : fallbackAttrs.burialDepth),
          offsetRef: data.offsetRef?.trim() || undefined,
          note: data.note,
          timestamp: Date.now(),
          source: pendingNewPoint.source,
        };

        pushHistorySnapshot(proj, activeRouteIdRef.current);
        persistProjectUpdate((p) => {
          const spliceInto = (pts: SurveyPoint[]) => {
            const copy = [...pts];
            const idx = Math.max(0, Math.min(safeIdx, copy.length));
            copy.splice(idx, 0, insertedPt);
            return copy.map((pt, i) => ({ ...pt, order: i + 1 }));
          };
          if (routeId === 'main') {
            return { ...p, points: spliceInto(p.points), updatedAt: Date.now() };
          }
          return {
            ...p,
            branches: (p.branches || []).map((br) =>
              br.id === routeId
                ? { ...br, points: spliceInto(br.points), updatedAt: Date.now() }
                : br
            ),
            updatedAt: Date.now(),
          };
        });

        if (autoFetchDemRef.current && insertedPt.elevation === undefined) {
          const targetProjectId = proj.id;
          const targetPointId = insertedPt.id;
          void fetchElevations([{ lat: insertedPt.lat, lon: insertedPt.lon }])
            .then((vals) => {
              const z = vals[0];
              if (typeof z !== 'number' || !Number.isFinite(z)) return;
              persistProjectUpdate((p) => {
                if (p.id !== targetProjectId) return p;
                if (routeId === 'main') {
                  return {
                    ...p,
                    points: p.points.map((pt) =>
                      pt.id === targetPointId && pt.elevation === undefined
                        ? { ...pt, elevation: z }
                        : pt
                    ),
                  };
                }
                return {
                  ...p,
                  branches: (p.branches || []).map((br) =>
                    br.id === routeId
                      ? {
                          ...br,
                          points: br.points.map((pt) =>
                            pt.id === targetPointId && pt.elevation === undefined
                              ? { ...pt, elevation: z }
                              : pt
                          ),
                        }
                      : br
                  ),
                };
              });
            })
            .catch(() => {});
        }

        setPendingNewPoint(null);
        setInsertModeActive(false);
        setInsertSelection(null);
        notify(`Đã chèn cọc ${insertedPt.name} (${fromName} → ${toName})`);
        return;
      }

      const pt = addPoint(pendingNewPoint.lat, pendingNewPoint.lon, {
        nodeType: data.nodeType,
        name: data.name,
        note: data.note,
        burialDepth: data.burialDepth,
        offsetRef: data.offsetRef,
        accuracy: pendingNewPoint.accuracy,
        elevation: pendingNewPoint.elevation,
        source: pendingNewPoint.source,
      });
      setPendingNewPoint(null);
      if (pt) {
        const meta = getNodeMeta(data.nodeType, nodeTypes);
        notify(
          isUnified
            ? `Đã chấm nút ${pt.name} (${meta.shortLabel})`
            : isStandaloneActive
              ? `Đã lưu điểm rời ${pt.name} (${meta.shortLabel})`
              : `Đã lưu cọc ${pt.name} (${meta.shortLabel})`
        );
      }
    },
    [
      addPoint,
      isStandaloneActive,
      nextPointName,
      nodeTypes,
      notify,
      pendingNewPoint,
      persistProjectUpdate,
      pushHistorySnapshot,
    ]
  );

  const handleDropManualVertex = () => {
    openCreatePointDialogAt(centerCoord.lat, centerCoord.lon, {
      source: 'crosshair',
      initialNodeType: 'normal',
    });
  };

  const handleDropGpsStandalone = () => {
    if (userLocation) {
      openCreatePointDialogAt(userLocation.lat, userLocation.lon, {
        accuracy: userLocation.accuracy,
        source: 'auto_gps',
        initialNodeType: 'normal',
      });
      return;
    }
    if (!navigator.geolocation) {
      openCreatePointDialogAt(centerCoord.lat, centerCoord.lon, {
        source: 'crosshair',
        initialNodeType: 'normal',
      });
      return;
    }
    notify('Đang lấy tọa độ GPS...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude, accuracy, speed, altitude } = pos.coords;
        setUserLocation({ lat: latitude, lon: longitude, accuracy, speed });
        setRecenterTrigger({ lat: latitude, lon: longitude, zoom: 18, seq: Date.now() });
        openCreatePointDialogAt(latitude, longitude, {
          accuracy,
          elevation: typeof altitude === 'number' && Number.isFinite(altitude) ? altitude : undefined,
          source: 'auto_gps',
          initialNodeType: 'normal',
        });
      },
      (err) => notify(`Lỗi GPS: ${err.message}`, 'warn'),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleDropSpecialNode = (nodeType: NodeType, name: string, note: string) => {
    const useLat = mode === 'auto' && userLocation ? userLocation.lat : centerCoord.lat;
    const useLon = mode === 'auto' && userLocation ? userLocation.lon : centerCoord.lon;
    const pt = addPoint(useLat, useLon, {
      nodeType,
      name,
      note,
      accuracy: mode === 'auto' && userLocation ? userLocation.accuracy : undefined,
      source: mode === 'auto' ? 'auto_gps' : 'manual_node',
    });
    if (pt) {
      const meta = getNodeMeta(nodeType, nodeTypes);
      notify(
        isStandaloneActive
          ? `Đã gắn điểm rời ${meta.shortLabel} (${pt.name})`
          : `Đã gắn ${meta.shortLabel} (${pt.name})`
      );
    }
  };

  const handleStartReposition = useCallback(
    (pt: SurveyPoint) => {
      if (recordingState !== 'idle') {
        notify('Kết thúc ghi GPS trước khi dời điểm.', 'warn');
        return;
      }
      setShowProjectsModal(false);
      setEditingPoint(null);
      setViewingPoint(null);
      setConnectPipeActive(false);
      setConnectFromPoint(null);
      setLastCreatedLinkId(null);
      setRepositioningPoint(pt);
      setCenterCoord({ lat: pt.lat, lon: pt.lon });
      setRecenterTrigger({ lat: pt.lat, lon: pt.lon, zoom: 19, seq: Date.now() });
      notify(`Kéo bản đồ để đặt lại vị trí ${pt.name}`);
    },
    [notify, recordingState]
  );

  const handleConfirmReposition = useCallback(() => {
    if (!repositioningPoint) return;
    const vn = wgs84ToVN2000(
      centerCoord.lat,
      centerCoord.lon,
      activeProvince.centralMeridian,
      activeZone
    );
    const moved = haversineDistance(
      repositioningPoint.lat,
      repositioningPoint.lon,
      centerCoord.lat,
      centerCoord.lon
    );
    const updated: SurveyPoint = {
      ...repositioningPoint,
      lat: centerCoord.lat,
      lon: centerCoord.lon,
      northing: vn.northing,
      easting: vn.easting,
    };
    updateActivePoints((pts) => pts.map((pt) => (pt.id === updated.id ? updated : pt)));
    setRepositioningPoint(null);
    notify(`Đã dời ${updated.name} (Δ${formatDistance(moved)})`);

    if (autoFetchDemRef.current && activeProjectRef.current) {
      const targetProjectId = activeProjectRef.current.id;
      const targetRouteId = activeRouteIdRef.current;
      const targetPointId = updated.id;
      void fetchElevations([{ lat: updated.lat, lon: updated.lon }])
        .then((vals) => {
          const z = vals[0];
          if (typeof z !== 'number' || !Number.isFinite(z)) return;
          persistProjectUpdate((p) => {
            if (p.id !== targetProjectId) return p;
            if (targetRouteId === 'main') {
              return {
                ...p,
                points: p.points.map((pt) =>
                  pt.id === targetPointId ? { ...pt, elevation: z } : pt
                ),
              };
            }
            if (targetRouteId === STANDALONE_ROUTE_ID) {
              return {
                ...p,
                standalonePoints: (p.standalonePoints || []).map((pt) =>
                  pt.id === targetPointId ? { ...pt, elevation: z } : pt
                ),
              };
            }
            return {
              ...p,
              branches: (p.branches || []).map((br) =>
                br.id === targetRouteId
                  ? {
                      ...br,
                      points: br.points.map((pt) =>
                        pt.id === targetPointId ? { ...pt, elevation: z } : pt
                      ),
                    }
                  : br
              ),
            };
          });
        })
        .catch(() => {
          // Silent when offline
        });
    }
  }, [activeProvince.centralMeridian, activeZone, centerCoord.lat, centerCoord.lon, notify, persistProjectUpdate, repositioningPoint, updateActivePoints]);

  const handleInsertPointAfter = useCallback(
    (afterPt: SurveyPoint) => {
      if (recordingState !== 'idle') {
        notify('Kết thúc ghi GPS trước khi chèn cọc.', 'warn');
        return;
      }
      const idx = activePoints.findIndex((p) => p.id === afterPt.id);
      if (idx === -1) return;
      const nextPt = idx < activePoints.length - 1 ? activePoints[idx + 1] : null;
      const newLat = nextPt ? (afterPt.lat + nextPt.lat) / 2 : afterPt.lat + 0.00018;
      const newLon = nextPt ? (afterPt.lon + nextPt.lon) / 2 : afterPt.lon + 0.00018;

      setShowProjectsModal(false);
      setEditingPoint(null);
      setViewingPoint(null);
      setRulerActive(false);
      setRepositioningPoint(null);
      setIsViewMode(false);
      setCenterCoord({ lat: newLat, lon: newLon });
      setRecenterTrigger({ lat: newLat, lon: newLon, zoom: 19, seq: Date.now() });

      if (nextPt) {
        setInsertSelection({ routeId: effectiveRouteId, insertIndex: idx + 1 });
        setInsertModeActive(true);
        notify(
          `Chọn vị trí chèn giữa ${afterPt.name} → ${nextPt.name} rồi bấm "Chèn cọc tại đây"`
        );
      } else {
        openCreatePointDialogAt(newLat, newLon, {
          source: 'crosshair',
          initialNodeType: 'normal',
          insertContext: {
            routeId: effectiveRouteId,
            insertIndex: idx + 1,
            fromName: afterPt.name,
            toName: 'cuối tuyến',
            suggestedInsertName: `${afterPt.name}a`,
          },
        });
      }
    },
    [activePoints, effectiveRouteId, notify, openCreatePointDialogAt, recordingState]
  );

  const handleToggleInsertMode = useCallback(() => {
    if (insertModeActive) {
      setInsertModeActive(false);
      setInsertSelection(null);
      setInsertLinkId(null);
      notify('Đã thoát chế độ chèn nút');
      return;
    }
    if (recordingState !== 'idle') {
      notify('Kết thúc ghi GPS trước khi chèn nút.', 'warn');
      return;
    }
    const proj = activeProjectRef.current;
    if (!proj) return;
    const hasAnySegment = proj.unifiedGraph
      ? (proj.pipeLinks || []).length > 0
      : proj.points.length >= 2 || (proj.branches || []).some((b) => b.points.length >= 2);
    if (!hasAnySegment) {
      notify(
        proj.unifiedGraph
          ? 'Cần vẽ ít nhất 1 đoạn ống để chèn nút vào giữa.'
          : 'Cần ít nhất 2 điểm nối tuyến để chèn cọc vào giữa.',
        'warn'
      );
      return;
    }
    setRulerActive(false);
    setConnectPipeActive(false);
    setConnectFromPoint(null);
    setConnectWaypoints([]);
    setLastCreatedLinkId(null);
    setCopyPipeStyleActive(false);
    setCopiedPipeStyle(null);
    setCopyPipeAppliedCount(0);
    setRepositioningPoint(null);
    setEditingPoint(null);
    setEditingSegment(null);
    setViewingPoint(null);
    setIsViewMode(false);
    setInsertSelection(null);
    setInsertLinkId(null);
    setInsertModeActive(true);
    notify('Chế độ chèn nút — đặt tâm ngắm vào vị trí cần chèn (hoặc chạm ống khác)');
  }, [insertModeActive, notify, recordingState]);

  const handleStepInsertSegment = useCallback(
    (delta: -1 | 1) => {
      if (!resolvedInsertTarget || !activeProject) return;
      if (activeProject.unifiedGraph) {
        const ptMap = buildAllPointsMap(activeProject);
        const validLinks = (activeProject.pipeLinks || [])
          .map((link) => {
            const from = ptMap.get(link.fromPointId);
            const to = ptMap.get(link.toPointId);
            return from && to ? { link, from, to } : null;
          })
          .filter((x): x is { link: SurveyPipeLink; from: SurveyPoint; to: SurveyPoint } => x !== null);
        if (validLinks.length === 0) return;
        const curIdx = validLinks.findIndex((item) => item.link.id === resolvedInsertTarget.linkId);
        const nextIdx =
          ((curIdx >= 0 ? curIdx : 0) + delta + validLinks.length) % validLinks.length;
        const nextItem = validLinks[nextIdx];
        setInsertLinkId(nextItem.link.id);
        const mid = getPipeLinkMidpoint(nextItem.from, nextItem.to, nextItem.link.waypoints);
        setCenterCoord({ lat: mid.lat, lon: mid.lon });
        setRecenterTrigger({ lat: mid.lat, lon: mid.lon, seq: Date.now() });
        return;
      }

      const pts =
        resolvedInsertTarget.routeId === 'main'
          ? activeProject.points
          : (activeProject.branches || []).find((b) => b.id === resolvedInsertTarget.routeId)
              ?.points || [];
      if (pts.length < 2) return;
      const maxIdx = pts.length - 1;
      let nextIdx = resolvedInsertTarget.insertIndex + delta;
      if (nextIdx < 1) nextIdx = maxIdx;
      if (nextIdx > maxIdx) nextIdx = 1;
      setInsertSelection({ routeId: resolvedInsertTarget.routeId, insertIndex: nextIdx });
      const fromPt = pts[nextIdx - 1];
      const toPt = pts[nextIdx];
      const midLat = (fromPt.lat + toPt.lat) / 2;
      const midLon = (fromPt.lon + toPt.lon) / 2;
      setCenterCoord({ lat: midLat, lon: midLon });
      setRecenterTrigger({ lat: midLat, lon: midLon, seq: Date.now() });
    },
    [activeProject, resolvedInsertTarget]
  );

  const handleTriggerInsertAtCrosshair = useCallback(() => {
    if (!resolvedInsertTarget) {
      notify('Không tìm thấy đoạn ống hợp lệ để chèn nút.', 'warn');
      return;
    }
    openCreatePointDialogAt(centerCoord.lat, centerCoord.lon, {
      source: 'crosshair',
      initialNodeType: 'normal',
      insertContext: {
        linkId: resolvedInsertTarget.linkId,
        splitWaypointIndex: resolvedInsertTarget.splitWaypointIndex,
        routeId: resolvedInsertTarget.routeId,
        insertIndex: resolvedInsertTarget.insertIndex,
        fromName: resolvedInsertTarget.from.name,
        toName: resolvedInsertTarget.to.name,
        suggestedInsertName: `${resolvedInsertTarget.from.name}a`,
      },
    });
  }, [centerCoord.lat, centerCoord.lon, notify, openCreatePointDialogAt, resolvedInsertTarget]);

  const handleStartInsertOnSegment = useCallback(
    (segment: PipeSegmentTarget) => {
      const proj = activeProjectRef.current;
      if (!proj) return;
      if (segment.linkId) {
        const link = (proj.pipeLinks || []).find((lk) => lk.id === segment.linkId);
        const mid = getPipeLinkMidpoint(segment.fromPoint, segment.toPoint, link?.waypoints);
        setEditingSegment(null);
        setRulerActive(false);
        setConnectPipeActive(false);
        setConnectFromPoint(null);
        setConnectWaypoints([]);
        setLastCreatedLinkId(null);
        setRepositioningPoint(null);
        setIsViewMode(false);
        setInsertSelection(null);
        setInsertLinkId(segment.linkId);
        setInsertModeActive(true);
        setCenterCoord({ lat: mid.lat, lon: mid.lon });
        setRecenterTrigger({ lat: mid.lat, lon: mid.lon, zoom: 19, seq: Date.now() });
        notify(
          `Chèn giữa ống ${segment.fromPoint.name} → ${segment.toPoint.name} — chỉnh tâm ngắm rồi bấm Chèn nút`
        );
        return;
      }

      const pts =
        segment.routeId === 'main'
          ? proj.points
          : (proj.branches || []).find((b) => b.id === segment.routeId)?.points || [];
      const toIdx = pts.findIndex((p) => p.id === segment.toPoint.id);
      if (toIdx <= 0) return;
      const midLat = (segment.fromPoint.lat + segment.toPoint.lat) / 2;
      const midLon = (segment.fromPoint.lon + segment.toPoint.lon) / 2;
      setEditingSegment(null);
      setRulerActive(false);
      setConnectPipeActive(false);
      setConnectFromPoint(null);
      setConnectWaypoints([]);
      setLastCreatedLinkId(null);
      setRepositioningPoint(null);
      setIsViewMode(false);
      setInsertLinkId(null);
      setInsertSelection({ routeId: segment.routeId, insertIndex: toIdx });
      setInsertModeActive(true);
      setCenterCoord({ lat: midLat, lon: midLon });
      setRecenterTrigger({ lat: midLat, lon: midLon, zoom: 19, seq: Date.now() });
      notify(
        `Chèn giữa ${segment.fromPoint.name} → ${segment.toPoint.name} — chỉnh tâm ngắm rồi bấm Chèn nút`
      );
    },
    [notify]
  );

  const handleToggleRulerMode = useCallback(() => {
    if (rulerActive) {
      setRulerActive(false);
      setRulerPoints([]);
      notify('Đã tắt thước đo');
      return;
    }
    setInsertModeActive(false);
    setInsertSelection(null);
    setInsertLinkId(null);
    setConnectPipeActive(false);
    setConnectFromPoint(null);
    setConnectWaypoints([]);
    setLastCreatedLinkId(null);
    setCopyPipeStyleActive(false);
    setCopiedPipeStyle(null);
    setCopyPipeAppliedCount(0);
    setRepositioningPoint(null);
    setEditingPoint(null);
    setEditingSegment(null);
    setViewingPoint(null);
    setRulerPoints([]);
    setRulerActive(true);
    notify('Thước đo — kéo tâm ngắm và bấm "+ Mốc" để đo khoảng cách / diện tích');
  }, [notify, rulerActive]);

  const handleToggleConnectPipeMode = useCallback(() => {
    if (connectPipeActive) {
      setConnectPipeActive(false);
      setConnectFromPoint(null);
      setConnectWaypoints([]);
      setLastCreatedLinkId(null);
      notify('Đã thoát chế độ vẽ ống');
      return;
    }
    if (recordingState !== 'idle') {
      notify('Kết thúc ghi GPS trước khi vẽ ống.', 'warn');
      return;
    }
    const proj = activeProjectRef.current;
    if (!proj) return;
    const totalNodes =
      proj.points.length +
      (proj.branches || []).reduce((acc, b) => acc + b.points.length, 0) +
      (proj.standalonePoints || []).length;
    if (totalNodes < 2) {
      notify('Cần ít nhất 2 nút trên bản đồ để vẽ ống.', 'warn');
      return;
    }
    setInsertModeActive(false);
    setInsertSelection(null);
    setInsertLinkId(null);
    setRulerActive(false);
    setRulerPoints([]);
    setCopyPipeStyleActive(false);
    setCopiedPipeStyle(null);
    setCopyPipeAppliedCount(0);
    setRepositioningPoint(null);
    setEditingPoint(null);
    setEditingSegment(null);
    setViewingPoint(null);
    setIsViewMode(false);
    setConnectFromPoint(null);
    setConnectWaypoints([]);
    setLastCreatedLinkId(null);
    setConnectPipeActive(true);
    notify('Vẽ ống — chạm nút đầu (có thể chấm thêm điểm uốn trước khi chạm nút đích)');
  }, [connectPipeActive, notify, recordingState]);

  const handleToggleCopyPipeStyleMode = useCallback(() => {
    if (copyPipeStyleActive) {
      setCopyPipeStyleActive(false);
      setCopiedPipeStyle(null);
      setCopyPipeAppliedCount(0);
      notify('Đã thoát sao chép thuộc tính ống');
      return;
    }
    if (recordingState !== 'idle') {
      notify('Kết thúc ghi GPS trước khi sao chép thuộc tính ống.', 'warn');
      return;
    }
    const proj = activeProjectRef.current;
    if (!proj) return;
    const hasAnyPipe = proj.unifiedGraph
      ? (proj.pipeLinks || []).length > 0
      : (proj.pipeLinks || []).length > 0 ||
        proj.points.length >= 2 ||
        (proj.branches || []).some((b) => b.points.length >= 2);
    if (!hasAnyPipe) {
      notify('Chưa có đoạn ống nào trên bản đồ để sao chép thuộc tính.', 'warn');
      return;
    }
    setInsertModeActive(false);
    setInsertSelection(null);
    setInsertLinkId(null);
    setRulerActive(false);
    setRulerPoints([]);
    setConnectPipeActive(false);
    setConnectFromPoint(null);
    setConnectWaypoints([]);
    setLastCreatedLinkId(null);
    setRepositioningPoint(null);
    setEditingPoint(null);
    setEditingSegment(null);
    setViewingPoint(null);
    setIsViewMode(false);
    setCopiedPipeStyle(null);
    setCopyPipeAppliedCount(0);
    setCopyPipeStyleActive(true);
    notify('Sao chép thuộc tính ống — chạm vào 1 đoạn ống trên bản đồ để lấy mẫu');
  }, [copyPipeStyleActive, notify, recordingState]);

  const handleApplyCopiedStyleToAllPipes = useCallback(() => {
    if (!copiedPipeStyle) return;
    if (
      !copyPipeFields.diameter &&
      !copyPipeFields.material &&
      !copyPipeFields.surface &&
      !copyPipeFields.burialDepth
    ) {
      notify('Hãy chọn ít nhất 1 thuộc tính cần sao chép.', 'warn');
      return;
    }
    const proj = activeProjectRef.current;
    if (!proj) return;

    const links = proj.pipeLinks || [];
    const targetLinkCount = links.filter((lk) => lk.id !== copiedPipeStyle.sourceLinkId).length;
    const legacySegCount = proj.unifiedGraph
      ? 0
      : Math.max(0, proj.points.length - 1) +
        (proj.branches || []).reduce((acc, b) => acc + Math.max(0, b.points.length - 1), 0) -
        (copiedPipeStyle.sourceToPointId ? 1 : 0);
    const totalTargets = Math.max(0, targetLinkCount + legacySegCount);
    if (totalTargets === 0) {
      notify('Không còn đoạn ống nào khác để dán thuộc tính.', 'warn');
      return;
    }

    pushHistorySnapshot(proj, activeRouteIdRef.current);
    const now = Date.now();
    persistProjectUpdate((p) => {
      const nextLinks = (p.pipeLinks || []).map((lk) => {
        if (lk.id === copiedPipeStyle.sourceLinkId) return lk;
        return {
          ...lk,
          diameter: copyPipeFields.diameter ? copiedPipeStyle.diameter : lk.diameter,
          material: copyPipeFields.material ? copiedPipeStyle.material : lk.material,
          surface: copyPipeFields.surface ? copiedPipeStyle.surface : lk.surface,
          burialDepth: copyPipeFields.burialDepth ? copiedPipeStyle.burialDepth : lk.burialDepth,
          updatedAt: now,
        };
      });

      if (p.unifiedGraph) {
        return { ...p, pipeLinks: nextLinks, updatedAt: now };
      }

      const patchPt = (pt: SurveyPoint, idx: number, routeId: 'main' | string) => {
        if (idx === 0) return pt;
        if (copiedPipeStyle.sourceRouteId === routeId && copiedPipeStyle.sourceToPointId === pt.id) {
          return pt;
        }
        return {
          ...pt,
          diameter: copyPipeFields.diameter ? copiedPipeStyle.diameter : pt.diameter,
          material: copyPipeFields.material ? copiedPipeStyle.material : pt.material,
          surface: copyPipeFields.surface ? copiedPipeStyle.surface : pt.surface,
          burialDepth: copyPipeFields.burialDepth ? copiedPipeStyle.burialDepth : pt.burialDepth,
        };
      };

      return {
        ...p,
        points: p.points.map((pt, idx) => patchPt(pt, idx, 'main')),
        branches: (p.branches || []).map((br) => ({
          ...br,
          points: br.points.map((pt, idx) => patchPt(pt, idx, br.id)),
        })),
        pipeLinks: nextLinks,
        updatedAt: now,
      };
    });

    setCopyPipeAppliedCount((c) => c + totalTargets);
    notify(`Đã dán thuộc tính mẫu cho ${totalTargets} đoạn ống còn lại`);
  }, [copiedPipeStyle, copyPipeFields, notify, persistProjectUpdate, pushHistorySnapshot]);

  const handleStartConnectFromPoint = useCallback(
    (pt: SurveyPoint) => {
      if (recordingState !== 'idle') {
        notify('Kết thúc ghi GPS trước khi vẽ ống.', 'warn');
        return;
      }
      setShowProjectsModal(false);
      setEditingPoint(null);
      setEditingSegment(null);
      setViewingPoint(null);
      setInsertModeActive(false);
      setInsertSelection(null);
      setInsertLinkId(null);
      setRulerActive(false);
      setRulerPoints([]);
      setCopyPipeStyleActive(false);
      setCopiedPipeStyle(null);
      setCopyPipeAppliedCount(0);
      setRepositioningPoint(null);
      setIsViewMode(false);
      setLastCreatedLinkId(null);
      setConnectWaypoints([]);
      setConnectFromPoint(pt);
      setConnectPipeActive(true);
      notify(`Đã chọn nút đầu ${pt.name} — chấm điểm uốn hoặc chạm nút đích để nối ống`);
    },
    [notify, recordingState]
  );

  const connectWaypointsRef = useRef(connectWaypoints);
  connectWaypointsRef.current = connectWaypoints;
  const connectRedoWaypointsRef = useRef(connectRedoWaypoints);
  connectRedoWaypointsRef.current = connectRedoWaypoints;
  const rulerPointsRef = useRef(rulerPoints);
  rulerPointsRef.current = rulerPoints;

  useEffect(() => {
    setConnectRedoWaypoints([]);
  }, [connectPipeActive, connectFromPoint]);

  const handleAddPipeBend = useCallback(() => {
    if (!connectPipeActive || !connectFromPoint) {
      notify('Hãy chạm nút đầu trước khi thêm điểm uốn.', 'warn');
      return;
    }
    const vn = wgs84ToVN2000(
      centerCoord.lat,
      centerCoord.lon,
      activeProvince.centralMeridian,
      activeZone
    );
    const nextBend: PipeBendVertex = {
      lat: centerCoord.lat,
      lon: centerCoord.lon,
      northing: vn.northing,
      easting: vn.easting,
    };
    setConnectRedoWaypoints([]);
    setConnectWaypoints((prev) => {
      const next = [...prev, nextBend];
      notify(`Đã thêm điểm uốn #${next.length} — tiếp tục uốn hoặc chạm nút đích`);
      return next;
    });
  }, [
    activeProvince.centralMeridian,
    activeZone,
    centerCoord.lat,
    centerCoord.lon,
    connectFromPoint,
    connectPipeActive,
    notify,
  ]);

  const handleUndoPipeBend = useCallback(() => {
    const current = connectWaypointsRef.current;
    if (current.length === 0) return false;
    const popped = current[current.length - 1];
    const remaining = current.slice(0, -1);
    setConnectWaypoints(remaining);
    setConnectRedoWaypoints((prev) => [...prev, popped]);
    notify(
      remaining.length > 0
        ? `Đã lùi 1 điểm uốn (còn ${remaining.length} điểm)`
        : 'Đã lùi điểm uốn cuối'
    );
    return true;
  }, [notify]);

  const handleRedoPipeBend = useCallback(() => {
    const redoStack = connectRedoWaypointsRef.current;
    if (redoStack.length === 0) return false;
    const restored = redoStack[redoStack.length - 1];
    setConnectRedoWaypoints(redoStack.slice(0, -1));
    const nextLen = connectWaypointsRef.current.length + 1;
    setConnectWaypoints((prev) => [...prev, restored]);
    notify(`Đã làm lại điểm uốn #${nextLen}`);
    return true;
  }, [notify]);

  const handleSmartUndo = useCallback(() => {
    if (connectPipeActive && connectWaypointsRef.current.length > 0) {
      handleUndoPipeBend();
      return;
    }
    if (rulerActive && rulerPointsRef.current.length > 0) {
      setRulerPoints((prev) => prev.slice(0, -1));
      notify('Đã lùi 1 mốc đo');
      return;
    }
    handleUndo();
  }, [connectPipeActive, handleUndo, handleUndoPipeBend, notify, rulerActive]);

  const handleSmartRedo = useCallback(() => {
    if (connectPipeActive && connectRedoWaypointsRef.current.length > 0) {
      handleRedoPipeBend();
      return;
    }
    handleRedo();
  }, [connectPipeActive, handleRedo, handleRedoPipeBend]);

  const handleBreakPipeChain = useCallback(() => {
    setConnectFromPoint(null);
    setConnectWaypoints([]);
    setConnectRedoWaypoints([]);
    notify('Đã ngắt chuỗi — chạm nút mới để bắt đầu đoạn ống khác');
  }, [notify]);

  const handleClearPipeBends = useCallback(
    (linkId: string) => {
      const proj = activeProjectRef.current;
      if (!proj) return;
      const target = (proj.pipeLinks || []).find((lk) => lk.id === linkId);
      if (!target || !target.waypoints || target.waypoints.length === 0) return;
      pushHistorySnapshot(proj, 'main');
      persistProjectUpdate((p) => ({
        ...p,
        pipeLinks: (p.pipeLinks || []).map((lk) =>
          lk.id === linkId ? { ...lk, waypoints: undefined, updatedAt: Date.now() } : lk
        ),
        updatedAt: Date.now(),
      }));
      setEditingSegment((prev) => {
        if (!prev || prev.linkId !== linkId) return prev;
        return {
          ...prev,
          lengthMeters: computePipeLinkLength(prev.fromPoint, prev.toPoint),
          bendCount: 0,
        };
      });
      notify('Đã xóa điểm uốn — làm thẳng đoạn ống');
    },
    [notify, persistProjectUpdate, pushHistorySnapshot]
  );

  const handleStartStakeout = useCallback(
    (pt: SurveyPoint) => {
      setShowProjectsModal(false);
      setEditingPoint(null);
      setViewingPoint(null);
      setEditingSegment(null);
      setInsertModeActive(false);
      setInsertSelection(null);
      setConnectPipeActive(false);
      setConnectFromPoint(null);
      setLastCreatedLinkId(null);
      setRulerActive(false);
      setRepositioningPoint(null);
      setStakeoutTarget(pt);
      setRecenterTrigger({ lat: pt.lat, lon: pt.lon, zoom: 18, seq: Date.now() });
      notify(`Đang dẫn đường tìm cọc ${pt.name}`);
      if (!userLocation && navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            setUserLocation({
              lat: pos.coords.latitude,
              lon: pos.coords.longitude,
              accuracy: pos.coords.accuracy,
              speed: pos.coords.speed,
            });
          },
          () => {},
          { enableHighAccuracy: true, timeout: 10000 }
        );
      }
    },
    [notify, userLocation]
  );

  const handleRenumberRoute = useCallback(
    (modeChoice: 'normal_only' | 'all_by_type' | 'topology_normal' | 'topology_all') => {
      const proj = activeProjectRef.current;
      if (!proj) return;

      if (modeChoice === 'topology_normal' || modeChoice === 'topology_all') {
        pushHistorySnapshot(proj, activeRouteIdRef.current);
        const res = renumberProjectByTopology(proj, modeChoice === 'topology_normal', nodeTypes);
        persistProjectUpdate((p) => ({
          ...p,
          points: res.points,
          updatedAt: Date.now(),
        }));
        if (res.renamedByPointId.size > 0) {
          setPhotos((prev) => {
            const updated: GeoPhoto[] = [];
            const next = prev.map((ph) => {
              const newName = res.renamedByPointId.get(ph.pointId);
              if (newName && newName !== ph.pointName) {
                const patched = { ...ph, pointName: newName };
                updated.push(patched);
                return patched;
              }
              return ph;
            });
            if (updated.length > 0) {
              void Promise.all(updated.map((item) => savePhoto(item)));
            }
            return next;
          });
        }
        notify(
          res.renamedByPointId.size > 0
            ? `Đã đánh lại ${res.renamedByPointId.size} cọc theo sơ đồ (Chính ${res.mainCount} · ${res.branchCount} nhánh · ${res.standaloneCount} độc lập)`
            : 'Tên cọc đã khớp sơ đồ tuyến chính & nhánh'
        );
        return;
      }

      const routeId = activeRouteIdRef.current;
      const normalCode = sanitizeNodeCode(
        nodeTypes.find((n) => n.type === 'normal')?.code || pointPrefix || 'C',
        'C'
      );

      let renamedCount = 0;
      updateActivePoints((pts) => {
        if (modeChoice === 'normal_only') {
          let seq = 1;
          return pts.map((pt, i) => {
            if (pt.nodeType !== 'normal') {
              return { ...pt, order: i + 1 };
            }
            const nextName = `${normalCode}${seq++}`;
            if (nextName !== pt.name) renamedCount++;
            return { ...pt, order: i + 1, name: nextName };
          });
        }
        const counters = new Map<string, number>();
        return pts.map((pt, i) => {
          const meta = getNodeMeta(pt.nodeType, nodeTypes);
          const code = sanitizeNodeCode(meta.code, normalCode);
          const nextNum = (counters.get(code) || 0) + 1;
          counters.set(code, nextNum);
          const nextName = `${code}${nextNum}`;
          if (nextName !== pt.name) renamedCount++;
          return { ...pt, order: i + 1, name: nextName };
        });
      });

      const routeLabel =
        routeId === 'main'
          ? 'tuyến chính'
          : routeId === STANDALONE_ROUTE_ID
            ? 'điểm rời'
            : proj.branches?.find((b) => b.id === routeId)?.name || 'nhánh';
      notify(
        renamedCount > 0
          ? `Đã đánh lại số ${renamedCount} cọc (${routeLabel}) — bấm Hoàn tác nếu cần`
          : `Thứ tự cọc (${routeLabel}) đã chuẩn, không cần đổi tên`
      );
    },
    [nodeTypes, notify, persistProjectUpdate, pointPrefix, pushHistorySnapshot, updateActivePoints]
  );

  const handleMergeProjects = useCallback(
    async ({
      selectedProjectIds,
      mergedName,
      baseProjectId,
    }: {
      selectedProjectIds: string[];
      mergedName: string;
      baseProjectId: string;
    }) => {
      const selected = projects.filter((p) => selectedProjectIds.includes(p.id));
      if (selected.length < 2) {
        notify('Cần chọn ít nhất 2 dự án để gộp.', 'warn');
        return;
      }

      const baseProj = selected.find((p) => p.id === baseProjectId) || selected[0];
      const others = selected.filter((p) => p.id !== baseProj.id);
      const ordered = [baseProj, ...others];

      const baseProv = getProvinceById(baseProj.provinceId);
      const targetMeridian = baseProv.centralMeridian;
      const targetZone = baseProj.zone;
      const now = Date.now();
      const newProjId = `proj_merge_${now}_${Math.random().toString(36).slice(2, 6)}`;

      // Load all photos & pipe media, and normalize every source project to unifiedGraph in memory
      const [allPhotoArrays, allPipeMediaArrays] = await Promise.all([
        Promise.all(ordered.map((p) => loadPhotosByProject(p.id))),
        Promise.all(ordered.map((p) => loadPipeMediaByProject(p.id))),
      ]);

      const mergedPoints: SurveyPoint[] = [];
      const mergedPipeLinks: SurveyPipeLink[] = [];
      const mergedRefLayers: ReferenceLayer[] = [];
      const mergedPhotos: GeoPhoto[] = [];
      const mergedPipeMedia: PipeMediaItem[] = [];
      let mergedCustomTypes: NodeMeta[] = [...nodeTypes];

      ordered.forEach((rawProj, pIdx) => {
        const norm = migrateProjectToUnifiedGraph(
          rawProj,
          allPipeMediaArrays[pIdx],
          allPhotoArrays[pIdx]
        );
        const srcProj = norm.project;
        const pointIdMap = new Map<string, string>();
        const linkIdMap = new Map<string, string>();

        srcProj.points.forEach((pt, idx) => {
          const vn = wgs84ToVN2000(pt.lat, pt.lon, targetMeridian, targetZone);
          const newId = `pt_${now}_${pIdx}_${idx}_${Math.random().toString(36).slice(2, 5)}`;
          pointIdMap.set(pt.id, newId);
          mergedPoints.push({
            ...pt,
            id: newId,
            order: mergedPoints.length + 1,
            northing: vn.northing,
            easting: vn.easting,
          });
        });

        (srcProj.pipeLinks || []).forEach((lk, lIdx) => {
          const nextFrom = pointIdMap.get(lk.fromPointId);
          const nextTo = pointIdMap.get(lk.toPointId);
          if (!nextFrom || !nextTo) return;
          const nextLinkId = `plink_${now}_${pIdx}_${lIdx}_${Math.random().toString(36).slice(2, 5)}`;
          linkIdMap.set(lk.id, nextLinkId);
          const reprojectedBends = lk.waypoints
            ? lk.waypoints.map((wp) => {
                const vn = wgs84ToVN2000(wp.lat, wp.lon, targetMeridian, targetZone);
                return { ...wp, northing: vn.northing, easting: vn.easting };
              })
            : undefined;
          mergedPipeLinks.push({
            ...lk,
            id: nextLinkId,
            fromPointId: nextFrom,
            toPointId: nextTo,
            waypoints: reprojectedBends,
            updatedAt: now,
          });
        });

        (srcProj.referenceLayers || []).forEach((rl, rIdx) => {
          mergedRefLayers.push({
            ...rl,
            id: `ref_${now}_${pIdx}_${rIdx}_${Math.random().toString(36).slice(2, 5)}`,
          });
        });
        if (srcProj.customNodeTypes && srcProj.customNodeTypes.length > 0) {
          mergedCustomTypes = mergeImportedNodeTypes(
            mergedCustomTypes,
            srcProj.customNodeTypes,
            'merge'
          );
        }

        norm.photos.forEach((ph, phIdx) => {
          mergedPhotos.push({
            ...ph,
            id: `photo_${now}_${pIdx}_${phIdx}_${Math.random().toString(36).slice(2, 5)}`,
            projectId: newProjId,
            pointId: pointIdMap.get(ph.pointId) || ph.pointId,
          });
        });

        norm.pipeMedia.forEach((m, mIdx) => {
          let nextPipeKey = m.pipeKey;
          if (m.pipeKey.startsWith('link:')) {
            const oldLinkId = m.pipeKey.slice('link:'.length);
            const mappedLinkId = linkIdMap.get(oldLinkId);
            if (mappedLinkId) nextPipeKey = buildLinkPipeKey(mappedLinkId);
          }
          mergedPipeMedia.push({
            ...m,
            id: `pmedia_${now}_${pIdx}_${mIdx}_${Math.random().toString(36).slice(2, 5)}`,
            projectId: newProjId,
            pipeKey: nextPipeKey,
          });
        });
      });

      mergedPhotos.sort((a, b) => b.createdAt - a.createdAt);
      mergedPipeMedia.sort((a, b) => b.createdAt - a.createdAt);

      const mergedNotes = [
        `Gộp từ ${ordered.length} dự án: ${ordered.map((p) => p.name).join(' + ')}`,
        ...ordered.map((p) => p.notes?.trim()).filter(Boolean),
      ].join('\n');

      const mergedProject: SurveyProject = {
        id: newProjId,
        name: mergedName.trim() || `Gộp ${ordered.length} dự án`,
        notes: mergedNotes,
        provinceId: baseProj.provinceId,
        zone: targetZone,
        unifiedGraph: true,
        points: mergedPoints,
        branches: [],
        standalonePoints: [],
        pipeLinks: mergedPipeLinks,
        referenceLayers: mergedRefLayers,
        customNodeTypes: mergedCustomTypes,
        createdAt: now,
        updatedAt: now,
      };

      applyEmbeddedNodeTypes(mergedCustomTypes);
      await replaceProjectAndPhotos(mergedProject, mergedPhotos);
      await Promise.all(mergedPipeMedia.map((m) => savePipeMedia(m)));
      setProjects((prev) => [mergedProject, ...prev]);
      setIsMapLocked(false);
      setActiveProjectId(mergedProject.id);
      setActiveRouteId('main');
      setPhotos(mergedPhotos);
      setPipeMedia(mergedPipeMedia);
      setFitTrigger((c) => c + 1);
      setShowProjectsModal(false);

      notify(
        `Đã gộp ${ordered.length} dự án thành "${mergedProject.name}" (${mergedPoints.length} nút, ${mergedPipeLinks.length} ống, ${mergedPhotos.length} ảnh)`
      );
    },
    [applyEmbeddedNodeTypes, nodeTypes, notify, projects]
  );

  const handleCreateBranch = useCallback(
    (parentPt?: SurveyPoint) => {
      const proj = activeProjectRef.current;
      if (!proj) return;
      const branchColors = ['#A855F7', '#EC4899', '#14B8A6', '#F97316', '#22C55E'];
      const num = (proj.branches?.length || 0) + 1;
      const color = branchColors[(num - 1) % branchColors.length];
      const now = Date.now();
      const startPoints: SurveyPoint[] = parentPt
        ? [
            {
              ...parentPt,
              id: `bpt_${now}_${Math.random().toString(36).slice(2, 6)}`,
              order: 1,
              name: `N${num}-1`,
              nodeType: 'dau_noi',
              diameter: '',
              material: '',
              surface: '',
              note: `Rẽ nhánh từ ${parentPt.name}`,
              timestamp: now,
            },
          ]
        : [];
      const newBranch: SurveyBranch = {
        id: `br_${now}_${Math.random().toString(36).slice(2, 6)}`,
        name: parentPt ? `Nhánh ${num} (${parentPt.name})` : `Nhánh ${num}`,
        parentPointId: parentPt?.id,
        color,
        points: startPoints,
        createdAt: now,
        updatedAt: now,
      };
      pushHistorySnapshot(proj, activeRouteIdRef.current);
      persistProjectUpdate((p) => ({
        ...p,
        branches: [...(p.branches || []), newBranch],
        updatedAt: now,
      }));
      setActiveRouteId(newBranch.id);
      setIsViewMode(false);
      setShowProjectsModal(false);
      notify(`Đang vẽ "${newBranch.name}"`);
    },
    [notify, persistProjectUpdate, pushHistorySnapshot]
  );

  const handleDeleteBranch = useCallback(
    (branchId: string) => {
      const proj = activeProjectRef.current;
      if (proj) {
        pushHistorySnapshot(proj, activeRouteIdRef.current);
      }
      persistProjectUpdate((p) => ({
        ...p,
        branches: (p.branches || []).filter((b) => b.id !== branchId),
        updatedAt: Date.now(),
      }));
      setActiveRouteId('main');
      notify('Đã xóa tuyến nhánh');
    },
    [notify, persistProjectUpdate, pushHistorySnapshot]
  );

  const handleClearMainRoute = useCallback(() => {
    const proj = activeProjectRef.current;
    if (!proj || proj.points.length === 0) return;
    if (recordingState !== 'idle') {
      stopTrackingLoops();
      setRecordingState('idle');
    }
    pushHistorySnapshot(proj, activeRouteIdRef.current);
    persistProjectUpdate((p) => ({
      ...p,
      points: [],
      pipeLinks: p.unifiedGraph ? [] : p.pipeLinks,
      updatedAt: Date.now(),
    }));
    setActiveRouteId('main');
    notify(proj.unifiedGraph ? 'Đã xóa toàn bộ nút & ống trong dự án' : 'Đã xóa toàn bộ điểm tuyến chính');
  }, [notify, persistProjectUpdate, pushHistorySnapshot, recordingState, stopTrackingLoops]);

  const handleClearStandalonePoints = useCallback(() => {
    const proj = activeProjectRef.current;
    if (!proj || (proj.standalonePoints || []).length === 0) return;
    pushHistorySnapshot(proj, activeRouteIdRef.current);
    persistProjectUpdate((p) => ({
      ...p,
      standalonePoints: [],
      updatedAt: Date.now(),
    }));
    notify('Đã xóa toàn bộ điểm độc lập');
  }, [notify, persistProjectUpdate, pushHistorySnapshot]);

  const handleFetchAllElevations = useCallback(async () => {
    const proj = activeProjectRef.current;
    if (!proj) return;
    const branchList = proj.branches || [];
    const standaloneList = proj.standalonePoints || [];
    const allPoints = [...proj.points, ...branchList.flatMap((b) => b.points), ...standaloneList];
    if (allPoints.length === 0) {
      notify('Chưa có điểm nào để lấy cao độ.', 'warn');
      return;
    }

    try {
      const vals = await fetchElevations(allPoints.map((pt) => ({ lat: pt.lat, lon: pt.lon })));
      const elevByIndex = new Map<number, number>();
      vals.forEach((v, idx) => {
        if (typeof v === 'number' && Number.isFinite(v)) elevByIndex.set(idx, v);
      });
      if (elevByIndex.size === 0) {
        notify('Không tìm thấy dữ liệu cao độ cho khu vực này.', 'warn');
        return;
      }

      pushHistorySnapshot(proj, activeRouteIdRef.current);
      let cursor = 0;
      const nextMain = proj.points.map((pt) => {
        const z = elevByIndex.get(cursor++);
        return typeof z === 'number' ? { ...pt, elevation: z } : pt;
      });
      const nextBranches = branchList.map((br) => ({
        ...br,
        points: br.points.map((pt) => {
          const z = elevByIndex.get(cursor++);
          return typeof z === 'number' ? { ...pt, elevation: z } : pt;
        }),
        updatedAt: Date.now(),
      }));
      const nextStandalone = standaloneList.map((pt) => {
        const z = elevByIndex.get(cursor++);
        return typeof z === 'number' ? { ...pt, elevation: z } : pt;
      });

      persistProjectUpdate((p) => ({
        ...p,
        points: nextMain,
        branches: nextBranches,
        standalonePoints: nextStandalone,
        updatedAt: Date.now(),
      }));
      notify(`Đã cập nhật cao độ DEM cho ${elevByIndex.size}/${allPoints.length} nút (tham khảo).`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Lỗi lấy cao độ DEM.', 'warn');
    }
  }, [notify, persistProjectUpdate, pushHistorySnapshot]);

  const handleSelectPipeLink = useCallback(
    (linkId: string) => {
      if (recordingState !== 'idle') {
        notify('Kết thúc ghi GPS trước khi sửa ống.', 'warn');
        return;
      }
      const proj = activeProjectRef.current;
      if (!proj) return;
      const link = (proj.pipeLinks || []).find((lk) => lk.id === linkId);
      if (!link) return;
      const ptMap = buildAllPointsMap(proj);
      const fromPoint = ptMap.get(link.fromPointId);
      const toPoint = ptMap.get(link.toPointId);
      if (!fromPoint || !toPoint) {
        notify('Ống thiếu điểm đầu hoặc điểm cuối.', 'warn');
        return;
      }

      if (copyPipeStyleActive) {
        if (!copiedPipeStyle) {
          setCopiedPipeStyle({
            sourceLabel: `${fromPoint.name} → ${toPoint.name}`,
            sourceLinkId: link.id,
            diameter: link.diameter || '',
            material: link.material || '',
            surface: link.surface || '',
            burialDepth: link.burialDepth,
          });
          setCopyPipeAppliedCount(0);
          notify(`Đã lấy mẫu ống ${fromPoint.name} → ${toPoint.name} — chạm các ống khác để dán`);
          return;
        }
        if (copiedPipeStyle.sourceLinkId === link.id) {
          notify('Đây đang là ống mẫu — chạm ống khác để dán hoặc bấm Đổi mẫu.');
          return;
        }
        if (
          !copyPipeFields.diameter &&
          !copyPipeFields.material &&
          !copyPipeFields.surface &&
          !copyPipeFields.burialDepth
        ) {
          notify('Hãy tích chọn ít nhất 1 thuộc tính cần sao chép.', 'warn');
          return;
        }
        pushHistorySnapshot(proj, activeRouteIdRef.current);
        const now = Date.now();
        persistProjectUpdate((p) => ({
          ...p,
          pipeLinks: (p.pipeLinks || []).map((lk) =>
            lk.id === link.id
              ? {
                  ...lk,
                  diameter: copyPipeFields.diameter ? copiedPipeStyle.diameter : lk.diameter,
                  material: copyPipeFields.material ? copiedPipeStyle.material : lk.material,
                  surface: copyPipeFields.surface ? copiedPipeStyle.surface : lk.surface,
                  burialDepth: copyPipeFields.burialDepth
                    ? copiedPipeStyle.burialDepth
                    : lk.burialDepth,
                  updatedAt: now,
                }
              : lk
          ),
          updatedAt: now,
        }));
        setCopyPipeAppliedCount((c) => c + 1);
        notify(`Đã dán thuộc tính cho ống ${fromPoint.name} → ${toPoint.name}`);
        return;
      }

      if (insertModeActive && proj.unifiedGraph) {
        setInsertLinkId(link.id);
        notify(`Đã chọn ống ${fromPoint.name} → ${toPoint.name} — chỉnh tâm ngắm rồi bấm Chèn nút`);
        return;
      }

      const lengthMeters = computePipeLinkLength(fromPoint, toPoint, link.waypoints);
      const mid = getPipeLinkMidpoint(fromPoint, toPoint, link.waypoints);
      setShowProjectsModal(false);
      setConnectPipeActive(false);
      setConnectFromPoint(null);
      setConnectWaypoints([]);
      setEditingPoint(null);
      setViewingPoint(null);
      setRepositioningPoint(null);
      setRecenterTrigger({
        lat: mid.lat,
        lon: mid.lon,
        zoom: 18,
        seq: Date.now(),
      });
      setEditingSegment({
        routeId: 'main',
        routeLabel: proj.unifiedGraph ? 'Đoạn ống' : 'Ống nối 2 nút',
        fromPoint,
        toPoint: {
          ...toPoint,
          diameter: link.diameter,
          material: link.material,
          surface: link.surface,
          burialDepth: link.burialDepth,
        },
        lengthMeters,
        bendCount: link.waypoints?.length || 0,
        linkId: link.id,
        pipeKey: buildLinkPipeKey(link.id),
      });
    },
    [
      copiedPipeStyle,
      copyPipeFields,
      copyPipeStyleActive,
      insertModeActive,
      notify,
      persistProjectUpdate,
      pushHistorySnapshot,
      recordingState,
    ]
  );

  const handleConnectNodeTap = useCallback(
    (pt: SurveyPoint) => {
      const proj = activeProjectRef.current;
      if (!proj) return;
      if (!connectFromPoint) {
        setConnectFromPoint(pt);
        setConnectWaypoints([]);
        notify(`Nút đầu: ${pt.name} — chấm điểm uốn hoặc chạm nút đích để nối ống`);
        return;
      }
      if (connectFromPoint.id === pt.id) {
        if (connectWaypoints.length === 0) {
          setConnectFromPoint(null);
          notify('Đã bỏ chọn nút đầu');
        } else {
          notify('Chạm nút khác để đấu ống (hoặc bấm Ngắt chuỗi để hủy).', 'warn');
        }
        return;
      }
      // If drawing a straight pipe (no bends), open existing straight link if already connected
      if (connectWaypoints.length === 0) {
        const existing = (proj.pipeLinks || []).find(
          (lk) =>
            (!lk.waypoints || lk.waypoints.length === 0) &&
            ((lk.fromPointId === connectFromPoint.id && lk.toPointId === pt.id) ||
              (lk.fromPointId === pt.id && lk.toPointId === connectFromPoint.id))
        );
        if (existing) {
          handleSelectPipeLink(existing.id);
          notify(`Đã có ống ${connectFromPoint.name} ↔ ${pt.name} — mở chỉnh sửa`);
          return;
        }
      }
      const attrs = pipeAttrsRef.current;
      const now = Date.now();
      const waypointsCopy =
        connectWaypoints.length > 0 ? connectWaypoints.map((w) => ({ ...w })) : undefined;
      const newLink: SurveyPipeLink = {
        id: `plink_${now}_${Math.random().toString(36).slice(2, 6)}`,
        fromPointId: connectFromPoint.id,
        toPointId: pt.id,
        waypoints: waypointsCopy,
        diameter: attrs.diameter,
        material: attrs.material,
        surface: attrs.surface,
        burialDepth: attrs.burialDepth,
        createdAt: now,
        updatedAt: now,
      };
      pushHistorySnapshot(proj, activeRouteIdRef.current);
      persistProjectUpdate((p) => ({
        ...p,
        pipeLinks: [...(p.pipeLinks || []), newLink],
        updatedAt: now,
      }));
      const len = computePipeLinkLength(connectFromPoint, pt, waypointsCopy);
      setLastCreatedLinkId(newLink.id);
      // Chain automatically: B becomes the new starting node!
      setConnectFromPoint(pt);
      setConnectWaypoints([]);
      notify(
        `Đã nối ${connectFromPoint.name} → ${pt.name} (${formatDistance(len)}) — tiếp từ ${pt.name} hoặc Ngắt chuỗi`
      );
    },
    [
      connectFromPoint,
      connectWaypoints,
      handleSelectPipeLink,
      notify,
      persistProjectUpdate,
      pushHistorySnapshot,
    ]
  );

  const handleSelectActivePoint = useCallback(
    (pt: SurveyPoint) => {
      if (connectPipeActive) {
        handleConnectNodeTap(pt);
        return;
      }
      if (copyPipeStyleActive) {
        notify('Đang sao chép thuộc tính ống — chạm trực tiếp vào thân đoạn ống trên bản đồ.');
        return;
      }
      setHighlightedPointId(null);
      setEditingSegment(null);
      if (isViewMode) {
        setEditingPoint(null);
        setViewingPoint({ point: pt, routeId: effectiveRouteId });
      } else {
        setViewingPoint(null);
        setEditingPoint(pt);
      }
    },
    [connectPipeActive, copyPipeStyleActive, effectiveRouteId, handleConnectNodeTap, isViewMode, notify]
  );

  const handleSelectRoutePoint = useCallback(
    (routeId: 'main' | string, pt: SurveyPoint) => {
      if (connectPipeActive) {
        handleConnectNodeTap(pt);
        return;
      }
      if (copyPipeStyleActive) {
        notify('Đang sao chép thuộc tính ống — chạm trực tiếp vào thân đoạn ống trên bản đồ.');
        return;
      }
      setHighlightedPointId(null);
      setEditingSegment(null);
      if (isViewMode) {
        setEditingPoint(null);
        setViewingPoint({ point: pt, routeId });
      } else {
        setViewingPoint(null);
        setActiveRouteId(routeId);
        setEditingPoint(pt);
      }
    },
    [connectPipeActive, copyPipeStyleActive, handleConnectNodeTap, isViewMode, notify]
  );

  const handleSaveEditedPoint = useCallback(
    async (updated: SurveyPoint) => {
      const proj = activeProjectRef.current;
      let prevPt: SurveyPoint | undefined;
      let isStandalonePt = false;
      if (proj) {
        const inMain = proj.points.find((x) => x.id === updated.id);
        if (inMain) {
          prevPt = inMain;
        } else {
          for (const br of proj.branches || []) {
            const inBr = br.points.find((x) => x.id === updated.id);
            if (inBr) {
              prevPt = inBr;
              break;
            }
          }
          if (!prevPt) {
            const inStandalone = (proj.standalonePoints || []).find((x) => x.id === updated.id);
            if (inStandalone) {
              prevPt = inStandalone;
              isStandalonePt = true;
            }
          }
        }
      }

      updateActivePoints((pts) => pts.map((pt) => (pt.id === updated.id ? updated : pt)));

      const nameOrNodeChanged =
        !prevPt || prevPt.name !== updated.name || prevPt.nodeType !== updated.nodeType;
      const attachedPhotos = photosRef.current.filter((ph) => ph.pointId === updated.id);

      if (!proj || !nameOrNodeChanged || attachedPhotos.length === 0) {
        notify(`Đã lưu ${updated.name}`);
        return;
      }

      const prov = getProvinceById(proj.provinceId);
      const effMeridian = getEffectiveCentralMeridian(prov.centralMeridian, proj.zone);
      const newNodeLabel = getNodeMeta(updated.nodeType, nodeTypes).label;

      const updatedPhotos: GeoPhoto[] = [];
      for (const ph of attachedPhotos) {
        let nextDataUrl = ph.dataUrl;
        try {
          nextDataUrl = await reStampWatermarkedPhotoDataUrl(ph.dataUrl, {
            projectName: proj.name,
            pointName: updated.name,
            nodeLabel: newNodeLabel,
            provinceName: prov.name,
            centralMeridian: effMeridian,
            zone: proj.zone,
            northing: ph.northing,
            easting: ph.easting,
            lat: ph.lat,
            lon: ph.lon,
            isStandalone: isStandalonePt,
            note: ph.note,
            timestamp: ph.createdAt,
          });
        } catch {
          // Keep existing image bytes if canvas decode fails, still update metadata
        }
        const nextPhoto: GeoPhoto = {
          ...ph,
          pointName: updated.name,
          nodeLabel: newNodeLabel,
          dataUrl: nextDataUrl,
        };
        await savePhoto(nextPhoto);
        updatedPhotos.push(nextPhoto);
      }

      const updatedById = new Map(updatedPhotos.map((ph) => [ph.id, ph]));
      setPhotos((prev) => prev.map((ph) => updatedById.get(ph.id) || ph));
      notify(`Đã lưu ${updated.name} & cập nhật ${updatedPhotos.length} ảnh gắn cọc`);

      const token = driveToken || getDriveAccessToken();
      if (token && navigator.onLine) {
        const projSnapshot = activeProjectRef.current || proj;
        void (async () => {
          for (const nextPhoto of updatedPhotos) {
            try {
              await updateRenamedPhotoOnDrive(token, projSnapshot, nextPhoto);
            } catch {
              // Non-fatal: also synced on next full Drive backup
            }
          }
        })();
      }
    },
    [driveToken, notify, updateActivePoints]
  );

  const handleSelectSearchResult = useCallback(
    (item: SearchablePointItem) => {
      setShowSearchPanel(false);
      setCenterCoord({ lat: item.point.lat, lon: item.point.lon });
      setRecenterTrigger({
        lat: item.point.lat,
        lon: item.point.lon,
        zoom: 19,
        seq: Date.now(),
      });
      setHighlightedPointId(item.point.id);
      setEditingSegment(null);
      if (isViewMode) {
        setEditingPoint(null);
        setViewingPoint({ point: item.point, routeId: item.routeId });
      } else {
        setViewingPoint(null);
        setEditingPoint(null);
        notify(`Đã đến ${item.point.name} (${item.routeLabel})`);
      }
    },
    [isViewMode, notify]
  );

  const handleEditSearchResult = useCallback((item: SearchablePointItem) => {
    setShowSearchPanel(false);
    setCenterCoord({ lat: item.point.lat, lon: item.point.lon });
    setRecenterTrigger({
      lat: item.point.lat,
      lon: item.point.lon,
      zoom: 19,
      seq: Date.now(),
    });
    setHighlightedPointId(item.point.id);
    setActiveRouteId(item.routeId);
    setViewingPoint(null);
    setEditingSegment(null);
    setEditingPoint(item.point);
  }, []);

  const handleSelectSearchCoordinate = useCallback(
    (pin: TempCoordinatePin) => {
      setShowSearchPanel(false);
      setSelectedRefPoint(null);
      setViewingPoint(null);
      setEditingPoint(null);
      setEditingSegment(null);
      setTempCoordPin(pin);
      setTempPinCardCollapsed(false);
      setCenterCoord({ lat: pin.lat, lon: pin.lon });
      setRecenterTrigger({
        lat: pin.lat,
        lon: pin.lon,
        zoom: 19,
        seq: Date.now(),
      });
      notify(
        `Đã cắm ghim tạm tại X/N ${formatCoordVN(pin.northing, 2)} · Y/E ${formatCoordVN(pin.easting, 2)}`
      );
    },
    [notify]
  );

  const handleFocusTempPin = useCallback(() => {
    if (!tempCoordPin) return;
    setTempPinCardCollapsed(false);
    setCenterCoord({ lat: tempCoordPin.lat, lon: tempCoordPin.lon });
    setRecenterTrigger({
      lat: tempCoordPin.lat,
      lon: tempCoordPin.lon,
      zoom: 19,
      seq: Date.now(),
    });
  }, [tempCoordPin]);

  const handleSyncAllChanges = useCallback(async () => {
    if (syncingChanges || driveBusy) return;
    const proj = activeProjectRef.current;
    if (!proj) return;

    setSyncingChanges(true);
    try {
      const pointLookup = new Map<string, { point: SurveyPoint; isStandalone: boolean }>();
      for (const pt of proj.points) {
        pointLookup.set(pt.id, { point: pt, isStandalone: false });
      }
      for (const br of proj.branches || []) {
        for (const pt of br.points) {
          pointLookup.set(pt.id, { point: pt, isStandalone: false });
        }
      }
      for (const pt of proj.standalonePoints || []) {
        pointLookup.set(pt.id, { point: pt, isStandalone: true });
      }

      const prov = getProvinceById(proj.provinceId);
      const effMeridian = getEffectiveCentralMeridian(prov.centralMeridian, proj.zone);
      const currentPhotos = photosRef.current;
      const reStampedIds = new Set<string>();
      const syncedPhotos: GeoPhoto[] = [];

      for (const ph of currentPhotos) {
        const linked = pointLookup.get(ph.pointId);
        if (!linked) {
          syncedPhotos.push(ph);
          continue;
        }
        const { point: pt, isStandalone } = linked;
        const expectedNodeLabel = getNodeMeta(pt.nodeType, nodeTypes).label;
        const needsUpdate =
          ph.pointName !== pt.name ||
          ph.nodeLabel !== expectedNodeLabel ||
          Math.abs(ph.lat - pt.lat) > 1e-6 ||
          Math.abs(ph.lon - pt.lon) > 1e-6 ||
          Math.abs(ph.northing - pt.northing) > 0.05 ||
          Math.abs(ph.easting - pt.easting) > 0.05;

        if (!needsUpdate) {
          syncedPhotos.push(ph);
          continue;
        }

        let nextDataUrl = ph.dataUrl;
        try {
          nextDataUrl = await reStampWatermarkedPhotoDataUrl(ph.dataUrl, {
            projectName: proj.name,
            pointName: pt.name,
            nodeLabel: expectedNodeLabel,
            provinceName: prov.name,
            centralMeridian: effMeridian,
            zone: proj.zone,
            northing: pt.northing,
            easting: pt.easting,
            lat: pt.lat,
            lon: pt.lon,
            isStandalone,
            note: ph.note,
            timestamp: ph.createdAt,
          });
        } catch {
          // Keep existing image bytes if canvas decode fails, still update metadata
        }

        const updatedPhoto: GeoPhoto = {
          ...ph,
          pointName: pt.name,
          nodeLabel: expectedNodeLabel,
          lat: pt.lat,
          lon: pt.lon,
          northing: pt.northing,
          easting: pt.easting,
          dataUrl: nextDataUrl,
        };
        await savePhoto(updatedPhoto);
        reStampedIds.add(updatedPhoto.id);
        syncedPhotos.push(updatedPhoto);
      }

      if (reStampedIds.size > 0) {
        setPhotos(syncedPhotos);
      }

      const freshProj: SurveyProject = { ...proj, updatedAt: Date.now() };
      await saveProject(freshProj);
      setProjects((prev) => prev.map((p) => (p.id === freshProj.id ? freshProj : p)));

      const token = driveToken || getDriveAccessToken();
      if (token && navigator.onLine) {
        setDriveBusy(true);
        setDriveError(null);
        try {
          const res = await backupProjectAndPhotosToDrive(
            token,
            freshProj,
            syncedPhotos,
            (msg) => setDriveProgress(msg),
            reStampedIds.size > 0 ? reStampedIds : undefined
          );
          setDriveBackups((prev) => [
            res.summary,
            ...prev.filter((b) => b.folderId !== res.summary.folderId),
          ]);
          if (reStampedIds.size > 0) {
            notify(
              `Đã cập nhật ${reStampedIds.size} ảnh theo tên cọc mới & đồng bộ lên Google Drive`
            );
          } else if (res.uploadedPhotoCount > 0) {
            notify(
              `Đã đồng bộ dự án & cập nhật ${res.uploadedPhotoCount} ảnh lên Google Drive`
            );
          } else {
            notify('Đã cập nhật & đồng bộ toàn bộ thay đổi lên Google Drive');
          }
        } catch (err) {
          if (err instanceof DriveAuthError) {
            clearDriveAccessToken();
            clearDriveFolderCache();
            setDriveToken(null);
            notify(
              reStampedIds.size > 0
                ? `Đã cập nhật ${reStampedIds.size} ảnh cục bộ — cần đăng nhập lại để đồng bộ Drive`
                : 'Phiên Google Drive hết hạn — đăng nhập lại để đồng bộ',
              'warn'
            );
          } else {
            const msg = formatDriveErrorMessage(err);
            setDriveError(msg);
            notify(
              reStampedIds.size > 0
                ? `Đã cập nhật ${reStampedIds.size} ảnh cục bộ (Drive lỗi tạm thời)`
                : `Đã lưu máy — đồng bộ Drive lỗi: ${msg}`,
              'warn'
            );
          }
        } finally {
          setDriveBusy(false);
          setDriveProgress(null);
        }
      } else if (reStampedIds.size > 0) {
        notify(`Đã cập nhật lại ${reStampedIds.size} ảnh theo tên cọc mới (đã lưu máy)`);
      } else {
        notify('Đã lưu & đồng bộ toàn bộ thay đổi trên máy');
      }
    } finally {
      setSyncingChanges(false);
    }
  }, [driveBusy, driveToken, notify, syncingChanges]);

  const handleSelectSegment = useCallback(
    (routeId: 'main' | string, toPointId: string) => {
      if (recordingState !== 'idle') {
        notify('Kết thúc ghi GPS trước khi sửa đoạn ống.', 'warn');
        return;
      }
      const proj = activeProjectRef.current;
      if (!proj) return;
      const br = routeId === 'main' ? null : (proj.branches || []).find((b) => b.id === routeId) || null;
      const routePts = routeId === 'main' ? proj.points : br?.points || [];
      const routeLabel = routeId === 'main' ? 'Tuyến chính' : br?.name || 'Nhánh';
      const idx = routePts.findIndex((p) => p.id === toPointId);
      if (idx <= 0) return;
      const fromPoint = routePts[idx - 1];
      const toPoint = routePts[idx];

      if (copyPipeStyleActive) {
        if (!copiedPipeStyle) {
          setCopiedPipeStyle({
            sourceLabel: `${fromPoint.name} → ${toPoint.name}`,
            sourceRouteId: routeId,
            sourceToPointId: toPoint.id,
            diameter: toPoint.diameter || '',
            material: toPoint.material || '',
            surface: toPoint.surface || '',
            burialDepth: toPoint.burialDepth,
          });
          setCopyPipeAppliedCount(0);
          notify(`Đã lấy mẫu ống ${fromPoint.name} → ${toPoint.name} — chạm các ống khác để dán`);
          return;
        }
        if (copiedPipeStyle.sourceRouteId === routeId && copiedPipeStyle.sourceToPointId === toPoint.id) {
          notify('Đây đang là ống mẫu — chạm ống khác để dán hoặc bấm Đổi mẫu.');
          return;
        }
        if (
          !copyPipeFields.diameter &&
          !copyPipeFields.material &&
          !copyPipeFields.surface &&
          !copyPipeFields.burialDepth
        ) {
          notify('Hãy tích chọn ít nhất 1 thuộc tính cần sao chép.', 'warn');
          return;
        }
        pushHistorySnapshot(proj, activeRouteIdRef.current);
        const now = Date.now();
        persistProjectUpdate((p) => {
          const patchTarget = (pt: SurveyPoint) =>
            pt.id === toPoint.id
              ? {
                  ...pt,
                  diameter: copyPipeFields.diameter ? copiedPipeStyle.diameter : pt.diameter,
                  material: copyPipeFields.material ? copiedPipeStyle.material : pt.material,
                  surface: copyPipeFields.surface ? copiedPipeStyle.surface : pt.surface,
                  burialDepth: copyPipeFields.burialDepth
                    ? copiedPipeStyle.burialDepth
                    : pt.burialDepth,
                }
              : pt;
          if (routeId === 'main') {
            return { ...p, points: p.points.map(patchTarget), updatedAt: now };
          }
          return {
            ...p,
            branches: (p.branches || []).map((b) =>
              b.id === routeId ? { ...b, points: b.points.map(patchTarget) } : b
            ),
            updatedAt: now,
          };
        });
        setCopyPipeAppliedCount((c) => c + 1);
        notify(`Đã dán thuộc tính cho ống ${fromPoint.name} → ${toPoint.name}`);
        return;
      }

      if (insertModeActive) {
        setInsertSelection({ routeId, insertIndex: idx });
        notify(`Đã chọn đoạn ${fromPoint.name} → ${toPoint.name} — đặt tâm ngắm rồi bấm Chèn cọc`);
        return;
      }

      if (connectPipeActive) {
        notify('Chạm 2 nút trên bản đồ để nối ống (hoặc bấm Xong để sửa đoạn ống).');
        return;
      }

      const lengthMeters = planarDistance(fromPoint, toPoint);
      setEditingPoint(null);
      setViewingPoint(null);
      setRepositioningPoint(null);
      setEditingSegment({
        routeId,
        routeLabel,
        fromPoint,
        toPoint,
        lengthMeters,
        pipeKey: buildSegmentPipeKey(routeId, toPoint.id),
      });
    },
    [
      connectPipeActive,
      copiedPipeStyle,
      copyPipeFields,
      copyPipeStyleActive,
      insertModeActive,
      notify,
      persistProjectUpdate,
      pushHistorySnapshot,
      recordingState,
    ]
  );

  const handleSaveSegment = useCallback(
    (attrs: PipeAttributes, applyToWholeRoute: boolean) => {
      if (!editingSegment) return;
      const proj = activeProjectRef.current;
      if (!proj) return;
      pushHistorySnapshot(proj, activeRouteIdRef.current);

      if (editingSegment.linkId) {
        const targetLinkId = editingSegment.linkId;
        const now = Date.now();
        persistProjectUpdate((p) => ({
          ...p,
          pipeLinks: (p.pipeLinks || []).map((lk) =>
            lk.id === targetLinkId
              ? {
                  ...lk,
                  diameter: attrs.diameter,
                  material: attrs.material,
                  surface: attrs.surface,
                  burialDepth: attrs.burialDepth,
                  updatedAt: now,
                }
              : lk
          ),
          updatedAt: now,
        }));
        const spec = [attrs.diameter, attrs.material].filter(Boolean).join(' ');
        notify(
          spec
            ? `Ống nối ${editingSegment.fromPoint.name}→${editingSegment.toPoint.name}: ${spec}`
            : `Đã lưu ống nối ${editingSegment.fromPoint.name}→${editingSegment.toPoint.name}`
        );
        return;
      }

      const updatePts = (pts: SurveyPoint[]) =>
        pts.map((pt, idx) => {
          if (applyToWholeRoute) {
            if (idx === 0) return pt;
            return {
              ...pt,
              diameter: attrs.diameter,
              material: attrs.material,
              surface: attrs.surface,
              burialDepth: attrs.burialDepth,
            };
          }
          if (pt.id === editingSegment.toPoint.id) {
            return {
              ...pt,
              diameter: attrs.diameter,
              material: attrs.material,
              surface: attrs.surface,
              burialDepth: attrs.burialDepth,
            };
          }
          return pt;
        });

      persistProjectUpdate((p) => {
        if (editingSegment.routeId === 'main') {
          return { ...p, points: updatePts(p.points), updatedAt: Date.now() };
        }
        return {
          ...p,
          branches: (p.branches || []).map((b) =>
            b.id === editingSegment.routeId
              ? { ...b, points: updatePts(b.points), updatedAt: Date.now() }
              : b
          ),
          updatedAt: Date.now(),
        };
      });

      const spec = [attrs.diameter, attrs.material].filter(Boolean).join(' ');
      if (applyToWholeRoute) {
        notify(
          spec
            ? `Đã gán ${spec} cho toàn bộ ${editingSegment.routeLabel}`
            : `Đã cập nhật toàn bộ đoạn ống (${editingSegment.routeLabel})`
        );
      } else {
        notify(
          spec
            ? `Đoạn ${editingSegment.fromPoint.name}→${editingSegment.toPoint.name}: ${spec}`
            : `Đã lưu đoạn ${editingSegment.fromPoint.name}→${editingSegment.toPoint.name}`
        );
      }
    },
    [editingSegment, notify, persistProjectUpdate, pushHistorySnapshot]
  );

  const handleDeletePipeLink = useCallback(
    async (linkId: string) => {
      const proj = activeProjectRef.current;
      if (!proj) return;
      pushHistorySnapshot(proj, activeRouteIdRef.current);
      persistProjectUpdate((p) => ({
        ...p,
        pipeLinks: (p.pipeLinks || []).filter((lk) => lk.id !== linkId),
        updatedAt: Date.now(),
      }));
      const targetKey = buildLinkPipeKey(linkId);
      const orphanMedia = pipeMedia.filter((m) => m.pipeKey === targetKey);
      if (orphanMedia.length > 0) {
        await Promise.all(orphanMedia.map((m) => deletePipeMediaById(m.id)));
        setPipeMedia((prev) => prev.filter((m) => m.pipeKey !== targetKey));
      }
      setEditingSegment((prev) => (prev?.linkId === linkId ? null : prev));
      setEditingBendsLinkId((prev) => (prev === linkId ? null : prev));
      setLastCreatedLinkId((prev) => (prev === linkId ? null : prev));
      notify('Đã xóa ống nối');
    },
    [notify, persistProjectUpdate, pipeMedia, pushHistorySnapshot]
  );

  const editingBendsResolved = useMemo(() => {
    if (!editingBendsLinkId || !activeProject) return null;
    const link = (activeProject.pipeLinks || []).find((lk) => lk.id === editingBendsLinkId);
    if (!link) return null;
    const allPtsMap = buildAllPointsMap(activeProject);
    const fromPoint = allPtsMap.get(link.fromPointId);
    const toPoint = allPtsMap.get(link.toPointId);
    if (!fromPoint || !toPoint) return null;
    const waypoints = link.waypoints || [];
    const lengthMeters = computePipeLinkLength(fromPoint, toPoint, waypoints);
    return { link, fromPoint, toPoint, waypoints, lengthMeters };
  }, [activeProject, editingBendsLinkId]);

  const usedPipeDiameters = useMemo(() => {
    if (!activeProject) return [];
    const allPtsMap = buildAllPointsMap(activeProject);
    const agg = new Map<string, { count: number; totalMeters: number }>();

    for (const lk of activeProject.pipeLinks || []) {
      const d = (lk.diameter || '').trim();
      if (!d) continue;
      const fromPt = allPtsMap.get(lk.fromPointId);
      const toPt = allPtsMap.get(lk.toPointId);
      const len = fromPt && toPt ? computePipeLinkLength(fromPt, toPt, lk.waypoints) : 0;
      const prev = agg.get(d) || { count: 0, totalMeters: 0 };
      agg.set(d, { count: prev.count + 1, totalMeters: prev.totalMeters + len });
    }

    if (!activeProject.unifiedGraph) {
      const scanPts = (pts: SurveyPoint[]) => {
        for (let i = 1; i < pts.length; i++) {
          const d = (pts[i].diameter || '').trim();
          if (!d) continue;
          const len = planarDistance(pts[i - 1], pts[i]);
          const prev = agg.get(d) || { count: 0, totalMeters: 0 };
          agg.set(d, { count: prev.count + 1, totalMeters: prev.totalMeters + len });
        }
      };
      scanPts(activeProject.points);
      for (const br of activeProject.branches || []) scanPts(br.points);
    }

    return PIPE_DIAMETER_META_LIST.filter((m) => agg.has(m.diameter)).map((m) => {
      const stat = agg.get(m.diameter)!;
      return {
        ...m,
        count: stat.count,
        totalMeters: stat.totalMeters,
      };
    });
  }, [activeProject]);

  const handleStartEditPipeBends = useCallback(
    (linkId: string) => {
      const proj = activeProjectRef.current;
      if (!proj) return;
      const link = (proj.pipeLinks || []).find((lk) => lk.id === linkId);
      if (!link) return;
      const allPtsMap = buildAllPointsMap(proj);
      const fromPt = allPtsMap.get(link.fromPointId);
      const toPt = allPtsMap.get(link.toPointId);
      if (!fromPt || !toPt) return;

      setEditingSegment(null);
      setEditingPoint(null);
      setViewingPoint(null);
      setRepositioningPoint(null);
      setConnectPipeActive(false);
      setConnectFromPoint(null);
      setConnectWaypoints([]);
      setRulerActive(false);
      setInsertModeActive(false);
      setCopyPipeStyleActive(false);
      setEditingBendsLinkId(linkId);
      setSelectedBendIndex(null);

      const mid = getPipeLinkMidpoint(fromPt, toPt, link.waypoints);
      setRecenterTrigger({ lat: mid.lat, lon: mid.lon, seq: Date.now() });
      notify(
        `Chỉnh điểm uốn ống ${fromPt.name} → ${toPt.name} — chạm U1, U2 để dời/xóa hoặc thêm tại tâm ngắm`
      );
    },
    [notify]
  );

  const handleInsertBendAtCrosshair = useCallback(() => {
    if (!editingBendsResolved) return;
    const proj = activeProjectRef.current;
    if (!proj) return;
    const { link, fromPoint, toPoint, waypoints } = editingBendsResolved;
    pushHistorySnapshot(proj, activeRouteIdRef.current);

    const vn = wgs84ToVN2000(
      centerCoord.lat,
      centerCoord.lon,
      activeProvince.centralMeridian,
      activeZone
    );
    const newVertex: PipeBendVertex = {
      lat: centerCoord.lat,
      lon: centerCoord.lon,
      northing: vn.northing,
      easting: vn.easting,
    };
    const closest = findClosestSubSegmentOnLink(
      fromPoint,
      toPoint,
      waypoints,
      centerCoord.lat,
      centerCoord.lon
    );
    const insertIdx = Math.max(0, Math.min(waypoints.length, closest.splitWaypointIndex));
    const nextWaypoints = [
      ...waypoints.slice(0, insertIdx),
      newVertex,
      ...waypoints.slice(insertIdx),
    ];

    persistProjectUpdate((p) => ({
      ...p,
      pipeLinks: (p.pipeLinks || []).map((lk) =>
        lk.id === link.id ? { ...lk, waypoints: nextWaypoints, updatedAt: Date.now() } : lk
      ),
      updatedAt: Date.now(),
    }));
    setSelectedBendIndex(insertIdx);
    const nextLen = computePipeLinkLength(fromPoint, toPoint, nextWaypoints);
    notify(`Đã thêm điểm uốn U${insertIdx + 1} · chiều dài ${formatDistance(nextLen)}`);
  }, [
    activeProvince.centralMeridian,
    activeZone,
    centerCoord.lat,
    centerCoord.lon,
    editingBendsResolved,
    notify,
    persistProjectUpdate,
    pushHistorySnapshot,
  ]);

  const handleMoveSelectedBendToCrosshair = useCallback(() => {
    if (!editingBendsResolved || selectedBendIndex === null) return;
    const proj = activeProjectRef.current;
    if (!proj) return;
    const { link, fromPoint, toPoint, waypoints } = editingBendsResolved;
    if (selectedBendIndex < 0 || selectedBendIndex >= waypoints.length) return;
    pushHistorySnapshot(proj, activeRouteIdRef.current);

    const vn = wgs84ToVN2000(
      centerCoord.lat,
      centerCoord.lon,
      activeProvince.centralMeridian,
      activeZone
    );
    const nextWaypoints = waypoints.map((wp, idx) =>
      idx === selectedBendIndex
        ? {
            lat: centerCoord.lat,
            lon: centerCoord.lon,
            northing: vn.northing,
            easting: vn.easting,
          }
        : wp
    );

    persistProjectUpdate((p) => ({
      ...p,
      pipeLinks: (p.pipeLinks || []).map((lk) =>
        lk.id === link.id ? { ...lk, waypoints: nextWaypoints, updatedAt: Date.now() } : lk
      ),
      updatedAt: Date.now(),
    }));
    const nextLen = computePipeLinkLength(fromPoint, toPoint, nextWaypoints);
    notify(`Đã dời U${selectedBendIndex + 1} · chiều dài ${formatDistance(nextLen)}`);
  }, [
    activeProvince.centralMeridian,
    activeZone,
    centerCoord.lat,
    centerCoord.lon,
    editingBendsResolved,
    notify,
    persistProjectUpdate,
    pushHistorySnapshot,
    selectedBendIndex,
  ]);

  const handleDeleteSelectedBend = useCallback(() => {
    if (!editingBendsResolved || selectedBendIndex === null) return;
    const proj = activeProjectRef.current;
    if (!proj) return;
    const { link, fromPoint, toPoint, waypoints } = editingBendsResolved;
    if (selectedBendIndex < 0 || selectedBendIndex >= waypoints.length) return;
    pushHistorySnapshot(proj, activeRouteIdRef.current);

    const nextWaypoints = waypoints.filter((_, idx) => idx !== selectedBendIndex);
    persistProjectUpdate((p) => ({
      ...p,
      pipeLinks: (p.pipeLinks || []).map((lk) =>
        lk.id === link.id
          ? {
              ...lk,
              waypoints: nextWaypoints.length > 0 ? nextWaypoints : undefined,
              updatedAt: Date.now(),
            }
          : lk
      ),
      updatedAt: Date.now(),
    }));
    const deletedNum = selectedBendIndex + 1;
    setSelectedBendIndex(null);
    const nextLen = computePipeLinkLength(fromPoint, toPoint, nextWaypoints);
    notify(`Đã xóa U${deletedNum} · chiều dài ${formatDistance(nextLen)}`);
  }, [editingBendsResolved, notify, persistProjectUpdate, pushHistorySnapshot, selectedBendIndex]);

  const handleExitEditPipeBends = useCallback(() => {
    setEditingBendsLinkId(null);
    setSelectedBendIndex(null);
  }, []);

  const handleAddPipeMedia = useCallback(
    async (files: FileList) => {
      const proj = activeProjectRef.current;
      if (!proj || !editingSegment) return;
      const list = Array.from(files);
      if (list.length === 0) return;

      const pipeLabel = `${editingSegment.fromPoint.name} → ${editingSegment.toPoint.name}`;
      const added: PipeMediaItem[] = [];
      let lastError: string | null = null;

      for (const file of list) {
        try {
          const item = await createPipeMediaItemFromFile({
            file,
            projectId: proj.id,
            pipeKey: editingSegment.pipeKey,
            pipeLabel,
          });
          await savePipeMedia(item);
          added.push(item);
        } catch (err) {
          lastError = err instanceof Error ? err.message : 'Không thể đọc tệp ảnh/video.';
        }
      }

      if (added.length > 0) {
        setPipeMedia((prev) => [...added, ...prev]);
        persistProjectUpdate((p) => ({ ...p, updatedAt: Date.now() }));
        notify(`Đã gắn ${added.length} ảnh/video vào ống ${pipeLabel}`);
      }
      if (lastError) {
        notify(lastError, 'warn');
      }
    },
    [editingSegment, notify, persistProjectUpdate]
  );

  const handleDeletePipeMedia = useCallback(
    async (mediaId: string) => {
      await deletePipeMediaById(mediaId);
      setPipeMedia((prev) => prev.filter((m) => m.id !== mediaId));
      persistProjectUpdate((p) => ({ ...p, updatedAt: Date.now() }));
      notify('Đã xóa ảnh/video ống');
    },
    [notify, persistProjectUpdate]
  );

  const handleFinishBranch = useCallback(() => {
    if (recordingState !== 'idle') {
      stopTrackingLoops();
      setRecordingState('idle');
    }
    setActiveRouteId('main');
    notify('Đã kết thúc nhánh — quay lại tuyến chính');
  }, [notify, recordingState, stopTrackingLoops]);

  const handleToggleViewMode = useCallback(
    (nextView: boolean) => {
      if (nextView && recordingState !== 'idle') {
        notify('Kết thúc ghi GPS trước khi chuyển sang Xem.', 'warn');
        return;
      }
      if (!nextView) {
        setViewingPoint(null);
      }
      setIsViewMode(nextView);
    },
    [notify, recordingState]
  );

  const handleAddReferenceLayer = useCallback(
    (layer: ReferenceLayer) => {
      persistProjectUpdate((p) => ({
        ...p,
        referenceLayers: [...(p.referenceLayers || []), layer],
        updatedAt: Date.now(),
      }));
      const midLat = (layer.bounds.north + layer.bounds.south) / 2;
      const midLon = (layer.bounds.east + layer.bounds.west) / 2;
      setRecenterTrigger({ lat: midLat, lon: midLon, zoom: 16, seq: Date.now() });
    },
    [persistProjectUpdate]
  );

  const handleToggleReferenceLayer = useCallback(
    (layerId: string) => {
      persistProjectUpdate((p) => ({
        ...p,
        referenceLayers: (p.referenceLayers || []).map((l) =>
          l.id === layerId ? { ...l, visible: !l.visible } : l
        ),
        updatedAt: Date.now(),
      }));
    },
    [persistProjectUpdate]
  );

  const handleToggleAllReferenceLayers = useCallback(() => {
    const layers = activeProject?.referenceLayers || [];
    if (layers.length === 0) {
      setShowRefLayersPopover(true);
      setShowDiameterLegend(false);
      notify('Chưa có lớp DXF / KMZ / KML — chọn tệp để nạp');
      return;
    }
    const anyVisible = layers.some((l) => l.visible);
    const nextVisible = !anyVisible;
    persistProjectUpdate((p) => ({
      ...p,
      referenceLayers: (p.referenceLayers || []).map((l) => ({ ...l, visible: nextVisible })),
      updatedAt: Date.now(),
    }));
    if (!nextVisible) {
      setSelectedRefPoint(null);
    }
    notify(nextVisible ? 'Đã hiện lại tất cả lớp DXF / KMZ / KML' : 'Đã ẩn tất cả lớp DXF / KMZ / KML');
  }, [activeProject?.referenceLayers, notify, persistProjectUpdate]);

  const handleUpdateReferenceLayer = useCallback(
    (layerId: string, patch: Partial<ReferenceLayer>) => {
      persistProjectUpdate((p) => ({
        ...p,
        referenceLayers: (p.referenceLayers || []).map((l) =>
          l.id === layerId ? { ...l, ...patch } : l
        ),
        updatedAt: Date.now(),
      }));
    },
    [persistProjectUpdate]
  );

  const handleDeleteReferenceLayer = useCallback(
    (layerId: string) => {
      persistProjectUpdate((p) => ({
        ...p,
        referenceLayers: (p.referenceLayers || []).filter((l) => l.id !== layerId),
        updatedAt: Date.now(),
      }));
      setSelectedRefPoint(null);
      setEditingDxfLayersId((prev) => (prev === layerId ? null : prev));
      notify('Đã xóa lớp tham chiếu');
    },
    [notify, persistProjectUpdate]
  );

  const handleFocusReferenceLayer = useCallback((layer: ReferenceLayer) => {
    const midLat = (layer.bounds.north + layer.bounds.south) / 2;
    const midLon = (layer.bounds.east + layer.bounds.west) / 2;
    setRecenterTrigger({ lat: midLat, lon: midLon, zoom: 16, seq: Date.now() });
    setShowProjectsModal(false);
  }, []);

  const handleQuickDxfFileChange = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      try {
        const lower = file.name.toLowerCase();
        if (lower.endsWith('.dxf')) {
          const text = await file.text();
          const parsed = parseDxfText(text, file.name);
          setQuickDxfDoc(parsed);
          setShowRefLayersPopover(false);
          return;
        }
        const existingCount = activeProjectRef.current?.referenceLayers?.length || 0;
        const layer = await parseReferenceLayerFile(file, existingCount);
        handleAddReferenceLayer(layer);
        setShowRefLayersPopover(false);
        notify(
          `Đã nhập lớp ${layer.format.toUpperCase()} "${layer.name}" (${layer.features.length} đối tượng).`
        );
      } catch (err) {
        notify(
          err instanceof Error ? err.message : 'Không đọc được tệp DXF / KMZ / KML / GeoJSON.',
          'warn'
        );
      }
    },
    [handleAddReferenceLayer, notify]
  );

  const handleSelectReferencePoint = useCallback(
    (target: { lat: number; lon: number; label: string; layerName?: string }) => {
      if (
        repositioningPoint ||
        connectPipeActive ||
        rulerActive ||
        insertModeActive ||
        copyPipeStyleActive ||
        editingBendsLinkId
      ) {
        return;
      }
      setSelectedRefPoint(target);
    },
    [
      connectPipeActive,
      copyPipeStyleActive,
      editingBendsLinkId,
      insertModeActive,
      repositioningPoint,
      rulerActive,
    ]
  );

  const handleToggleDriveAutoUpload = useCallback((enabled: boolean) => {
    setDriveAutoUploadPhotos(enabled);
    try {
      localStorage.setItem('thuylo_drive_auto_photo', enabled ? '1' : '0');
    } catch {
      // ignore
    }
  }, []);

  const refreshDriveList = useCallback(async (token: string) => {
    setDriveBusy(true);
    setDriveError(null);
    setDriveProgress('Đang tải danh sách Google Drive...');
    try {
      const res = await listDriveBackups(token);
      setDriveRootLink(res.rootFolderLink || null);
      setDriveBackups(res.backups);
    } catch (err) {
      if (err instanceof DriveAuthError) {
        clearDriveAccessToken();
        setDriveToken(null);
      }
      const msg = formatDriveErrorMessage(err);
      setDriveError(msg);
      notify(msg, 'warn');
    } finally {
      setDriveBusy(false);
      setDriveProgress(null);
    }
  }, [notify]);

  useEffect(() => {
    let active = true;

    // Never leave iOS Safari stuck on the auth-checking spinner if Firebase Auth init stalls
    const readyTimer = window.setTimeout(() => {
      if (active) setAuthReady(true);
    }, 3500);

    // Check if returning from iOS Google OAuth redirect sign-in
    void consumeGoogleRedirectResult().then((res) => {
      if (!active || !res) return;
      setCloudUser(res.user);
      setAuthReady(true);
      setOfflineBypassAuth(false);
      if (res.accessToken) {
        setDriveToken(res.accessToken);
        setSessionEntered(true);
        notify(`Đã đăng nhập ${res.user.email || 'Google'} — sẵn sàng lưu lên Google Drive`);
        void refreshDriveList(res.accessToken);
      }
    });

    const unsub = onAuthStateChanged(auth, (user) => {
      window.clearTimeout(readyTimer);
      setCloudUser(user);
      setAuthReady(true);
      if (isGoogleSigningIn()) return;
      if (user) {
        const memToken = getDriveAccessToken();
        setDriveToken(memToken);
        if (memToken) {
          setSessionEntered(true);
          void refreshDriveList(memToken);
        }
      } else {
        setSessionEntered(false);
        clearDriveAccessToken();
        clearDriveFolderCache();
        setDriveToken(null);
        setDriveRootLink(null);
        setDriveBackups([]);
        setDriveError(null);
        setAuthError(null);
      }
    });
    return () => {
      active = false;
      window.clearTimeout(readyTimer);
      unsub();
    };
  }, [notify, refreshDriveList]);

  const handleCloudSignIn = useCallback(async () => {
    setAuthBusy(true);
    setAuthError(null);
    setDriveError(null);
    try {
      const res = await signInWithGoogle();
      if (res.redirected) {
        notify('Đang chuyển sang trang đăng nhập Google...');
        return;
      }
      if (!res.user) return;
      setCloudUser(res.user);
      setAuthReady(true);
      setOfflineBypassAuth(false);
      clearDriveFolderCache();
      setDriveRootLink(null);
      setDriveBackups([]);
      if (res.accessToken) {
        setDriveToken(res.accessToken);
        setSessionEntered(true);
        notify(`Đã đăng nhập ${res.user.email || 'Google'} — sẵn sàng lưu lên Google Drive`);
        void refreshDriveList(res.accessToken);
      } else {
        setDriveToken(null);
        setSessionEntered(false);
        const msg =
          'Không nhận được quyền Google Drive. Vui lòng đăng nhập lại và tích chọn cấp quyền Google Drive.';
        setAuthError(msg);
        notify(msg, 'warn');
      }
    } catch (err) {
      const msg = formatCloudErrorMessage(err);
      setAuthError(msg);
      notify(msg, 'error');
    } finally {
      setAuthBusy(false);
    }
  }, [notify, refreshDriveList]);

  const handleCloudSignOut = useCallback(async () => {
    try {
      await signOutFirebase();
      clearDriveFolderCache();
      setSessionEntered(false);
      setDriveToken(null);
      setDriveRootLink(null);
      setDriveBackups([]);
      setDriveError(null);
      setAuthError(null);
      setOfflineBypassAuth(false);
      setShowProjectsModal(false);
      notify('Đã đăng xuất tài khoản Google');
    } catch (err) {
      setAuthError(formatCloudErrorMessage(err));
    }
  }, [notify]);

  // Acquire a valid Drive access token automatically if the 60-min in-memory token expired mid-session
  const ensureActiveDriveToken = useCallback(async (): Promise<string | null> => {
    const existing = driveToken || getDriveAccessToken();
    if (existing) return existing;
    const res = await signInWithGoogle();
    if (res.redirected) return null;
    if (res.user) setCloudUser(res.user);
    if (res.accessToken) {
      setDriveToken(res.accessToken);
      setSessionEntered(true);
      return res.accessToken;
    }
    throw new DriveAuthError(
      'Phiên Google Drive đã hết hạn. Vui lòng chọn lại tài khoản và cho phép quyền Drive.',
      401
    );
  }, [driveToken]);

  const handleRefreshDrive = useCallback(async () => {
    try {
      const token = await ensureActiveDriveToken();
      if (!token) return;
      await refreshDriveList(token);
    } catch (err) {
      const msg = formatDriveErrorMessage(err);
      setDriveError(msg);
      notify(msg, 'warn');
    }
  }, [ensureActiveDriveToken, notify, refreshDriveList]);

  const handleBackupActiveToDrive = useCallback(async () => {
    if (!activeProjectRef.current) return;
    setDriveBusy(true);
    setDriveError(null);
    setDriveProgress('Đang chuẩn bị sao lưu...');
    try {
      const token = await ensureActiveDriveToken();
      if (!token) return;
      const proj = activeProjectRef.current;
      const projPhotos = await loadPhotosByProject(proj.id);
      const res = await backupProjectAndPhotosToDrive(
        token,
        proj,
        projPhotos,
        (msg) => setDriveProgress(msg)
      );
      setDriveBackups((prev) => {
        const filtered = prev.filter((b) => b.folderId !== res.summary.folderId);
        return [res.summary, ...filtered];
      });
      const photoMsg =
        res.uploadedPhotoCount > 0
          ? `tải mới ${res.uploadedPhotoCount} ảnh`
          : projPhotos.length > 0
            ? `đủ ${projPhotos.length} ảnh`
            : 'không có ảnh';
      notify(`Đã sao lưu "${proj.name}" lên Google Drive (${photoMsg})`);
      void refreshDriveList(token);
    } catch (err) {
      if (err instanceof DriveAuthError) {
        clearDriveAccessToken();
        setDriveToken(null);
      }
      const msg = formatDriveErrorMessage(err);
      setDriveError(msg);
      notify(msg, 'error');
    } finally {
      setDriveBusy(false);
      setDriveProgress(null);
    }
  }, [ensureActiveDriveToken, notify, refreshDriveList]);

  const handleRestoreFromDrive = useCallback(
    async (backup: DriveBackupSummary) => {
      setDriveBusy(true);
      setDriveError(null);
      setDriveProgress('Đang tải dự án từ Google Drive...');
      try {
        const token = await ensureActiveDriveToken();
        if (!token) return;
        const {
          project: rawRestoredProj,
          photos: rawRestoredPhotos,
          nodeTypes: restoredNodeTypes,
        } = await restoreProjectAndPhotosFromDrive(token, backup, (msg) =>
          setDriveProgress(msg)
        );
        const existingMedia = await loadPipeMediaByProject(rawRestoredProj.id).catch(() => []);
        const migrated = migrateProjectToUnifiedGraph(
          rawRestoredProj,
          existingMedia,
          rawRestoredPhotos
        );
        const restoredProj = migrated.project;
        const restoredPhotos = migrated.photos;
        applyEmbeddedNodeTypes(restoredNodeTypes);
        await replaceProjectAndPhotos(restoredProj, restoredPhotos);
        if (migrated.migrated && migrated.pipeMedia.length > 0) {
          await Promise.all(migrated.pipeMedia.map((m) => savePipeMedia(m).catch(() => {})));
        }
        setProjects((prev) => {
          const exists = prev.some((p) => p.id === restoredProj.id);
          const next = exists
            ? prev.map((p) => (p.id === restoredProj.id ? restoredProj : p))
            : [restoredProj, ...prev];
          return next.sort((a, b) => b.updatedAt - a.updatedAt);
        });
        setIsMapLocked(false);
        setActiveProjectId(restoredProj.id);
        setActiveRouteId('main');
        setPhotos(restoredPhotos);
        setPipeMedia(migrated.pipeMedia);
        setFitTrigger((c) => c + 1);
        setShowProjectsModal(false);
        notify(`Đã tải "${restoredProj.name}" (${restoredPhotos.length} ảnh) từ Google Drive`);
      } catch (err) {
        if (err instanceof DriveAuthError) {
          clearDriveAccessToken();
          setDriveToken(null);
        }
        const msg = formatDriveErrorMessage(err);
        setDriveError(msg);
        notify(msg, 'error');
      } finally {
        setDriveBusy(false);
        setDriveProgress(null);
      }
    },
    [applyEmbeddedNodeTypes, ensureActiveDriveToken, notify]
  );

  const handleDeleteDriveBackup = useCallback(
    async (backup: DriveBackupSummary) => {
      setDriveBusy(true);
      setDriveError(null);
      setDriveProgress('Đang xóa thư mục trên Google Drive...');
      try {
        const token = await ensureActiveDriveToken();
        if (!token) return;
        await deleteDriveBackupFolder(token, backup.folderId);
        clearDriveFolderCache();
        setDriveBackups((prev) => prev.filter((b) => b.folderId !== backup.folderId));
        notify(`Đã xóa thư mục "${backup.name}" trên Google Drive`);
      } catch (err) {
        if (err instanceof DriveAuthError) {
          clearDriveAccessToken();
          setDriveToken(null);
        }
        const msg = formatDriveErrorMessage(err);
        setDriveError(msg);
        notify(msg, 'error');
      } finally {
        setDriveBusy(false);
        setDriveProgress(null);
      }
    },
    [ensureActiveDriveToken, notify]
  );

  const handleCreateProject = async (name: string, notes: string) => {
    const proj = createEmptyProject(name, activeProvince.id, activeZone, notes);
    await saveProject(proj);
    setProjects((prev) => [proj, ...prev]);
    setActiveProjectId(proj.id);
    notify(`Đã tạo "${name}"`);
  };

  const handleLoadSampleProject = async () => {
    const { project: sample, photos: samplePhotos } = createSampleDemoBundle();
    await saveProject(sample);
    await Promise.all(samplePhotos.map((ph) => savePhoto(ph)));
    setProjects((prev) => [sample, ...prev]);
    setIsMapLocked(false);
    setActiveProjectId(sample.id);
    setActiveRouteId('main');
    setPhotos(samplePhotos);
    setIsViewMode(false);
    setFitTrigger((c) => c + 1);
    notify('Đã tải dữ liệu mẫu đầy đủ tính năng (Phan Thiết)');
  };

  const handleDeleteProject = async (id: string) => {
    await deleteProjectById(id);
    const remaining = projects.filter((p) => p.id !== id);
    if (remaining.length === 0) {
      const empty = createEmptyProject('Tuyến khảo sát mới', activeProvince.id, activeZone);
      empty.branches = [];
      empty.referenceLayers = [];
      await saveProject(empty);
      setProjects([empty]);
      setActiveProjectId(empty.id);
      setActiveRouteId('main');
      setPhotos([]);
      setPipeMedia([]);
    } else {
      setProjects(remaining);
      if (activeProjectId === id) {
        setActiveProjectId(remaining[0].id);
        setActiveRouteId('main');
      }
    }
    notify('Đã xóa dự án');
  };

  const handleSavePhoto = async (photo: GeoPhoto) => {
    await savePhoto(photo);
    setPhotos((prev) => [photo, ...prev]);
    persistProjectUpdate((p) => ({ ...p, updatedAt: Date.now() }));

    const currentProject = activeProjectRef.current;
    if (driveToken && driveAutoUploadPhotos && currentProject) {
      notify('Đã lưu ảnh — đang tự tải lên Google Drive...');
      void uploadSinglePhotoToDrive(driveToken, currentProject, photo)
        .then(() => {
          notify(`Đã tự động lưu ảnh ${photo.pointName} lên Google Drive`);
          void listDriveBackups(driveToken)
            .then((res) => {
              setDriveRootLink(res.rootFolderLink || null);
              setDriveBackups(res.backups);
            })
            .catch(() => {});
        })
        .catch((err) => {
          if (err instanceof DriveAuthError) {
            clearDriveAccessToken();
            setDriveToken(null);
          }
          notify('Đã lưu ảnh trên máy (chưa tải lên Drive — kết nối lại để đồng bộ)', 'warn');
        });
    } else {
      notify('Đã lưu ảnh dấu tọa độ');
    }
  };

  const handleDeletePhoto = async (photoId: string) => {
    await deletePhotoById(photoId);
    setPhotos((prev) => prev.filter((p) => p.id !== photoId));
    persistProjectUpdate((p) => ({ ...p, updatedAt: Date.now() }));
    notify('Đã xóa ảnh');
  };

  const handleImportPackage = async (
    data: ImportedPackageData,
    strategy: 'overwrite' | 'merge' | 'copy'
  ) => {
    applyEmbeddedNodeTypes(data.nodeTypes);
    const normalizedImport = migrateProjectToUnifiedGraph(
      data.project,
      data.pipeMedia || [],
      data.photos
    );
    const importedProject = normalizedImport.project;
    const importedPhotos = normalizedImport.photos;
    const importedMedia = normalizedImport.pipeMedia;

    if (strategy === 'copy') {
      const now = Date.now();
      const newProjId = `proj_${now}_${Math.random().toString(36).slice(2, 6)}`;
      const clonedProj: SurveyProject = {
        ...importedProject,
        id: newProjId,
        name: `${importedProject.name} (Bản sao)`,
        createdAt: now,
        updatedAt: now,
      };
      const clonedPhotos: GeoPhoto[] = importedPhotos.map((ph, idx) => ({
        ...ph,
        id: `photo_${now}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
        projectId: newProjId,
      }));
      const clonedPipeMedia: PipeMediaItem[] = importedMedia.map((m, idx) => ({
        ...m,
        id: `pmedia_${now}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
        projectId: newProjId,
      }));
      await replaceProjectAndPhotos(clonedProj, clonedPhotos);
      await Promise.all(clonedPipeMedia.map((m) => savePipeMedia(m)));
      setProjects((prev) => [clonedProj, ...prev]);
      setActiveProjectId(clonedProj.id);
      setPhotos(clonedPhotos);
      setPipeMedia(clonedPipeMedia);
      setFitTrigger((c) => c + 1);
      notify(`Đã tạo bản sao (${clonedProj.points.length} nút, ${clonedPhotos.length} ảnh).`);
      return;
    }

    if (strategy === 'merge') {
      const existingProj = projects.find((p) => p.id === importedProject.id);
      const existingPhotos = existingProj ? await loadPhotosByProject(existingProj.id) : [];
      const existingPipeMedia = existingProj ? await loadPipeMediaByProject(existingProj.id) : [];

      const photoMap = new Map<string, GeoPhoto>();
      for (const ph of existingPhotos) photoMap.set(ph.id, ph);
      for (const ph of importedPhotos) photoMap.set(ph.id, ph);
      const mergedPhotos = Array.from(photoMap.values()).sort((a, b) => b.createdAt - a.createdAt);

      const mediaMap = new Map<string, PipeMediaItem>();
      for (const m of existingPipeMedia) mediaMap.set(m.id, m);
      for (const m of importedMedia) mediaMap.set(m.id, { ...m, projectId: importedProject.id });
      const mergedPipeMedia = Array.from(mediaMap.values()).sort((a, b) => b.createdAt - a.createdAt);

      const useImportedMeta = !existingProj || importedProject.updatedAt >= existingProj.updatedAt;
      const baseProj = useImportedMeta ? importedProject : existingProj;
      const mergedProj: SurveyProject = {
        ...baseProj,
        id: importedProject.id,
        unifiedGraph: true,
        updatedAt: Date.now(),
      };

      await replaceProjectAndPhotos(mergedProj, mergedPhotos);
      await Promise.all(importedMedia.map((m) => savePipeMedia({ ...m, projectId: mergedProj.id })));
      setProjects((prev) => {
        const exists = prev.some((p) => p.id === mergedProj.id);
        const next = exists
          ? prev.map((p) => (p.id === mergedProj.id ? mergedProj : p))
          : [mergedProj, ...prev];
        return next.sort((a, b) => b.updatedAt - a.updatedAt);
      });
      setActiveProjectId(mergedProj.id);
      setPhotos(mergedPhotos);
      setPipeMedia(mergedPipeMedia);
      setFitTrigger((c) => c + 1);
      notify(`Đã gộp thành công (${mergedProj.points.length} nút, ${mergedPhotos.length} ảnh).`);
      return;
    }

    // Overwrite / brand new import
    const projToSave: SurveyProject = {
      ...importedProject,
      updatedAt: importedProject.updatedAt || Date.now(),
    };
    const finalPipeMedia: PipeMediaItem[] = importedMedia.map((m) => ({
      ...m,
      projectId: projToSave.id,
    }));
    await replaceProjectAndPhotos(projToSave, importedPhotos);
    await Promise.all(finalPipeMedia.map((m) => savePipeMedia(m)));
    setProjects((prev) => {
      const exists = prev.some((p) => p.id === projToSave.id);
      const next = exists
        ? prev.map((p) => (p.id === projToSave.id ? projToSave : p))
        : [projToSave, ...prev];
      return next.sort((a, b) => b.updatedAt - a.updatedAt);
    });
    setActiveProjectId(projToSave.id);
    setPhotos(importedPhotos);
    setPipeMedia(finalPipeMedia);
    setFitTrigger((c) => c + 1);
    notify(`Đã khôi phục "${projToSave.name}" (${importedPhotos.length} ảnh).`);
  };

  const needsGoogleAuth =
    !offlineBypassAuth && (!cloudUser || (!sessionEntered && !driveToken));

  const handleOpenPrintViewport = useCallback(() => {
    const captured = captureViewportRef.current?.() || null;
    if (!captured) {
      notify('Bản đồ chưa sẵn sàng để chụp in — thử lại sau giây lát.', 'warn');
      return;
    }
    setPrintCapture(captured);
    setShowPrintModal(true);
  }, [notify]);

  const handleToggleLandscape = useCallback(() => {
    void toggleLandscapeMode().then((res) => {
      if (res.message) notify(res.message, res.tone);
    });
  }, [notify, toggleLandscapeMode]);

  const [kbdPrefix, setKbdPrefix] = useState<'M' | 'O' | null>(null);
  const kbdPrefixRef = useRef<'M' | 'O' | null>(null);
  const kbdPrefixTimerRef = useRef<number | null>(null);

  const clearKbdPrefix = useCallback(() => {
    if (kbdPrefixTimerRef.current !== null) {
      window.clearTimeout(kbdPrefixTimerRef.current);
      kbdPrefixTimerRef.current = null;
    }
    kbdPrefixRef.current = null;
    setKbdPrefix(null);
  }, []);

  const armKbdPrefix = useCallback((prefix: 'M' | 'O') => {
    if (kbdPrefixTimerRef.current !== null) {
      window.clearTimeout(kbdPrefixTimerRef.current);
    }
    kbdPrefixRef.current = prefix;
    setKbdPrefix(prefix);
    kbdPrefixTimerRef.current = window.setTimeout(() => {
      kbdPrefixTimerRef.current = null;
      kbdPrefixRef.current = null;
      setKbdPrefix(null);
    }, 1500);
  }, []);

  useEffect(() => {
    return () => {
      if (kbdPrefixTimerRef.current !== null) {
        window.clearTimeout(kbdPrefixTimerRef.current);
      }
    };
  }, []);

  const handleAddRulerPoint = useCallback(() => {
    setRulerPoints((prev) => [
      ...prev,
      { lat: centerCoord.lat, lon: centerCoord.lon },
    ]);
  }, [centerCoord.lat, centerCoord.lon]);

  const dropManualVertexRef = useRef(handleDropManualVertex);
  dropManualVertexRef.current = handleDropManualVertex;
  const addPipeBendRef = useRef(handleAddPipeBend);
  addPipeBendRef.current = handleAddPipeBend;
  const addRulerPointRef = useRef(handleAddRulerPoint);
  addRulerPointRef.current = handleAddRulerPoint;
  const undoPipeBendRef = useRef(handleUndoPipeBend);
  undoPipeBendRef.current = handleUndoPipeBend;
  const smartUndoRef = useRef(handleSmartUndo);
  smartUndoRef.current = handleSmartUndo;
  const smartRedoRef = useRef(handleSmartRedo);
  smartRedoRef.current = handleSmartRedo;
  const toggleConnectPipeRef = useRef(handleToggleConnectPipeMode);
  toggleConnectPipeRef.current = handleToggleConnectPipeMode;
  const toggleCopyPipeStyleRef = useRef(handleToggleCopyPipeStyleMode);
  toggleCopyPipeStyleRef.current = handleToggleCopyPipeStyleMode;
  const toggleRulerRef = useRef(handleToggleRulerMode);
  toggleRulerRef.current = handleToggleRulerMode;
  const openPrintViewportRef = useRef(handleOpenPrintViewport);
  openPrintViewportRef.current = handleOpenPrintViewport;
  const toggleInsertModeRef = useRef(handleToggleInsertMode);
  toggleInsertModeRef.current = handleToggleInsertMode;
  const toggleViewModeRef = useRef(handleToggleViewMode);
  toggleViewModeRef.current = handleToggleViewMode;

  const canUseMapShortcuts =
    (authReady || offlineBypassAuth) &&
    !needsGoogleAuth &&
    hydrated &&
    Boolean(activeProject) &&
    !pendingNewPoint &&
    !showNodeSheet &&
    !showPipeSheet &&
    !editingPoint &&
    !viewingPoint &&
    !editingSegment &&
    !showPhotoModal &&
    !showRdpModal &&
    !showSettingsModal &&
    !showNodeTypesModal &&
    !showProjectsModal &&
    !showSearchPanel &&
    !showPrintModal &&
    !quickDxfDoc &&
    !editingDxfLayersId;

  const canUseSpaceToPlotNode =
    canUseMapShortcuts &&
    mode === 'crosshair' &&
    !isViewMode &&
    !repositioningPoint &&
    !editingBendsLinkId &&
    !rulerActive &&
    !insertModeActive &&
    !connectPipeActive &&
    !copyPipeStyleActive;

  const shortcutContextRef = useRef({
    canUseSpaceToPlotNode,
    isViewMode,
    connectPipeActive,
    copyPipeStyleActive,
    rulerActive,
    insertModeActive,
    repositioningPoint: Boolean(repositioningPoint),
  });
  shortcutContextRef.current = {
    canUseSpaceToPlotNode,
    isViewMode,
    connectPipeActive,
    copyPipeStyleActive,
    rulerActive,
    insertModeActive,
    repositioningPoint: Boolean(repositioningPoint),
  };

  // AutoCAD-style desktop keyboard shortcuts:
  // Space (outside pipe mode) = Chấm nút | Space (inside pipe mode) = Vẽ điểm uốn
  // Ctrl/Cmd+Z or U = Undo (lùi 1 bước, hoặc lùi 1 điểm uốn khi đang vẽ ống)
  // Ctrl/Cmd+Y or Ctrl/Cmd+Shift+Z = Redo (làm lại 1 bước / điểm uốn vừa lùi)
  // Backspace (khi đang vẽ ống có điểm uốn) = Lùi 1 điểm uốn
  // V = Chuyển chế độ Vẽ ↔ Xem
  // L = Vẽ ống | F = Tìm kiếm | MA = Sao chép thuộc tính | ME = Thước đo | P = In | OP = Cài đặt | Esc = Thoát chế độ
  useEffect(() => {
    if (!canUseMapShortcuts) {
      clearKbdPrefix();
      return;
    }
    const onShortcutKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        target?.isContentEditable ||
        target?.closest('[role="dialog"]')
      ) {
        return;
      }

      const code = e.code;
      const ctx = shortcutContextRef.current;

      // Modifier-based Undo / Redo: Ctrl/Cmd+Z (Undo), Ctrl/Cmd+Y or Ctrl/Cmd+Shift+Z (Redo)
      if (e.ctrlKey || e.metaKey) {
        if (code === 'KeyZ' && !e.shiftKey) {
          e.preventDefault();
          e.stopPropagation();
          clearKbdPrefix();
          smartUndoRef.current();
          return;
        }
        if ((code === 'KeyY' && !e.shiftKey) || (code === 'KeyZ' && e.shiftKey)) {
          e.preventDefault();
          e.stopPropagation();
          clearKbdPrefix();
          smartRedoRef.current();
          return;
        }
        return;
      }

      if (e.repeat) return;

      // Escape: cancel pending 2-key prefix or exit active map drawing/measure tool
      if (code === 'Escape' || e.key === 'Escape') {
        if (kbdPrefixRef.current) {
          e.preventDefault();
          clearKbdPrefix();
          return;
        }
        if (ctx.connectPipeActive) {
          e.preventDefault();
          toggleConnectPipeRef.current();
          return;
        }
        if (ctx.copyPipeStyleActive) {
          e.preventDefault();
          toggleCopyPipeStyleRef.current();
          return;
        }
        if (ctx.rulerActive) {
          e.preventDefault();
          toggleRulerRef.current();
          return;
        }
        if (ctx.insertModeActive) {
          e.preventDefault();
          toggleInsertModeRef.current();
          return;
        }
        if (ctx.repositioningPoint) {
          e.preventDefault();
          setRepositioningPoint(null);
          return;
        }
        return;
      }

      // Backspace while drawing pipe bends or measuring: step back 1 vertex/marker
      if (code === 'Backspace') {
        if (ctx.connectPipeActive && connectWaypointsRef.current.length > 0) {
          e.preventDefault();
          e.stopPropagation();
          clearKbdPrefix();
          undoPipeBendRef.current();
          return;
        }
        if (ctx.rulerActive && rulerPointsRef.current.length > 0) {
          e.preventDefault();
          e.stopPropagation();
          clearKbdPrefix();
          setRulerPoints((prev) => prev.slice(0, -1));
          notify('Đã lùi 1 mốc đo');
          return;
        }
      }

      // Space bar: in pipe-drawing mode -> add bend vertex; in ruler mode -> add marker; outside -> plot node
      if (code === 'Space' || e.key === ' ') {
        clearKbdPrefix();
        if (ctx.connectPipeActive) {
          e.preventDefault();
          e.stopPropagation();
          if (tag === 'BUTTON') target?.blur();
          addPipeBendRef.current();
          return;
        }
        if (ctx.rulerActive) {
          e.preventDefault();
          e.stopPropagation();
          if (tag === 'BUTTON') target?.blur();
          addRulerPointRef.current();
          return;
        }
        if (ctx.canUseSpaceToPlotNode) {
          e.preventDefault();
          e.stopPropagation();
          if (tag === 'BUTTON') target?.blur();
          dropManualVertexRef.current();
          return;
        }
        return;
      }

      // Complete 2-key AutoCAD chords first (MA, ME, OP)
      const activePrefix = kbdPrefixRef.current;
      if (activePrefix === 'M') {
        if (code === 'KeyA') {
          e.preventDefault();
          e.stopPropagation();
          clearKbdPrefix();
          toggleCopyPipeStyleRef.current();
          return;
        }
        if (code === 'KeyE') {
          e.preventDefault();
          e.stopPropagation();
          clearKbdPrefix();
          toggleRulerRef.current();
          return;
        }
        clearKbdPrefix();
      } else if (activePrefix === 'O') {
        if (code === 'KeyP') {
          e.preventDefault();
          e.stopPropagation();
          clearKbdPrefix();
          setShowSettingsModal(true);
          return;
        }
        clearKbdPrefix();
      }

      // Start 2-key prefixes (M -> MA/ME, O -> OP)
      if (code === 'KeyM') {
        e.preventDefault();
        armKbdPrefix('M');
        return;
      }
      if (code === 'KeyO') {
        e.preventDefault();
        armKbdPrefix('O');
        return;
      }

      // AutoCAD single-key Undo: U (lùi 1 bước, hoặc lùi 1 điểm uốn khi đang vẽ ống)
      if (code === 'KeyU') {
        e.preventDefault();
        e.stopPropagation();
        if (tag === 'BUTTON') target?.blur();
        smartUndoRef.current();
        return;
      }

      // Toggle Draw <-> View mode: V
      if (code === 'KeyV') {
        e.preventDefault();
        e.stopPropagation();
        if (tag === 'BUTTON') target?.blur();
        const nextView = !ctx.isViewMode;
        if (nextView) {
          if (ctx.connectPipeActive) {
            setConnectPipeActive(false);
            setConnectFromPoint(null);
            setConnectWaypoints([]);
            setConnectRedoWaypoints([]);
          }
          if (ctx.copyPipeStyleActive) {
            setCopyPipeStyleActive(false);
            setCopiedPipeStyle(null);
            setCopyPipeAppliedCount(0);
          }
          if (ctx.insertModeActive) {
            setInsertModeActive(false);
            setInsertSelection(null);
            setInsertLinkId(null);
          }
          if (ctx.repositioningPoint) {
            setRepositioningPoint(null);
          }
        }
        toggleViewModeRef.current(nextView);
        if (recordingState === 'idle') {
          notify(
            nextView
              ? 'Đã chuyển sang chế độ Xem (nhấn V để quay lại Vẽ)'
              : 'Đã chuyển sang chế độ Vẽ (nhấn V để sang Xem)'
          );
        }
        return;
      }

      // Immediate 1-key shortcuts: L (Vẽ ống), F (Tìm kiếm), P (In)
      if (code === 'KeyL') {
        e.preventDefault();
        e.stopPropagation();
        if (tag === 'BUTTON') target?.blur();
        toggleConnectPipeRef.current();
        return;
      }
      if (code === 'KeyF') {
        e.preventDefault();
        e.stopPropagation();
        if (tag === 'BUTTON') target?.blur();
        setShowSearchPanel(true);
        return;
      }
      if (code === 'KeyP') {
        e.preventDefault();
        e.stopPropagation();
        if (tag === 'BUTTON') target?.blur();
        openPrintViewportRef.current();
        return;
      }
    };

    window.addEventListener('keydown', onShortcutKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', onShortcutKeyDown, { capture: true });
  }, [armKbdPrefix, canUseMapShortcuts, clearKbdPrefix, notify, recordingState]);

  if (!authReady && !offlineBypassAuth) {
    return (
      <GoogleAuthGate
        isCheckingAuth
        existingUser={null}
        isSigningIn={false}
        errorMsg={null}
        isOffline={!isOnline}
        onSignIn={handleCloudSignIn}
        onSignOut={handleCloudSignOut}
        onContinueWithoutLogin={() => setOfflineBypassAuth(true)}
      />
    );
  }

  if (needsGoogleAuth) {
    return (
      <GoogleAuthGate
        isCheckingAuth={false}
        existingUser={cloudUser}
        isSigningIn={authBusy || driveBusy}
        errorMsg={driveError || authError}
        isOffline={!isOnline}
        onSignIn={handleCloudSignIn}
        onSignOut={handleCloudSignOut}
        onContinueWithoutLogin={() => setOfflineBypassAuth(true)}
      />
    );
  }

  if (!hydrated || !activeProject) {
    return (
      <div className="flex h-dvh w-full items-center justify-center bg-slate-950 text-white">
        <span className="font-mono text-xs font-semibold text-sky-400">ThủyLộ GIS...</span>
      </div>
    );
  }

  return (
    <div className="relative h-dvh w-full overflow-hidden bg-slate-950">
      {/* Always-Full-Bleed Mobile Map Canvas: Standalone Mapbox GL JS (★ Priority) or Leaflet Free Layers */}
      {useStandaloneMapbox ? (
        <MapboxSurveyMap
          key={userMapboxToken || 'env-mapbox'}
          points={activePoints}
          mainPoints={activeProject.points}
          branches={activeBranches}
          standalonePoints={activeStandalonePoints}
          pipeLinks={activeProject.pipeLinks || []}
          unifiedGraph={isUnified}
          activeRouteId={effectiveRouteId}
          referenceLayers={activeReferenceLayers}
          basemap={basemap}
          hideBasemap={hideBasemap}
          onChangeBasemap={handleChangeBasemap}
          mode={mode}
          center={[centerCoord.lat, centerCoord.lon]}
          userLocation={userLocation}
          selectedPointId={editingPoint?.id || viewingPoint?.point.id || highlightedPointId || null}
          selectedSegmentPointId={
            editingSegment?.linkId
              ? null
              : editingSegment?.toPoint.id ||
                (copyPipeStyleActive ? copiedPipeStyle?.sourceToPointId || null : null)
          }
          selectedPipeLinkId={
            editingSegment?.linkId ||
            (copyPipeStyleActive ? copiedPipeStyle?.sourceLinkId || null : null)
          }
          photoPointIds={photoPointIds}
          pipeMediaCountByKey={pipeMediaCountByKey}
          repositioningPoint={repositioningPoint}
          viewOnly={isViewMode}
          showPointLabels={showPointLabels}
          showPipeLabels={showPipeLabels}
          routeColor={routeColor}
          nodeTypes={nodeTypes}
          showInfoBar={showInfoBar}
          projectsOpen={showProjectsModal}
          settingsOpen={showSettingsModal}
          isMapLocked={isMapLocked}
          onToggleInfoBar={() => setShowInfoBar((v) => !v)}
          onOpenProjects={() => {
            setProjectsSheetTab('export');
            setShowProjectsModal(true);
          }}
          onOpenSettings={() => setShowSettingsModal(true)}
          onToggleMapLock={handleToggleMapLock}
          onCenterChange={(lat, lon) => setCenterCoord({ lat, lon })}
          onBoundsChange={setCurrentBounds}
          onSelectPoint={handleSelectActivePoint}
          onSelectRoutePoint={handleSelectRoutePoint}
          onSelectSegment={handleSelectSegment}
          onSelectPipeLink={handleSelectPipeLink}
          onSelectReferencePoint={handleSelectReferencePoint}
          onLocateMe={handleLocateMe}
          canUndo={
            historyState.canUndo ||
            (connectPipeActive && connectWaypoints.length > 0) ||
            (rulerActive && rulerPoints.length > 0)
          }
          canRedo={
            historyState.canRedo ||
            (connectPipeActive && connectRedoWaypoints.length > 0)
          }
          onUndo={handleSmartUndo}
          onRedo={handleSmartRedo}
          fitTrigger={fitTrigger}
          recenterTrigger={recenterTrigger}
          rulerActive={rulerActive}
          rulerPoints={rulerPoints}
          connectPipeActive={connectPipeActive}
          connectFromPoint={connectFromPoint}
          connectWaypoints={connectWaypoints}
          editingBendsLinkId={editingBendsLinkId}
          selectedBendIndex={selectedBendIndex}
          onSelectBendVertex={(idx) => setSelectedBendIndex((prev) => (prev === idx ? null : idx))}
          stakeoutTarget={stakeoutTarget}
          tempPin={
            tempCoordPin
              ? {
                  lat: tempCoordPin.lat,
                  lon: tempCoordPin.lon,
                  label: `Ghim tạm (${tempCoordPin.kindLabel})`,
                }
              : null
          }
          onSelectTempPin={handleFocusTempPin}
          insertHighlightSegment={
            resolvedInsertTarget
              ? {
                  from: resolvedInsertTarget.from,
                  to: resolvedInsertTarget.to,
                  waypoints: resolvedInsertTarget.waypoints,
                  splitWaypointIndex: resolvedInsertTarget.splitWaypointIndex,
                }
              : null
          }
          onMapLoadInitialized={handleMapboxSessionStarted}
          onFallbackToFree={handleMapboxFallback}
          captureViewportRef={captureViewportRef}
          onPrintViewport={handleOpenPrintViewport}
          onToggleLandscape={handleToggleLandscape}
          isMobileLandscape={isMobileLandscape}
          isLandscapeLocked={isLandscapeLocked}
          showLandscapeButton={isMobileDevice || isMobileLandscape}
        />
      ) : (
        <SurveyMap
          points={activePoints}
          mainPoints={activeProject.points}
          branches={activeBranches}
          standalonePoints={activeStandalonePoints}
          pipeLinks={activeProject.pipeLinks || []}
          unifiedGraph={isUnified}
          activeRouteId={effectiveRouteId}
          referenceLayers={activeReferenceLayers}
          basemap={basemap}
          hideBasemap={hideBasemap}
          waybackReleaseId={waybackReleaseId}
          showWaybackLabels={showWaybackLabels}
          onChangeBasemap={handleChangeBasemap}
          mode={mode}
          center={[centerCoord.lat, centerCoord.lon]}
          userLocation={userLocation}
          selectedPointId={editingPoint?.id || viewingPoint?.point.id || highlightedPointId || null}
          selectedSegmentPointId={
            editingSegment?.linkId
              ? null
              : editingSegment?.toPoint.id ||
                (copyPipeStyleActive ? copiedPipeStyle?.sourceToPointId || null : null)
          }
          selectedPipeLinkId={
            editingSegment?.linkId ||
            (copyPipeStyleActive ? copiedPipeStyle?.sourceLinkId || null : null)
          }
          photoPointIds={photoPointIds}
          pipeMediaCountByKey={pipeMediaCountByKey}
          repositioningPoint={repositioningPoint}
          viewOnly={isViewMode}
          showPointLabels={showPointLabels}
          showPipeLabels={showPipeLabels}
          routeColor={routeColor}
          nodeTypes={nodeTypes}
          showInfoBar={showInfoBar}
          projectsOpen={showProjectsModal}
          settingsOpen={showSettingsModal}
          isMapLocked={isMapLocked}
          onToggleInfoBar={() => setShowInfoBar((v) => !v)}
          onOpenProjects={() => {
            setProjectsSheetTab('export');
            setShowProjectsModal(true);
          }}
          onOpenSettings={() => setShowSettingsModal(true)}
          onToggleMapLock={handleToggleMapLock}
          onCenterChange={(lat, lon) => setCenterCoord({ lat, lon })}
          onBoundsChange={setCurrentBounds}
          onSelectPoint={handleSelectActivePoint}
          onSelectRoutePoint={handleSelectRoutePoint}
          onSelectSegment={handleSelectSegment}
          onSelectPipeLink={handleSelectPipeLink}
          onSelectReferencePoint={handleSelectReferencePoint}
          onLocateMe={handleLocateMe}
          canUndo={
            historyState.canUndo ||
            (connectPipeActive && connectWaypoints.length > 0) ||
            (rulerActive && rulerPoints.length > 0)
          }
          canRedo={
            historyState.canRedo ||
            (connectPipeActive && connectRedoWaypoints.length > 0)
          }
          onUndo={handleSmartUndo}
          onRedo={handleSmartRedo}
          fitTrigger={fitTrigger}
          recenterTrigger={recenterTrigger}
          rulerActive={rulerActive}
          rulerPoints={rulerPoints}
          connectPipeActive={connectPipeActive}
          connectFromPoint={connectFromPoint}
          connectWaypoints={connectWaypoints}
          editingBendsLinkId={editingBendsLinkId}
          selectedBendIndex={selectedBendIndex}
          onSelectBendVertex={(idx) => setSelectedBendIndex((prev) => (prev === idx ? null : idx))}
          stakeoutTarget={stakeoutTarget}
          tempPin={
            tempCoordPin
              ? {
                  lat: tempCoordPin.lat,
                  lon: tempCoordPin.lon,
                  label: `Ghim tạm (${tempCoordPin.kindLabel})`,
                }
              : null
          }
          onSelectTempPin={handleFocusTempPin}
          insertHighlightSegment={
            resolvedInsertTarget
              ? {
                  from: resolvedInsertTarget.from,
                  to: resolvedInsertTarget.to,
                  waypoints: resolvedInsertTarget.waypoints,
                  splitWaypointIndex: resolvedInsertTarget.splitWaypointIndex,
                }
              : null
          }
          onFallbackToFree={handleMapboxStaticFallback}
          captureViewportRef={captureViewportRef}
          onPrintViewport={handleOpenPrintViewport}
          onToggleLandscape={handleToggleLandscape}
          isMobileLandscape={isMobileLandscape}
          isLandscapeLocked={isLandscapeLocked}
          showLandscapeButton={isMobileDevice || isMobileLandscape}
        />
      )}

      {/* Top Overlay: Compact active project badge by default, or full VN-2000 info bar when toggled */}
      <header className="pointer-events-none absolute left-2.5 right-14 top-0 z-20 pt-safe">
        {showInfoBar ? (
          <button
            type="button"
            onClick={() => setCoordDisplay((v) => (v === 'vn2000' ? 'wgs84' : 'vn2000'))}
            className="pointer-events-auto mt-1 block w-full max-w-sm rounded-xl bg-slate-900/90 px-3 py-1.5 text-left text-white shadow-xl backdrop-blur-md ring-1 ring-white/15"
            title="Chạm để đổi VN-2000 / WGS-84"
          >
            <div className="flex items-center gap-1.5">
              <span className="truncate text-xs font-bold text-white">{activeProject.name}</span>
              <span className="shrink-0 font-mono text-[9.5px] text-sky-300">
                {activeProvince.name.replace('TP. ', '')}·{activeZone}°
              </span>
            </div>
            <div className="font-mono text-[10px] tabular-nums text-sky-200">
              {coordDisplay === 'vn2000'
                ? `X ${formatCoordVN(crosshairVN.northing, 2)} · Y ${formatCoordVN(crosshairVN.easting, 2)}`
                : `WGS-84 ${formatLatLon(centerCoord.lat, 5)}, ${formatLatLon(centerCoord.lon, 5)}`}
            </div>
          </button>
        ) : (
          <div
            className={`flex justify-center ${
              isMobileLandscape ? 'pt-1.5' : 'pl-10 pt-3'
            }`}
          >
            <div className="pointer-events-auto inline-flex h-7 max-w-full items-center overflow-hidden rounded-lg bg-slate-900/78 text-[11px] font-semibold text-white/95 shadow-sm backdrop-blur-md ring-1 ring-white/15">
              <button
                type="button"
                onClick={() => {
                  setProjectsSheetTab('projects');
                  setShowProjectsModal(true);
                }}
                title={`Dự án đang làm: ${activeProject.name} (chạm để chuyển dự án)`}
                className="inline-flex h-full min-w-0 items-center gap-1.5 px-2.5 transition hover:bg-white/10 active:scale-[0.98]"
              >
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-sky-400" />
                <span className="truncate">{activeProject.name}</span>
              </button>
              {isMobileLandscape && (
                <>
                  <span className="h-3.5 w-px shrink-0 bg-white/20" />
                  <button
                    type="button"
                    onClick={() => {
                      setProjectsSheetTab('points');
                      setShowProjectsModal(true);
                    }}
                    title="Mở danh sách nút & ống"
                    className="inline-flex h-full shrink-0 items-center px-2 font-mono text-[10px] font-bold tabular-nums text-sky-300 transition hover:bg-white/10 active:opacity-80"
                  >
                    {isUnified
                      ? `${formatDistance(networkQty?.totalLength || 0)} · ${activePoints.length} nút · ${(activeProject.pipeLinks || []).length} ống`
                      : `${formatDistance(routeStats.totalLength)} · ${activePoints.length}đ`}
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        {/* Live Recording Status Bar */}
        {recordingState !== 'idle' && (
          <div className="pointer-events-auto mx-auto mt-1.5 flex max-w-md items-center justify-between rounded-xl bg-slate-900/94 px-3 py-1.5 text-white shadow-lg ring-1 ring-sky-400/50">
            <div className="flex min-w-0 items-center gap-2 text-[11px]">
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${
                  recordingState === 'recording' ? 'bg-rose-500 animate-pulse' : 'bg-amber-400'
                }`}
              />
              <span className="truncate font-semibold">
                {recordingState === 'recording'
                  ? isSimulating
                    ? 'Mô phỏng GPS'
                    : 'Đang ghi nền'
                  : 'Tạm dừng'}
                {wakeLockActive ? ' · Sáng MH' : ''}
              </span>
            </div>
            <span className="shrink-0 font-mono text-[10px] tabular-nums text-sky-200">
              {isUnified
                ? `${formatDistance(networkQty?.totalLength || 0)} · ${activeProject.points.length} nút · ${(activeProject.pipeLinks || []).length} ống`
                : `${formatDistance(routeStats.totalLength)} · ${activeProject.points.length}đ`}
              {userLocation ? ` · ±${userLocation.accuracy.toFixed(0)}m` : ''}
            </span>
          </div>
        )}

        {/* API Quota Warning Chip */}
        {!dismissedQuotaBanner &&
          isMapboxBasemap(basemap) &&
          isMapboxConfigured() &&
          quotaStatus.level !== 'ok' && (
            <div className="pointer-events-auto mx-auto mt-1.5 flex max-w-md items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold shadow-lg backdrop-blur-md ring-1 ring-white/30 bg-amber-500/95 text-slate-950">
              <div className="flex min-w-0 items-center gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">
                  Mapbox API: {quotaStatus.percent.toFixed(0)}% ({quotaUsage.mapboxLoads.toLocaleString('vi-VN')}/{quotaConfig.monthlyLimit.toLocaleString('vi-VN')})
                </span>
              </div>
              <button
                type="button"
                onClick={() => setDismissedQuotaBanner(true)}
                aria-label="Ẩn cảnh báo"
                className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-black/10"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          )}

        {/* Field Stakeout / Find-Stake Live Navigation Overlay */}
        {stakeoutTarget && (
          <StakeoutOverlay
            target={stakeoutTarget}
            userLocation={userLocation}
            nodeTypes={nodeTypes}
            centralMeridian={activeProvince.centralMeridian}
            zone={activeZone}
            onFocusTarget={() =>
              setRecenterTrigger({
                lat: stakeoutTarget.lat,
                lon: stakeoutTarget.lon,
                zoom: 19,
                seq: Date.now(),
              })
            }
            onLocateMe={handleLocateMe}
            onClose={() => setStakeoutTarget(null)}
          />
        )}

        {/* AutoCAD 2-Key Command Chord HUD (M -> MA/ME, O -> OP) */}
        {kbdPrefix && (
          <div className="pointer-events-none mx-auto mt-1.5 flex max-w-md justify-center">
            <div className="inline-flex items-center gap-2 rounded-xl bg-slate-900/95 px-3 py-1.5 font-mono text-[11px] font-bold text-white shadow-xl backdrop-blur-md ring-1 ring-sky-400/60">
              <span className="rounded bg-sky-500/25 px-1.5 py-0.5 text-sky-300 ring-1 ring-sky-400/50">
                {kbdPrefix}_
              </span>
              <span className="font-sans text-[11px] font-medium text-slate-200">
                {kbdPrefix === 'M' ? (
                  <>
                    <strong className="font-mono text-amber-300">MA</strong> Sao chép thuộc tính ·{' '}
                    <strong className="font-mono text-amber-300">ME</strong> Thước đo
                  </>
                ) : (
                  <>
                    <strong className="font-mono text-amber-300">OP</strong> Mở Cài đặt
                  </>
                )}
              </span>
            </div>
          </div>
        )}

        {/* Compact Toast */}
        {toast && (
          <div className="pointer-events-auto mx-auto mt-1.5 flex max-w-md justify-center">
            <div
              className={`rounded-xl px-3 py-1.5 text-[11px] font-semibold shadow-lg backdrop-blur-md ${
                toast.tone === 'error'
                  ? 'bg-rose-600/95 text-white'
                  : toast.tone === 'warn'
                    ? 'bg-amber-500/95 text-slate-950'
                    : 'bg-white/95 text-slate-900 ring-1 ring-slate-200'
              }`}
            >
              {toast.text}
            </div>
          </div>
        )}
      </header>

      {/* Left-Edge Compact Tools: Search, Sync, Insert Stake, Map Ruler */}
      <div
        className={`absolute z-20 transition-all ${
          isMobileLandscape
            ? 'left-[max(0.5rem,env(safe-area-inset-left))] top-[42px] grid grid-cols-2 gap-1 [&>button]:h-8.5 [&>button]:w-8.5'
            : `left-2.5 flex flex-col gap-1.5 ${showInfoBar ? 'top-[106px]' : 'top-[56px]'}`
        }`}
      >
        <button
          type="button"
          onClick={() => setShowSearchPanel((v) => !v)}
          title="Tìm kiếm nút hoặc dán tọa độ VN2000/WGS84 (Phím tắt: F)"
          aria-label="Tìm kiếm đối tượng"
          className={`flex h-10 w-10 items-center justify-center rounded-xl transition active:scale-95 ${
            showSearchPanel ? MAP_TOOL_BTN_ACTIVE : MAP_TOOL_BTN_IDLE
          }`}
        >
          <Search className="h-4.5 w-4.5" />
        </button>

        <button
          type="button"
          onClick={() => void handleSyncAllChanges()}
          disabled={syncingChanges || driveBusy}
          title={
            outOfSyncPhotoCount > 0
              ? `Đồng bộ & cập nhật lại ${outOfSyncPhotoCount} ảnh theo tên cọc mới`
              : 'Cập nhật lại thay đổi & đồng bộ dữ liệu'
          }
          aria-label="Đồng bộ và cập nhật lại thay đổi"
          className={`relative flex h-10 w-10 items-center justify-center rounded-xl transition active:scale-95 disabled:opacity-80 ${
            syncingChanges || driveBusy ? MAP_TOOL_BTN_ACTIVE : MAP_TOOL_BTN_IDLE
          }`}
        >
          <RefreshCw
            className={`h-4.5 w-4.5 ${syncingChanges || driveBusy ? 'animate-spin' : ''}`}
          />
          {outOfSyncPhotoCount > 0 && !syncingChanges && !driveBusy && (
            <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-500 px-1 font-mono text-[9px] font-bold text-slate-950 ring-2 ring-white">
              {outOfSyncPhotoCount > 9 ? '9+' : outOfSyncPhotoCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={handleToggleInsertMode}
          title="Chèn cọc vào giữa đoạn tuyến"
          aria-label="Chèn cọc vào giữa tuyến"
          className={`flex h-10 w-10 items-center justify-center rounded-xl transition active:scale-95 ${
            insertModeActive
              ? 'bg-emerald-600 text-white shadow-lg ring-2 ring-emerald-200'
              : MAP_TOOL_BTN_IDLE
          }`}
        >
          <GitCommitHorizontal className="h-4.5 w-4.5" />
        </button>

        <button
          type="button"
          onClick={handleToggleConnectPipeMode}
          title="Vẽ ống nối giữa 2 nút bất kỳ (Phím tắt: L · Space để vẽ điểm uốn)"
          aria-label="Vẽ ống nối giữa 2 nút"
          className={`flex h-10 w-10 items-center justify-center rounded-xl transition active:scale-95 ${
            connectPipeActive
              ? 'bg-teal-600 text-white shadow-lg ring-2 ring-teal-200'
              : MAP_TOOL_BTN_IDLE
          }`}
        >
          <Link2 className="h-4.5 w-4.5" />
        </button>

        <button
          type="button"
          onClick={handleToggleCopyPipeStyleMode}
          title="Sao chép thuộc tính ống (Phím tắt: MA)"
          aria-label="Sao chép thuộc tính ống"
          className={`flex h-10 w-10 items-center justify-center rounded-xl transition active:scale-95 ${
            copyPipeStyleActive
              ? 'bg-indigo-600 text-white shadow-lg ring-2 ring-indigo-200'
              : MAP_TOOL_BTN_IDLE
          }`}
        >
          <Paintbrush className="h-4.5 w-4.5" />
        </button>

        <button
          type="button"
          onClick={handleToggleRulerMode}
          title="Thước đo khoảng cách & diện tích trên bản đồ (Phím tắt: ME)"
          aria-label="Thước đo trên bản đồ"
          className={`flex h-10 w-10 items-center justify-center rounded-xl transition active:scale-95 ${
            rulerActive
              ? 'bg-amber-500 text-slate-950 shadow-lg ring-2 ring-amber-200'
              : MAP_TOOL_BTN_IDLE
          }`}
        >
          <Ruler className="h-4.5 w-4.5" />
        </button>

        {usedPipeDiameters.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setShowDiameterLegend((v) => !v);
              setShowRefLayersPopover(false);
            }}
            title="Chú giải bảng màu đường kính ống (AutoCAD ACI)"
            aria-label="Chú giải màu đường kính ống"
            className={`relative flex h-10 w-10 items-center justify-center rounded-xl transition active:scale-95 ${
              showDiameterLegend ? MAP_TOOL_BTN_ACTIVE : MAP_TOOL_BTN_IDLE
            }`}
          >
            <Palette className="h-4.5 w-4.5" />
            <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-slate-900 px-1 font-mono text-[8.5px] font-bold text-white ring-1 ring-white">
              {usedPipeDiameters.length}
            </span>
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            setShowRefLayersPopover((v) => !v);
            setShowDiameterLegend(false);
          }}
          title="Nạp & quản lý lớp DXF / KMZ / KML / GeoJSON (ẩn/hiện, đổi màu)"
          aria-label="Bản vẽ DXF, KMZ, KML và lớp nền"
          className={`relative flex h-10 w-10 items-center justify-center rounded-xl transition active:scale-95 ${
            showRefLayersPopover
              ? 'bg-indigo-600 text-white shadow-lg ring-2 ring-indigo-200'
              : activeReferenceLayers.some((l) => l.visible)
                ? 'bg-indigo-600/90 text-white shadow-md ring-1 ring-white/40'
                : MAP_TOOL_BTN_IDLE
          }`}
        >
          <span className="font-mono text-[11px] font-black leading-none tracking-tight">DXF</span>
          {activeReferenceLayers.length > 0 && (
            <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-400 px-1 font-mono text-[8.5px] font-bold text-slate-950 ring-1 ring-white">
              {activeReferenceLayers.length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => {
            setHideBasemap((prev) => {
              const next = !prev;
              notify(next ? 'Đã ẩn bản đồ nền — chỉ xem lớp nền & tuyến' : 'Đã hiện lại bản đồ nền');
              return next;
            });
          }}
          title={hideBasemap ? 'Hiện lại bản đồ nền' : 'Ẩn nhanh bản đồ nền (chỉ xem lớp DXF/KMZ/KML & tuyến)'}
          aria-label={hideBasemap ? 'Hiện lại bản đồ nền' : 'Ẩn bản đồ nền'}
          className={`flex h-10 w-10 items-center justify-center rounded-xl transition active:scale-95 ${
            hideBasemap
              ? 'bg-slate-900 text-amber-300 shadow-lg ring-2 ring-amber-300/80'
              : MAP_TOOL_BTN_IDLE
          }`}
        >
          <svg
            width="28"
            height="28"
            viewBox="0 0 28 28"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M2 14C4.8 8.7 9 6.3 14 6.3C19 6.3 23.2 8.7 26 14C23.2 19.3 19 21.7 14 21.7C9 21.7 4.8 19.3 2 14Z"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
            <text
              x="14"
              y="16.4"
              textAnchor="middle"
              fill="currentColor"
              fontSize="7.4"
              fontWeight="900"
              fontFamily="ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace"
              letterSpacing="-0.3"
            >
              MAP
            </text>
            {hideBasemap && (
              <line
                x1="4.5"
                y1="4.5"
                x2="23.5"
                y2="23.5"
                stroke="currentColor"
                strokeWidth="2.0"
                strokeLinecap="round"
              />
            )}
          </svg>
        </button>

        <button
          type="button"
          onClick={handleToggleAllReferenceLayers}
          title={
            activeReferenceLayers.length === 0
              ? 'Ẩn/hiện lớp DXF / KMZ / KML (chưa nạp)'
              : activeReferenceLayers.some((l) => l.visible)
                ? 'Ẩn nhanh tất cả lớp DXF / KMZ / KML'
                : 'Hiện lại tất cả lớp DXF / KMZ / KML'
          }
          aria-label="Ẩn hoặc hiện nhanh lớp DXF, KMZ, KML"
          className={`flex h-10 w-10 items-center justify-center rounded-xl transition active:scale-95 ${
            activeReferenceLayers.length > 0 && !activeReferenceLayers.some((l) => l.visible)
              ? 'bg-amber-500 text-slate-950 shadow-lg ring-2 ring-amber-200'
              : MAP_TOOL_BTN_IDLE
          }`}
        >
          <svg
            width="28"
            height="28"
            viewBox="0 0 28 28"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M2 14C4.8 8.7 9 6.3 14 6.3C19 6.3 23.2 8.7 26 14C23.2 19.3 19 21.7 14 21.7C9 21.7 4.8 19.3 2 14Z"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
            <text
              x="14"
              y="16.4"
              textAnchor="middle"
              fill="currentColor"
              fontSize="7.4"
              fontWeight="900"
              fontFamily="ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace"
              letterSpacing="-0.3"
            >
              DXF
            </text>
            <line
              x1="4.5"
              y1="4.5"
              x2="23.5"
              y2="23.5"
              stroke="currentColor"
              strokeWidth="2.0"
              strokeLinecap="round"
            />
          </svg>
        </button>
      </div>

      {/* Hidden quick DXF / KMZ / KML / GeoJSON file input directly from map toolbar */}
      <input
        ref={quickDxfInputRef}
        type="file"
        accept=".dxf,.kmz,.kml,.geojson,.json,application/dxf,image/vnd.dxf,application/vnd.google-earth.kmz,application/vnd.google-earth.kml+xml,application/zip,application/geo+json,application/json,application/xml,text/xml,text/plain"
        className="sr-only"
        onChange={handleQuickDxfFileChange}
      />

      {/* Live Map DXF / KMZ / KML Reference Layers Color & Visibility Popover */}
      {showRefLayersPopover && (
        <div
          className={`absolute left-14 z-20 w-72 max-w-[calc(100vw-4.5rem)] rounded-2xl bg-white/94 p-2.5 text-slate-900 shadow-2xl backdrop-blur-md ring-1 ring-slate-200 transition-all ${
            showInfoBar ? 'top-[106px]' : 'top-[56px]'
          }`}
        >
          <div className="mb-2 flex items-center justify-between gap-2 border-b border-slate-200/80 pb-1.5">
            <div className="flex items-center gap-1.5 text-[11.5px] font-bold text-slate-900">
              <Layers className="h-3.5 w-3.5 text-indigo-600" />
              DXF / KMZ / KML
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => quickDxfInputRef.current?.click()}
                className="inline-flex h-6 items-center gap-1 rounded-lg bg-indigo-600 px-2 text-[10px] font-bold text-white active:scale-95"
              >
                <Upload className="h-3 w-3" />
                Nạp tệp
              </button>
              <button
                type="button"
                onClick={() => setShowRefLayersPopover(false)}
                aria-label="Đóng bảng lớp tham chiếu"
                className="flex h-6 w-6 items-center justify-center rounded-lg bg-slate-100 text-slate-600 active:bg-slate-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {activeReferenceLayers.length === 0 ? (
            <div className="py-2 text-center">
              <p className="text-[11px] text-slate-600">
                Chưa có lớp DXF, KMZ hoặc KML nào trên bản đồ.
              </p>
              <button
                type="button"
                onClick={() => quickDxfInputRef.current?.click()}
                className="mt-2 inline-flex h-8 items-center gap-1.5 rounded-xl bg-indigo-600 px-3 text-[11px] font-bold text-white active:scale-95"
              >
                <Upload className="h-3.5 w-3.5" />
                Chọn file .DXF / .KMZ / .KML
              </button>
            </div>
          ) : (
            <div className="max-h-72 space-y-2 overflow-y-auto pr-0.5">
              {activeReferenceLayers.map((layer) => {
                const isDxf = layer.format === 'dxf';
                const hasOrigColors = isDxf || layer.features.some((f) => Boolean(f.color));
                const hiddenSet = new Set(layer.hiddenSubLayers || []);
                return (
                  <div
                    key={layer.id}
                    className="rounded-xl border border-slate-200/90 bg-slate-50/90 p-2 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          handleFocusReferenceLayer(layer);
                          setShowRefLayersPopover(false);
                        }}
                        className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                      >
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-slate-900/20"
                          style={{
                            background:
                              hasOrigColors && layer.useOriginalColors
                                ? 'conic-gradient(#EF4444, #FACC15, #22C55E, #06B6D4, #EC4899, #EF4444)'
                                : layer.color,
                          }}
                        />
                        <span className="shrink-0 rounded bg-slate-200/90 px-1 py-0.5 font-mono text-[8.5px] font-bold uppercase text-slate-700">
                          {layer.format}
                        </span>
                        <span className="truncate text-[11px] font-bold text-slate-900">
                          {layer.name}
                        </span>
                      </button>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleToggleReferenceLayer(layer.id)}
                          title={layer.visible ? 'Ẩn lớp này' : 'Hiện lớp này'}
                          aria-label={layer.visible ? 'Ẩn lớp' : 'Hiện lớp'}
                          className={`flex h-6 w-6 items-center justify-center rounded-md ring-1 ${
                            layer.visible
                              ? 'bg-white text-slate-700 ring-slate-200'
                              : 'bg-amber-100 text-amber-800 ring-amber-300'
                          }`}
                        >
                          {layer.visible ? (
                            <Eye className="h-3.5 w-3.5" />
                          ) : (
                            <EyeOff className="h-3.5 w-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteReferenceLayer(layer.id)}
                          title="Xóa lớp này"
                          aria-label="Xóa lớp"
                          className="flex h-6 w-6 items-center justify-center rounded-md bg-rose-50 text-rose-600 ring-1 ring-rose-200/70"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Live Color Switcher */}
                    <div className="flex flex-wrap items-center gap-1">
                      {hasOrigColors && (
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateReferenceLayer(layer.id, {
                              useOriginalColors: !layer.useOriginalColors,
                            })
                          }
                          className={`h-5 rounded-md px-1.5 text-[9.5px] font-bold ring-1 ${
                            layer.useOriginalColors
                              ? 'bg-indigo-600 text-white ring-indigo-600'
                              : 'bg-white text-slate-600 ring-slate-300'
                          }`}
                        >
                          {isDxf ? 'CAD gốc' : 'Màu gốc'}
                        </button>
                      )}
                      {DXF_COLOR_PRESETS.slice(0, 8).map((preset) => {
                        const active =
                          !layer.useOriginalColors &&
                          layer.color.toUpperCase() === preset.hex.toUpperCase();
                        return (
                          <button
                            key={preset.hex}
                            type="button"
                            title={preset.label}
                            onClick={() =>
                              handleUpdateReferenceLayer(layer.id, {
                                color: preset.hex,
                                useOriginalColors: false,
                              })
                            }
                            className={`flex h-5 w-5 items-center justify-center rounded-md border transition active:scale-95 ${
                              active
                                ? 'scale-110 border-slate-900 ring-2 ring-indigo-500'
                                : 'border-slate-300'
                            }`}
                            style={{ backgroundColor: preset.hex }}
                          >
                            {active && (
                              <Check
                                className={`h-2.5 w-2.5 ${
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
                        title="Chọn màu tùy ý"
                        className="flex h-5 cursor-pointer items-center rounded-md border border-slate-300 bg-white px-1 text-[9px] font-bold text-slate-700"
                      >
                        <input
                          type="color"
                          value={layer.color}
                          onChange={(e) =>
                            handleUpdateReferenceLayer(layer.id, {
                              color: e.target.value,
                              useOriginalColors: false,
                            })
                          }
                          className="h-3.5 w-3.5 cursor-pointer border-0 bg-transparent p-0"
                        />
                      </label>
                    </div>

                    {/* Opacity + Line weight compact row */}
                    <div className="flex items-center gap-2 pt-0.5">
                      <span className="shrink-0 font-mono text-[9px] text-slate-500">
                        {Math.round((layer.opacity ?? 0.92) * 100)}%
                      </span>
                      <input
                        type="range"
                        min={0.25}
                        max={1}
                        step={0.05}
                        value={layer.opacity ?? 0.92}
                        onChange={(e) =>
                          handleUpdateReferenceLayer(layer.id, {
                            opacity: parseFloat(e.target.value),
                          })
                        }
                        className="h-1 flex-1 accent-indigo-600"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const curr = layer.lineWeight ?? 2.2;
                          const next = curr < 1.8 ? 2.2 : curr < 2.8 ? 3.2 : 1.4;
                          handleUpdateReferenceLayer(layer.id, { lineWeight: next });
                        }}
                        className="shrink-0 rounded bg-white px-1.5 py-0.5 font-mono text-[9px] font-bold text-slate-700 ring-1 ring-slate-200"
                      >
                        Nét {(layer.lineWeight ?? 2.2).toFixed(1)}
                      </button>
                    </div>

                    {/* Post-import DXF Layer Editor trigger + Quick Sub-layer / KML Folder toggles */}
                    {layer.subLayers && layer.subLayers.length > 0 && (() => {
                      const visibleSubCount = layer.subLayers.filter(
                        (sl) => !sl.omittedFromCache && !hiddenSet.has(sl.name)
                      ).length;
                      return (
                        <div className="space-y-1.5 pt-1">
                          {isDxf && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingDxfLayersId(layer.id);
                                setShowRefLayersPopover(false);
                              }}
                              className="flex w-full items-center justify-between gap-2 rounded-lg bg-indigo-50 px-2 py-1.5 text-[10.5px] font-bold text-indigo-700 ring-1 ring-indigo-200 transition active:scale-[0.98]"
                            >
                              <span className="inline-flex items-center gap-1.5">
                                <Layers className="h-3.5 w-3.5 shrink-0" />
                                Chỉnh sửa Layer CAD
                              </span>
                              <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[9.5px] font-bold text-indigo-700 ring-1 ring-indigo-200/80">
                                {visibleSubCount}/{layer.subLayers.length}
                              </span>
                            </button>
                          )}

                          {layer.subLayers.length > 1 && (
                            <div className="flex max-h-20 flex-wrap gap-1 overflow-y-auto">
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
                                        ? 'Lớp quá nặng chưa nạp sẵn — bấm Chỉnh sửa Layer CAD để nạp lại'
                                        : sl.name
                                    }
                                    onClick={() => {
                                      if (isOmitted) return;
                                      const next = new Set(hiddenSet);
                                      if (hiddenSet.has(sl.name)) next.delete(sl.name);
                                      else next.add(sl.name);
                                      handleUpdateReferenceLayer(layer.id, {
                                        hiddenSubLayers: Array.from(next),
                                      });
                                    }}
                                    className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[9px] font-semibold ring-1 ${
                                      isOmitted
                                        ? 'cursor-not-allowed bg-slate-100 text-slate-400 opacity-60 ring-slate-200'
                                        : isHidden
                                          ? 'bg-slate-100 text-slate-400 line-through ring-slate-200'
                                          : 'bg-white text-slate-800 ring-slate-200'
                                    }`}
                                  >
                                    <span
                                      className="h-1.5 w-1.5 shrink-0 rounded-full"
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
                          )}
                        </div>
                      );
                    })()}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Compact Used-Diameter AutoCAD ACI Color Legend Popover */}
      {showDiameterLegend && usedPipeDiameters.length > 0 && (
        <div
          className={`absolute left-14 z-20 w-56 rounded-2xl bg-white/92 p-2.5 text-slate-900 shadow-2xl backdrop-blur-md ring-1 ring-slate-200 transition-all ${
            showInfoBar ? 'top-[106px]' : 'top-[56px]'
          }`}
        >
          <div className="mb-1.5 flex items-center justify-between gap-2 border-b border-slate-200/80 pb-1.5">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-900">
              <Palette className="h-3.5 w-3.5 text-sky-600" />
              Màu đường kính (ACI)
            </div>
            <button
              type="button"
              onClick={() => setShowDiameterLegend(false)}
              aria-label="Đóng chú giải màu"
              className="flex h-6 w-6 items-center justify-center rounded-lg bg-slate-100 text-slate-600 active:bg-slate-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="max-h-56 space-y-1 overflow-y-auto pr-0.5">
            {usedPipeDiameters.map((item) => (
              <div
                key={item.diameter}
                className="flex items-center justify-between gap-2 rounded-lg bg-slate-50/90 px-2 py-1 text-[10.5px]"
              >
                <div className="flex min-w-0 items-center gap-1.5">
                  <span
                    className="h-2.5 w-5 shrink-0 rounded-full ring-1 ring-slate-900/20"
                    style={{ backgroundColor: item.color }}
                  />
                  <span className="font-mono font-bold text-slate-900">{item.diameter}</span>
                  <span className="truncate font-mono text-[9.5px] text-slate-500">
                    ACI {item.aci}
                  </span>
                </div>
                <span className="shrink-0 font-mono text-[10px] font-semibold tabular-nums text-slate-700">
                  {formatDistance(item.totalMeters)}
                </span>
              </div>
            ))}
          </div>
          <div className="mt-1.5 flex items-center justify-between border-t border-slate-200/70 pt-1.5 text-[9.5px] text-slate-500">
            <span>Nhãn ống trên map</span>
            <button
              type="button"
              onClick={() => handleChangeShowPipeLabels(!showPipeLabels)}
              className={`rounded-md px-2 py-0.5 font-semibold ${
                showPipeLabels ? 'bg-sky-600 text-white' : 'bg-slate-200 text-slate-700'
              }`}
            >
              {showPipeLabels ? 'Đang bật' : 'Đang tắt'}
            </button>
          </div>
        </div>
      )}

      {/* Floating Search Popover */}
      <MapSearchPanel
        open={showSearchPanel}
        project={activeProject}
        photos={photos}
        nodeTypes={nodeTypes}
        showInfoBar={showInfoBar}
        centralMeridian={activeProvince.centralMeridian}
        zone={activeZone}
        provinceName={activeProvince.name}
        onClose={() => setShowSearchPanel(false)}
        onSelectResult={handleSelectSearchResult}
        onSelectCoordinate={handleSelectSearchCoordinate}
        onEditResult={handleEditSearchResult}
        onNotify={notify}
      />

      {/* Offline Chip */}
      {!isOnline && (
        <div
          className={`pointer-events-none fixed left-2.5 z-20 flex items-center gap-1 rounded-lg bg-amber-500 px-2 py-1 text-[10px] font-semibold text-slate-950 shadow-md transition-all ${
            showInfoBar ? 'top-[384px]' : 'top-[334px]'
          }`}
        >
          <WifiOff className="h-3 w-3" />
          Ngoại tuyến
        </div>
      )}

      {/* Bottom-left PWA Install Button ("Cài đặt ngay") */}
      {!isMobileLandscape &&
        !selectedRefPoint &&
        !tempCoordPin &&
        !repositioningPoint &&
        !connectPipeActive &&
        !copyPipeStyleActive &&
        !rulerActive &&
        !editingBendsLinkId && (
          <PWAInstallFloatingButton
            placement="map"
            compactDock={isViewMode}
            onNotify={notify}
          />
        )}

      {/* Compact Mobile Thumb-Zone Bottom Dock (Translucent Frosted Glass) */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 px-2.5 pb-safe">
        {/* Temporary Google-Maps-Style Coordinate Pin Pill (never saved or exported) */}
        {tempCoordPin && !selectedRefPoint && (
          tempPinCardCollapsed ? (
            <div className="pointer-events-auto mx-auto mb-2 flex w-fit max-w-full items-center gap-1.5 rounded-full bg-slate-900/92 px-2.5 py-1.5 text-white shadow-xl backdrop-blur-md ring-1 ring-rose-400/60">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-rose-500 text-white">
                <MapPin className="h-3 w-3" />
              </span>
              <span className="truncate font-mono text-[10.5px] font-bold text-rose-100">
                Ghim tạm
              </span>
              <button
                type="button"
                onClick={handleFocusTempPin}
                className="rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-bold text-white hover:bg-white/25 active:scale-95"
              >
                Về ghim
              </button>
              <button
                type="button"
                onClick={() => setTempPinCardCollapsed(false)}
                className="rounded-full bg-sky-500/25 px-2 py-0.5 text-[10px] font-bold text-sky-200 hover:bg-sky-500/35 active:scale-95"
              >
                Mở
              </button>
              <button
                type="button"
                onClick={() => {
                  setTempCoordPin(null);
                  setTempPinCardCollapsed(false);
                  notify('Đã bỏ ghim định vị tạm thời');
                }}
                aria-label="Bỏ ghim tạm"
                title="Bỏ ghim tạm"
                className="flex h-5 w-5 items-center justify-center rounded-full bg-rose-500/25 text-rose-200 hover:bg-rose-500/40 active:scale-95"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          ) : (
            <div className="pointer-events-auto mx-auto mb-2 max-w-md rounded-2xl bg-slate-900/94 p-2.5 text-white shadow-2xl backdrop-blur-md ring-1 ring-rose-400/55">
              {(() => {
                const liveVN = wgs84ToVN2000(
                  tempCoordPin.lat,
                  tempCoordPin.lon,
                  activeProvince.centralMeridian,
                  activeZone
                );
                return (
                  <>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex items-center gap-1 rounded bg-rose-500/25 px-1.5 py-0.5 text-[9.5px] font-bold text-rose-200 ring-1 ring-rose-400/40">
                            <MapPin className="h-2.5 w-2.5" />
                            GHIM TẠM
                          </span>
                          <span className="truncate text-[11px] font-bold text-white">
                            {tempCoordPin.kindLabel}
                          </span>
                        </div>
                        <div className="mt-1 truncate font-mono text-[10.5px] font-semibold text-sky-200">
                          X/N {formatCoordVN(liveVN.northing, 2)} · Y/E {formatCoordVN(liveVN.easting, 2)}
                        </div>
                        <div className="truncate font-mono text-[9.5px] text-slate-300">
                          WGS-84: {formatLatLon(tempCoordPin.lat, 6)}, {formatLatLon(tempCoordPin.lon, 6)}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setTempPinCardCollapsed(true)}
                          title="Thu gọn thẻ (vẫn giữ ghim đỏ trên bản đồ)"
                          className="h-7 rounded-lg bg-white/10 px-2 text-[10px] font-semibold text-slate-200 hover:bg-white/20 active:scale-95"
                        >
                          Thu gọn
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setTempCoordPin(null);
                            setTempPinCardCollapsed(false);
                            notify('Đã bỏ ghim định vị tạm thời');
                          }}
                          aria-label="Bỏ ghim tạm"
                          title="Bỏ ghim tạm khỏi bản đồ"
                          className="flex h-7 items-center gap-1 rounded-lg bg-rose-500/25 px-2 text-[10px] font-bold text-rose-200 ring-1 ring-rose-400/35 hover:bg-rose-500/40 active:scale-95"
                        >
                          <X className="h-3 w-3" />
                          Bỏ ghim
                        </button>
                      </div>
                    </div>

                    <div className="mt-2 grid grid-cols-3 gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setIsViewMode(false);
                          setCenterCoord({ lat: tempCoordPin.lat, lon: tempCoordPin.lon });
                          setRecenterTrigger({
                            lat: tempCoordPin.lat,
                            lon: tempCoordPin.lon,
                            zoom: 19,
                            seq: Date.now(),
                          });
                          openCreatePointDialogAt(tempCoordPin.lat, tempCoordPin.lon, {
                            source: 'manual_node',
                          });
                        }}
                        className="flex h-9 items-center justify-center gap-1 rounded-xl bg-emerald-600 px-2 text-[10.5px] font-bold text-white shadow-xs transition hover:bg-emerald-500 active:scale-[0.98]"
                      >
                        <Plus className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">Chấm nút</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const virtualPt: SurveyPoint = {
                            id: `temp_pin_${Date.now()}`,
                            order: 0,
                            name: 'Ghim tọa độ tạm',
                            nodeType: 'normal',
                            lat: tempCoordPin.lat,
                            lon: tempCoordPin.lon,
                            northing: liveVN.northing,
                            easting: liveVN.easting,
                            diameter: '',
                            material: '',
                            surface: '',
                            note: tempCoordPin.inputText,
                            timestamp: Date.now(),
                            source: 'manual_node',
                          };
                          setStakeoutTarget(virtualPt);
                          handleLocateMe();
                          notify('Đang bật dẫn đường GPS tới ghim tạm');
                        }}
                        className="flex h-9 items-center justify-center gap-1 rounded-xl bg-sky-600 px-2 text-[10.5px] font-bold text-white shadow-xs transition hover:bg-sky-500 active:scale-[0.98]"
                      >
                        <Navigation className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">Dẫn đường</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleFocusTempPin}
                        className="flex h-9 items-center justify-center gap-1 rounded-xl bg-white/15 px-2 text-[10.5px] font-bold text-white ring-1 ring-white/20 transition hover:bg-white/25 active:scale-[0.98]"
                      >
                        <Crosshair className="h-3.5 w-3.5 shrink-0 text-rose-300" />
                        <span className="truncate">Về ghim</span>
                      </button>
                    </div>
                  </>
                );
              })()}
            </div>
          )
        )}

        {/* Selected DXF Point Field Alignment & GPS Navigation Pill */}
        {selectedRefPoint && (
          <div className="pointer-events-auto mx-auto mb-2 max-w-md rounded-2xl bg-slate-900/92 p-2.5 text-white shadow-2xl backdrop-blur-md ring-1 ring-indigo-400/50">
            {(() => {
              const refVN = wgs84ToVN2000(
                selectedRefPoint.lat,
                selectedRefPoint.lon,
                activeProvince.centralMeridian,
                activeZone
              );
              return (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="rounded bg-indigo-500/30 px-1.5 py-0.5 font-mono text-[9.5px] font-bold text-indigo-200 ring-1 ring-indigo-400/40">
                          DXF
                        </span>
                        <span className="truncate text-xs font-bold text-white">
                          {selectedRefPoint.label}
                        </span>
                      </div>
                      <div className="mt-0.5 truncate font-mono text-[10px] text-sky-200">
                        X {formatCoordVN(refVN.northing, 2)} · Y {formatCoordVN(refVN.easting, 2)}
                        {selectedRefPoint.layerName ? ` · Layer ${selectedRefPoint.layerName}` : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedRefPoint(null)}
                      aria-label="Đóng điểm DXF"
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/10 text-slate-200 active:bg-white/20"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setRecenterTrigger({
                          lat: selectedRefPoint.lat,
                          lon: selectedRefPoint.lon,
                          zoom: 19,
                          seq: Date.now(),
                        });
                        setSelectedRefPoint(null);
                        notify(`Đã đưa tâm ngắm vào đúng tọa độ DXF (${selectedRefPoint.label})`);
                      }}
                      className="flex h-9 items-center justify-center gap-1.5 rounded-xl bg-white/15 px-2.5 text-[11px] font-bold text-white ring-1 ring-white/20 active:bg-white/25"
                    >
                      <Crosshair className="h-3.5 w-3.5 text-amber-300" />
                      Đặt tâm ngắm tại đây
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const virtualPt: SurveyPoint = {
                          id: `dxf_target_${Date.now()}`,
                          order: 0,
                          name: `DXF: ${selectedRefPoint.label}`.slice(0, 28),
                          nodeType: 'normal',
                          lat: selectedRefPoint.lat,
                          lon: selectedRefPoint.lon,
                          northing: refVN.northing,
                          easting: refVN.easting,
                          diameter: '',
                          material: '',
                          surface: '',
                          note: selectedRefPoint.layerName
                            ? `Layer ${selectedRefPoint.layerName}`
                            : 'Điểm thiết kế DXF',
                          timestamp: Date.now(),
                          source: 'manual_node',
                        };
                        handleStartStakeout(virtualPt);
                        setSelectedRefPoint(null);
                      }}
                      className="flex h-9 items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-2.5 text-[11px] font-bold text-slate-950 active:scale-[0.98]"
                    >
                      <Navigation className="h-3.5 w-3.5" />
                      Dẫn đường GPS
                    </button>
                  </div>
                </>
              );
            })()}
          </div>
        )}

        {repositioningPoint ? (
          <div className="pointer-events-auto mx-auto max-w-md rounded-2xl bg-white/62 p-2.5 text-slate-900 shadow-2xl backdrop-blur-md ring-1 ring-amber-400/70">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-1.5">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-amber-500 text-slate-950">
                  <Move className="h-3.5 w-3.5" />
                </span>
                <div className="min-w-0">
                  <div className="truncate text-xs font-bold text-slate-900">
                    Đang dời vị trí {repositioningPoint.name}
                  </div>
                  <div className="truncate font-mono text-[10px] tabular-nums text-slate-700">
                    {coordDisplay === 'vn2000'
                      ? `X ${formatCoordVN(crosshairVN.northing, 2)} · Y ${formatCoordVN(crosshairVN.easting, 2)}`
                      : `${formatLatLon(centerCoord.lat, 5)}, ${formatLatLon(centerCoord.lon, 5)}`}
                  </div>
                </div>
              </div>
              <span className="shrink-0 rounded-lg bg-amber-500/85 px-2 py-0.5 font-mono text-[10.5px] font-bold tabular-nums text-slate-950">
                Δ{formatDistance(haversineDistance(repositioningPoint.lat, repositioningPoint.lon, centerCoord.lat, centerCoord.lon))}
              </span>
            </div>

            <div className="mt-2 flex gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setRepositioningPoint(null);
                  notify('Đã hủy dời vị trí');
                }}
                className="flex h-10 items-center justify-center gap-1 rounded-xl bg-white/75 px-3 text-xs font-semibold text-slate-800 ring-1 ring-white/50 active:bg-white/95"
              >
                <X className="h-3.5 w-3.5" />
                Hủy
              </button>
              <button
                type="button"
                onClick={() => {
                  setRecenterTrigger({
                    lat: repositioningPoint.lat,
                    lon: repositioningPoint.lon,
                    zoom: 19,
                    seq: Date.now(),
                  });
                }}
                title="Về vị trí cũ"
                className="flex h-10 items-center justify-center gap-1 rounded-xl bg-white/75 px-2.5 text-xs font-semibold text-slate-800 ring-1 ring-white/50 active:bg-white/95"
              >
                <RotateCcw className="h-3.5 w-3.5 text-slate-700" />
                Gốc
              </button>
              <button
                type="button"
                onClick={handleConfirmReposition}
                className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-amber-500/95 text-xs font-bold text-slate-950 shadow-sm ring-1 ring-white/30 active:scale-[0.98]"
              >
                <Check className="h-4 w-4" />
                Lưu vị trí mới
              </button>
            </div>
          </div>
        ) : editingBendsResolved ? (
          <div className="pointer-events-auto mx-auto max-w-md rounded-2xl bg-white/90 p-2.5 text-slate-900 shadow-2xl backdrop-blur-md ring-1 ring-amber-400/80">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-amber-500 text-slate-950">
                  <PenLine className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <div className="truncate text-xs font-bold text-slate-950">
                    Sửa điểm uốn · {editingBendsResolved.fromPoint.name} →{' '}
                    {editingBendsResolved.toPoint.name}
                  </div>
                  <div className="truncate font-mono text-[10px] text-slate-600">
                    {editingBendsResolved.waypoints.length} điểm uốn · dài{' '}
                    {formatDistance(editingBendsResolved.lengthMeters)}
                    {selectedBendIndex !== null ? ` · đang chọn U${selectedBendIndex + 1}` : ''}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={handleExitEditPipeBends}
                className="flex h-7 shrink-0 items-center gap-1 rounded-lg bg-slate-900 px-2.5 text-[11px] font-bold text-white active:scale-95"
              >
                <Check className="h-3.5 w-3.5" />
                Xong
              </button>
            </div>

            {editingBendsResolved.waypoints.length > 0 && (
              <div className="mt-2 flex items-center gap-1 overflow-x-auto pb-0.5">
                {editingBendsResolved.waypoints.map((wp, idx) => {
                  const isSel = selectedBendIndex === idx;
                  return (
                    <button
                      key={`bend-chip-${idx}`}
                      type="button"
                      onClick={() => {
                        setSelectedBendIndex((prev) => (prev === idx ? null : idx));
                        setRecenterTrigger({ lat: wp.lat, lon: wp.lon, seq: Date.now() });
                      }}
                      className={`shrink-0 rounded-lg px-2 py-1 font-mono text-[10.5px] font-bold transition ${
                        isSel
                          ? 'bg-amber-500 text-slate-950 ring-2 ring-amber-200'
                          : 'bg-slate-100 text-slate-700 ring-1 ring-slate-200 active:bg-slate-200'
                      }`}
                    >
                      U{idx + 1}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="mt-2 flex gap-1.5">
              {selectedBendIndex !== null &&
              selectedBendIndex < editingBendsResolved.waypoints.length ? (
                <>
                  <button
                    type="button"
                    onClick={() => setSelectedBendIndex(null)}
                    className="flex h-10 items-center justify-center rounded-xl bg-white px-2.5 text-xs font-semibold text-slate-700 ring-1 ring-slate-200 active:bg-slate-100"
                  >
                    Bỏ chọn
                  </button>
                  <button
                    type="button"
                    onClick={handleDeleteSelectedBend}
                    className="flex h-10 items-center justify-center gap-1 rounded-xl bg-rose-50 px-2.5 text-xs font-semibold text-rose-700 ring-1 ring-rose-200 active:bg-rose-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Xóa U{selectedBendIndex + 1}
                  </button>
                  <button
                    type="button"
                    onClick={handleMoveSelectedBendToCrosshair}
                    className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-amber-500 text-xs font-bold text-slate-950 shadow-sm active:scale-[0.98]"
                  >
                    <Move className="h-3.5 w-3.5" />
                    Dời U{selectedBendIndex + 1} về tâm
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={handleInsertBendAtCrosshair}
                  className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-amber-500 text-xs font-bold text-slate-950 shadow-sm active:scale-[0.98]"
                >
                  <Plus className="h-4 w-4" />
                  Thêm điểm uốn tại tâm ngắm
                </button>
              )}
            </div>
          </div>
        ) : rulerActive ? (
          <div className="pointer-events-auto mx-auto max-w-md rounded-2xl bg-white/85 p-2.5 text-slate-900 shadow-2xl backdrop-blur-md ring-1 ring-amber-400/80">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-amber-500 text-slate-950">
                  <Ruler className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <div className="flex items-baseline gap-1.5">
                    <span className="font-mono text-sm font-extrabold tabular-nums text-slate-950">
                      {formatDistance(
                        rulerPoints.length > 0 ? rulerStats.liveTotalLength : 0
                      )}
                    </span>
                    {rulerPoints.length >= 3 && (
                      <span className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-900">
                        S = {formatArea(rulerStats.areaM2)}
                      </span>
                    )}
                  </div>
                  <div className="truncate font-mono text-[10px] text-slate-600">
                    {rulerPoints.length === 0
                      ? 'Đặt tâm ngắm vào điểm đầu rồi bấm "+ Mốc"'
                      : `${rulerPoints.length} mốc · đoạn cuối +${formatDistance(rulerStats.liveSegment)}`}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={handleToggleRulerMode}
                aria-label="Đóng thước đo"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-200/80 text-slate-700 hover:bg-slate-300"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-2 flex gap-1.5">
              <button
                type="button"
                onClick={() => setRulerPoints((prev) => prev.slice(0, -1))}
                disabled={rulerPoints.length === 0}
                className="flex h-10 items-center justify-center gap-1 rounded-xl bg-white px-2.5 text-xs font-semibold text-slate-700 ring-1 ring-slate-200 active:bg-slate-100 disabled:opacity-40"
              >
                <Undo2 className="h-3.5 w-3.5" />
                Lùi
              </button>
              <button
                type="button"
                onClick={() => setRulerPoints([])}
                disabled={rulerPoints.length === 0}
                className="flex h-10 items-center justify-center gap-1 rounded-xl bg-white px-2.5 text-xs font-semibold text-rose-700 ring-1 ring-rose-200 active:bg-rose-50 disabled:opacity-40"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Xóa
              </button>
              <button
                type="button"
                onClick={handleAddRulerPoint}
                title="Đặt mốc đo tại tâm ngắm (Phím tắt: Space)"
                className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-amber-500 text-xs font-bold text-slate-950 shadow-sm active:scale-[0.98]"
              >
                <Plus className="h-4 w-4" />
                <span>+ Mốc đo</span>
                <span className="hidden rounded bg-slate-950/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-950 sm:inline">
                  Space
                </span>
              </button>
            </div>
          </div>
        ) : insertModeActive ? (
          <div className="pointer-events-auto mx-auto max-w-md rounded-2xl bg-white/88 p-2.5 text-slate-900 shadow-2xl backdrop-blur-md ring-1 ring-emerald-500/80">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-600 text-white">
                  <GitCommitHorizontal className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <div className="truncate text-xs font-bold text-slate-950">
                    {resolvedInsertTarget
                      ? `Chèn vào ống ${resolvedInsertTarget.from.name} → ${resolvedInsertTarget.to.name}`
                      : 'Chèn nút vào giữa ống'}
                  </div>
                  <div className="truncate text-[10px] text-slate-600">
                    {resolvedInsertTarget
                      ? `${resolvedInsertTarget.routeLabel} (${resolvedInsertTarget.insertIndex}/${resolvedInsertTarget.totalSegments}) · chạm đoạn ống khác để đổi`
                      : isUnified
                        ? 'Cần vẽ ít nhất 1 đoạn ống'
                        : 'Cần ít nhất 2 điểm nối tuyến'}
                  </div>
                </div>
              </div>
              {resolvedInsertTarget && resolvedInsertTarget.totalSegments > 1 && (
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleStepInsertSegment(-1)}
                    aria-label="Đoạn trước"
                    className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-100 text-slate-700 ring-1 ring-slate-200 active:bg-slate-200"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleStepInsertSegment(1)}
                    aria-label="Đoạn sau"
                    className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-100 text-slate-700 ring-1 ring-slate-200 active:bg-slate-200"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              )}
            </div>

            <div className="mt-2 flex gap-1.5">
              <button
                type="button"
                onClick={handleToggleInsertMode}
                className="flex h-10 items-center justify-center gap-1 rounded-xl bg-white px-3 text-xs font-semibold text-slate-700 ring-1 ring-slate-200 active:bg-slate-100"
              >
                <X className="h-3.5 w-3.5" />
                Hủy
              </button>
              <button
                type="button"
                onClick={handleTriggerInsertAtCrosshair}
                disabled={!resolvedInsertTarget}
                className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 text-xs font-bold text-white shadow-sm active:scale-[0.98] disabled:opacity-45"
              >
                <GitCommitHorizontal className="h-4 w-4" />
                Chèn nút tại đây
              </button>
            </div>
          </div>
        ) : connectPipeActive ? (
          <div className="pointer-events-auto mx-auto max-w-md rounded-2xl bg-white/92 p-2.5 text-slate-900 shadow-2xl backdrop-blur-md ring-1 ring-teal-500/80">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-teal-600 text-white">
                  <Link2 className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-xs font-bold text-slate-950">
                      {connectFromPoint
                        ? `Từ ${connectFromPoint.name} → chạm nút đích`
                        : 'Vẽ ống nối liên hoàn'}
                    </span>
                    {connectFromPoint && (
                      <span className="shrink-0 rounded bg-teal-50 px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums text-teal-800 ring-1 ring-teal-200">
                        {formatDistance(connectLiveLengthMeters)}
                      </span>
                    )}
                  </div>
                  <div className="truncate text-[10px] text-slate-600">
                    {connectFromPoint
                      ? connectWaypoints.length > 0
                        ? `Đã uốn ${connectWaypoints.length} điểm · kéo tâm ngắm thêm điểm uốn hoặc chạm nút đích`
                        : 'Kéo tâm ngắm bấm "+ Điểm uốn" hoặc chạm thẳng nút đích'
                      : `Chạm nút đầu trên bản đồ · Đã có ${(activeProject.pipeLinks || []).length} đoạn ống`}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={handleToggleConnectPipeMode}
                aria-label="Đóng chế độ vẽ ống"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-200/80 text-slate-700 hover:bg-slate-300"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Inline compact pipe spec dropdowns */}
            <div className="mt-2 grid grid-cols-3 gap-1.5">
              <div className="relative flex items-center">
                {getPipeDiameterColor(pipeAttrs.diameter) && (
                  <span
                    className="pointer-events-none absolute left-1.5 h-2.5 w-2.5 rounded-full ring-1 ring-slate-400/80"
                    style={{ backgroundColor: getPipeDiameterColor(pipeAttrs.diameter) }}
                  />
                )}
                <select
                  aria-label="Đường kính ống"
                  value={pipeAttrs.diameter}
                  onChange={(e) =>
                    setPipeAttrs((prev) => ({
                      ...prev,
                      diameter: e.target.value as PipeDiameter,
                    }))
                  }
                  className={`h-8 w-full rounded-lg border border-slate-200 bg-white pr-1.5 text-[11px] font-semibold text-slate-900 focus:border-teal-600 focus:outline-none ${
                    getPipeDiameterColor(pipeAttrs.diameter) ? 'pl-5' : 'px-1.5'
                  }`}
                >
                  <option value="">ĐK: trống</option>
                  {PIPE_DIAMETERS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              <select
                aria-label="Vật liệu ống"
                value={pipeAttrs.material}
                onChange={(e) =>
                  setPipeAttrs((prev) => ({
                    ...prev,
                    material: e.target.value as PipeMaterial,
                  }))
                }
                className="h-8 w-full rounded-lg border border-slate-200 bg-white px-1.5 text-[11px] font-semibold text-slate-900 focus:border-teal-600 focus:outline-none"
              >
                <option value="">VL: trống</option>
                {PIPE_MATERIALS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
              <select
                aria-label="Lớp phủ mặt đường"
                value={pipeAttrs.surface}
                onChange={(e) =>
                  setPipeAttrs((prev) => ({
                    ...prev,
                    surface: e.target.value as SurfaceType,
                  }))
                }
                className="h-8 w-full rounded-lg border border-slate-200 bg-white px-1.5 text-[11px] font-semibold text-slate-900 focus:border-teal-600 focus:outline-none"
              >
                <option value="">Phủ: trống</option>
                {getAllSurfaces(customSurfaces).map((s) => (
                  <option key={s.type} value={s.type}>
                    {s.shortLabel}
                  </option>
                ))}
              </select>
            </div>

            <div className="mt-2 flex gap-1.5">
              {connectFromPoint ? (
                <>
                  <button
                    type="button"
                    onClick={handleBreakPipeChain}
                    className="flex h-10 shrink-0 items-center justify-center gap-1 rounded-xl bg-slate-100 px-2.5 text-[11.5px] font-semibold text-slate-700 ring-1 ring-slate-200 active:bg-slate-200 whitespace-nowrap"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Ngắt chuỗi
                  </button>
                  {connectWaypoints.length > 0 && (
                    <button
                      type="button"
                      onClick={handleUndoPipeBend}
                      title="Lùi lại 1 điểm uốn (Ctrl+Z / U / Backspace)"
                      className="flex h-10 shrink-0 items-center justify-center gap-1 rounded-xl bg-amber-50 px-2.5 text-[11.5px] font-semibold text-amber-800 ring-1 ring-amber-200 active:bg-amber-100 whitespace-nowrap"
                    >
                      <Undo2 className="h-3.5 w-3.5" />
                      Lùi
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleAddPipeBend}
                    title="Thêm điểm uốn tại tâm ngắm (Phím tắt: Space)"
                    className="flex h-10 flex-1 items-center justify-center gap-1 rounded-xl bg-teal-600 px-2.5 text-xs font-bold text-white shadow-sm active:scale-[0.98] whitespace-nowrap"
                  >
                    <Plus className="h-4 w-4" />
                    Điểm uốn{connectWaypoints.length > 0 ? ` (${connectWaypoints.length})` : ''}
                    <span className="hidden rounded bg-white/20 px-1 py-0.5 font-mono text-[9.5px] font-semibold text-teal-50 sm:inline">
                      Space
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={handleToggleConnectPipeMode}
                    className="flex h-10 shrink-0 items-center justify-center gap-1 rounded-xl bg-slate-900 px-3 text-xs font-bold text-white active:scale-[0.98]"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Xong
                  </button>
                </>
              ) : (
                <>
                  {lastCreatedLinkId && (
                    <button
                      type="button"
                      onClick={() => handleSelectPipeLink(lastCreatedLinkId)}
                      className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-teal-50 px-3 text-xs font-bold text-teal-800 ring-1 ring-teal-300 active:bg-teal-100"
                    >
                      <Camera className="h-3.5 w-3.5" />
                      Ảnh / Sửa ống vừa vẽ
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleToggleConnectPipeMode}
                    className={`flex h-10 items-center justify-center gap-1.5 rounded-xl bg-teal-600 px-4 text-xs font-bold text-white shadow-sm active:scale-[0.98] ${
                      lastCreatedLinkId ? 'shrink-0' : 'flex-1'
                    }`}
                  >
                    <Check className="h-4 w-4" />
                    Xong
                  </button>
                </>
              )}
            </div>
          </div>
        ) : copyPipeStyleActive ? (
          <div className="pointer-events-auto mx-auto max-w-md rounded-2xl bg-white/92 p-2.5 text-slate-900 shadow-2xl backdrop-blur-md ring-1 ring-indigo-500/80">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-white">
                  <Paintbrush className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-xs font-bold text-slate-950">
                      {copiedPipeStyle
                        ? `Mẫu: ${copiedPipeStyle.sourceLabel}`
                        : 'Sao chép thuộc tính ống'}
                    </span>
                    {copyPipeAppliedCount > 0 && (
                      <span className="shrink-0 rounded-md bg-indigo-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-indigo-800">
                        Đã dán {copyPipeAppliedCount}
                      </span>
                    )}
                  </div>
                  <div className="truncate text-[10px] text-slate-600">
                    {copiedPipeStyle
                      ? [
                          copiedPipeStyle.diameter || 'ĐK trống',
                          copiedPipeStyle.material || 'VL trống',
                          copiedPipeStyle.surface
                            ? getSurfaceMeta(copiedPipeStyle.surface, customSurfaces).shortLabel
                            : 'Lớp phủ trống',
                          typeof copiedPipeStyle.burialDepth === 'number'
                            ? `Sâu ${copiedPipeStyle.burialDepth}m`
                            : 'Sâu trống',
                        ].join(' · ')
                      : 'Chạm vào 1 đoạn ống trên bản đồ để lấy thuộc tính mẫu'}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={handleToggleCopyPipeStyleMode}
                aria-label="Đóng sao chép thuộc tính"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-200/80 text-slate-700 hover:bg-slate-300"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {copiedPipeStyle && (
              <div className="mt-2 grid grid-cols-4 gap-1">
                {(
                  [
                    { key: 'diameter', label: 'Đường kính' },
                    { key: 'material', label: 'Vật liệu' },
                    { key: 'surface', label: 'Lớp phủ' },
                    { key: 'burialDepth', label: 'Độ sâu' },
                  ] as const
                ).map((item) => {
                  const checked = copyPipeFields[item.key];
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() =>
                        setCopyPipeFields((prev) => ({ ...prev, [item.key]: !prev[item.key] }))
                      }
                      className={`h-7 rounded-lg px-1 text-[10.5px] font-semibold transition ring-1 ${
                        checked
                          ? 'bg-indigo-50 text-indigo-800 ring-indigo-300'
                          : 'bg-slate-100 text-slate-400 ring-slate-200 line-through'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="mt-2 flex gap-1.5">
              {copiedPipeStyle ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setCopiedPipeStyle(null);
                      setCopyPipeAppliedCount(0);
                      notify('Chạm vào đoạn ống khác để lấy mẫu mới');
                    }}
                    className="flex h-10 shrink-0 items-center justify-center gap-1 rounded-xl bg-white px-2.5 text-xs font-semibold text-slate-700 ring-1 ring-slate-200 active:bg-slate-100 whitespace-nowrap"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Đổi mẫu
                  </button>
                  <button
                    type="button"
                    onClick={handleApplyCopiedStyleToAllPipes}
                    className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3 text-xs font-bold text-white shadow-sm active:scale-[0.98] whitespace-nowrap"
                  >
                    <Paintbrush className="h-3.5 w-3.5" />
                    Dán tất cả ống
                  </button>
                  <button
                    type="button"
                    onClick={handleToggleCopyPipeStyleMode}
                    className="flex h-10 shrink-0 items-center justify-center gap-1 rounded-xl bg-slate-900 px-3 text-xs font-bold text-white active:scale-[0.98]"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Xong
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={handleToggleCopyPipeStyleMode}
                  className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 text-xs font-bold text-white active:scale-[0.98]"
                >
                  <X className="h-4 w-4" />
                  Đóng
                </button>
              )}
            </div>
          </div>
        ) : isViewMode ? (
        <div className="pointer-events-auto mx-auto flex max-w-md items-center justify-between gap-2 rounded-2xl bg-white/62 p-1.5 text-slate-900 shadow-2xl backdrop-blur-md ring-1 ring-white/50">
          <div className="flex rounded-xl bg-slate-900/10 p-0.5 ring-1 ring-slate-900/10">
            <button
              type="button"
              onClick={() => handleToggleViewMode(false)}
              className="flex h-8 items-center gap-1 rounded-lg px-2.5 text-[11.5px] font-semibold text-slate-800 whitespace-nowrap transition active:scale-[0.97]"
            >
              <PenLine className="h-3.5 w-3.5" />
              Vẽ
            </button>
            <button
              type="button"
              onClick={() => handleToggleViewMode(true)}
              className="flex h-8 items-center gap-1 rounded-lg bg-slate-900 px-2.5 text-[11.5px] font-bold text-white shadow-xs whitespace-nowrap transition"
            >
              <Hand className="h-3.5 w-3.5" />
              Xem
            </button>
          </div>
          <button
            type="button"
            onClick={() => {
              setProjectsSheetTab('points');
              setShowProjectsModal(true);
            }}
            title="Mở danh sách nút & ống"
            className={`min-w-0 truncate rounded-lg bg-white/65 px-2.5 py-1.5 font-mono text-[11px] font-bold tabular-nums whitespace-nowrap underline underline-offset-2 active:opacity-70 ${
              isStandaloneActive
                ? 'text-violet-900 decoration-violet-700/60'
                : 'text-sky-900 decoration-sky-700/60'
            }`}
          >
            {isUnified ? (
              <>
                {formatDistance(networkQty?.totalLength || 0)}{' '}
                <span className="font-semibold text-slate-800">
                  · {activePoints.length} nút · {(activeProject.pipeLinks || []).length} ống
                </span>
              </>
            ) : isStandaloneActive ? (
              <>
                Điểm rời{' '}
                <span className="font-semibold text-slate-800">· {activePoints.length}đ</span>
              </>
            ) : (
              <>
                {formatDistance(routeStats.totalLength)}{' '}
                <span className="font-semibold text-slate-800">· {activePoints.length}đ</span>
              </>
            )}
          </button>
        </div>
        ) : isMobileLandscape ? (
          <div className="flex items-end justify-between gap-2 pl-[max(0.25rem,env(safe-area-inset-left))] pr-[max(0.25rem,env(safe-area-inset-right))] pb-0.5">
            {/* Bottom-Left Corner Cluster (Left Thumb): Compact Square Utility Tiles */}
            <div className="pointer-events-auto flex flex-col items-start gap-1">
              {!isUnified && activeBranch && (
                <button
                  type="button"
                  onClick={handleFinishBranch}
                  className="inline-flex h-6 items-center gap-1 rounded-lg bg-emerald-500 px-2 text-[10px] font-bold text-slate-950 shadow-md active:scale-95"
                >
                  <Check className="h-3 w-3" />
                  Xong {activeBranch.name}
                </button>
              )}
              <div className="flex items-center gap-1 rounded-2xl bg-slate-900/68 p-1 shadow-xl backdrop-blur-md ring-1 ring-white/20">
                <button
                  type="button"
                  onClick={() => {
                    if (mode === 'crosshair') {
                      setMode('auto');
                    } else {
                      if (recordingState !== 'idle') {
                        notify('Kết thúc ghi trước khi đổi.', 'warn');
                        return;
                      }
                      setMode('crosshair');
                    }
                  }}
                  title={mode === 'crosshair' ? 'Đang: Tâm ngắm (chạm để chuyển GPS)' : 'Đang: GPS (chạm để chuyển Tâm ngắm)'}
                  className={`flex h-[42px] w-[42px] flex-col items-center justify-center gap-0.5 rounded-xl text-[9px] font-bold leading-none transition active:scale-95 ${
                    mode === 'crosshair'
                      ? 'bg-white/92 text-slate-900 shadow-xs'
                      : 'bg-emerald-500/90 text-slate-950 shadow-xs'
                  }`}
                >
                  {mode === 'crosshair' ? (
                    <Crosshair className="h-4 w-4 text-sky-600" />
                  ) : (
                    <Navigation className="h-4 w-4 text-slate-950" />
                  )}
                  <span>{mode === 'crosshair' ? 'Tâm' : 'GPS'}</span>
                </button>

                {(isUnified || !isStandaloneActive) && (
                  <button
                    type="button"
                    onClick={() => setShowPipeSheet(true)}
                    title="Chọn mặc định ống (đường kính, vật liệu, lớp phủ)"
                    className="flex h-[42px] w-[42px] flex-col items-center justify-center gap-1 rounded-xl bg-white/85 px-0.5 text-[9px] font-bold leading-none text-slate-900 transition active:scale-95"
                  >
                    <span
                      className="h-3.5 w-3.5 shrink-0 rounded-full ring-1.5 ring-slate-900/30"
                      style={{
                        backgroundColor:
                          getPipeDiameterColor(pipeAttrs.diameter) ||
                          (pipeAttrs.surface
                            ? getSurfaceMeta(pipeAttrs.surface, customSurfaces).color
                            : '#94A3B8'),
                      }}
                    />
                    <span className="max-w-full truncate font-mono text-[8.5px] leading-tight">
                      {pipeAttrs.diameter || pipeAttrs.material || 'Ống'}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setProjectsSheetTab('points');
                    setShowProjectsModal(true);
                  }}
                  title="Danh sách nút & ống"
                  className={`relative flex h-[42px] w-[42px] flex-col items-center justify-center gap-0.5 rounded-xl text-[9px] font-bold leading-none transition active:scale-95 ${
                    isStandaloneActive
                      ? 'bg-violet-100/92 text-violet-950'
                      : 'bg-sky-100/92 text-sky-950'
                  }`}
                >
                  <List className={`h-4 w-4 ${isStandaloneActive ? 'text-violet-800' : 'text-sky-800'}`} />
                  <span>{isUnified ? 'Nút' : 'Điểm'}</span>
                  {activePoints.length > 0 && (
                    <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-slate-900 px-1 font-mono text-[8px] font-bold text-white ring-1 ring-white">
                      {activePoints.length > 99 ? '99+' : activePoints.length}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setPhotoTargetPoint(
                      activePoints.length > 0 ? activePoints[activePoints.length - 1] : null
                    );
                    setShowPhotoModal(true);
                  }}
                  title="Chụp ảnh hiện trường gắn tọa độ VN-2000"
                  className="flex h-[42px] w-[42px] flex-col items-center justify-center gap-0.5 rounded-xl bg-white/85 text-[9px] font-bold leading-none text-slate-900 transition active:scale-95"
                >
                  <Camera className="h-4 w-4 text-slate-700" />
                  <span>Ảnh</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleToggleViewMode(true)}
                  title="Chuyển sang chế độ xem bản đồ"
                  className="flex h-[42px] w-[42px] flex-col items-center justify-center gap-0.5 rounded-xl bg-slate-800/95 text-[9px] font-bold leading-none text-white ring-1 ring-white/20 transition active:scale-95"
                >
                  <Hand className="h-4 w-4 text-sky-300" />
                  <span>Xem</span>
                </button>
              </div>
            </div>

            {/* Bottom-Right Corner Cluster (Right Thumb): Primary Plotting Square Tiles */}
            <div className="pointer-events-auto flex items-end gap-1 rounded-2xl bg-slate-900/68 p-1 shadow-xl backdrop-blur-md ring-1 ring-white/20">
              {mode === 'crosshair' ? (
                <>
                  <button
                    type="button"
                    onClick={() => setShowNodeSheet(true)}
                    title="Chọn nhanh loại nút / van / phụ kiện"
                    className="flex h-[42px] w-[42px] flex-col items-center justify-center gap-0.5 rounded-xl bg-slate-800/95 text-[9px] font-bold leading-none text-white ring-1 ring-white/15 transition active:scale-95"
                  >
                    <Wrench className={`h-4 w-4 ${isStandaloneActive ? 'text-violet-300' : 'text-sky-300'}`} />
                    <span>Loại</span>
                  </button>
                  {isUnified && (
                    <button
                      type="button"
                      onClick={handleToggleConnectPipeMode}
                      title="Vẽ ống nối giữa các nút"
                      className="flex h-[42px] w-[42px] flex-col items-center justify-center gap-0.5 rounded-xl bg-teal-600/95 text-[9px] font-bold leading-none text-white ring-1 ring-white/20 transition active:scale-95"
                    >
                      <Link2 className="h-4 w-4" />
                      <span>Vẽ ống</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleDropManualVertex}
                    title={`Chấm nút (${nextPointName(activeProject, 'normal')}) tại tâm ngắm`}
                    className={`flex h-[48px] w-[52px] flex-col items-center justify-center gap-0.5 rounded-xl text-[10px] font-extrabold leading-none text-white shadow-md ring-1 ring-white/30 transition active:scale-95 ${
                      isStandaloneActive ? 'bg-violet-600' : 'bg-sky-600'
                    }`}
                  >
                    {isStandaloneActive ? (
                      <MapPin className="h-4.5 w-4.5" />
                    ) : (
                      <Plus className="h-5 w-5 stroke-[2.6]" />
                    )}
                    <span className="max-w-[46px] truncate font-mono">
                      {nextPointName(activeProject, 'normal')}
                    </span>
                  </button>
                </>
              ) : !isUnified && isStandaloneActive ? (
                <>
                  <button
                    type="button"
                    onClick={() => setShowNodeSheet(true)}
                    title="Chọn loại nút"
                    className="flex h-[42px] w-[42px] flex-col items-center justify-center gap-0.5 rounded-xl bg-slate-800/95 text-[9px] font-bold leading-none text-white ring-1 ring-white/15 transition active:scale-95"
                  >
                    <Wrench className="h-4 w-4 text-violet-300" />
                    <span>Loại</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDropGpsStandalone}
                    title="Chấm điểm rời tại GPS"
                    className="flex h-[48px] w-[52px] flex-col items-center justify-center gap-0.5 rounded-xl bg-violet-600 text-[9.5px] font-extrabold leading-none text-white shadow-md ring-1 ring-white/30 transition active:scale-95"
                  >
                    <MapPin className="h-4.5 w-4.5" />
                    <span>GPS</span>
                  </button>
                </>
              ) : recordingState === 'idle' ? (
                <>
                  <button
                    type="button"
                    onClick={() => startAutoRecording(true)}
                    title="Mô phỏng ghi GPS"
                    className="flex h-[42px] w-[42px] flex-col items-center justify-center gap-0.5 rounded-xl bg-white/88 text-[9px] font-bold leading-none text-slate-900 transition active:scale-95"
                  >
                    <Route className="h-4 w-4 text-sky-700" />
                    <span>Thử</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => startAutoRecording(false)}
                    title="Bắt đầu ghi GPS tự động"
                    className="flex h-[42px] w-[44px] flex-col items-center justify-center gap-0.5 rounded-xl bg-teal-600 text-[9px] font-bold leading-none text-white ring-1 ring-white/20 transition active:scale-95"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    <span>Ghi</span>
                  </button>
                  {isUnified && (
                    <button
                      type="button"
                      onClick={handleDropGpsStandalone}
                      title="Chấm 1 nút ngay tại vị trí GPS"
                      className="flex h-[48px] w-[52px] flex-col items-center justify-center gap-0.5 rounded-xl bg-sky-600 text-[9.5px] font-extrabold leading-none text-white shadow-md ring-1 ring-white/30 transition active:scale-95"
                    >
                      <MapPin className="h-4.5 w-4.5" />
                      <span>GPS</span>
                    </button>
                  )}
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={togglePauseRecording}
                    title={recordingState === 'recording' ? 'Tạm dừng ghi' : 'Tiếp tục ghi'}
                    className="flex h-[44px] w-[44px] flex-col items-center justify-center gap-0.5 rounded-xl bg-amber-500 text-[9px] font-bold leading-none text-slate-950 transition active:scale-95"
                  >
                    {recordingState === 'recording' ? (
                      <Pause className="h-4 w-4 fill-current" />
                    ) : (
                      <Play className="h-4 w-4 fill-current" />
                    )}
                    <span>{recordingState === 'recording' ? 'Dừng' : 'Tiếp'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowNodeSheet(true)}
                    title="Chèn nút đặc biệt"
                    className="flex h-[44px] w-[44px] flex-col items-center justify-center gap-0.5 rounded-xl bg-slate-800 text-[9px] font-bold leading-none text-white ring-1 ring-white/15 transition active:scale-95"
                  >
                    <Wrench className="h-4 w-4 text-sky-300" />
                    <span>Nút</span>
                  </button>
                  <button
                    type="button"
                    onClick={finishAutoRecording}
                    title="Kết thúc ghi GPS"
                    className="flex h-[46px] w-[48px] flex-col items-center justify-center gap-0.5 rounded-xl bg-rose-600 text-[9.5px] font-extrabold leading-none text-white ring-1 ring-white/25 transition active:scale-95"
                  >
                    <Square className="h-3.5 w-3.5 fill-current" />
                    <span>Xong</span>
                  </button>
                </>
              )}
            </div>
          </div>
        ) : (
        <div className="pointer-events-auto mx-auto max-w-md rounded-2xl bg-white/48 p-2 text-slate-900 shadow-2xl backdrop-blur-md ring-1 ring-white/45">
          {!isUnified && activeBranch && (
            <div className="mb-1.5 flex items-center justify-between gap-2 rounded-xl bg-slate-900/86 px-2.5 py-1.5 text-white shadow-sm ring-1 ring-white/15">
              <div className="min-w-0 truncate text-[11px] font-semibold">
                <span className="text-sky-300">Đang vẽ:</span>{' '}
                <span>{activeBranch.name}</span>{' '}
                <span className="font-mono text-slate-300">({activePoints.length}đ)</span>
              </div>
              <button
                type="button"
                onClick={handleFinishBranch}
                className="flex h-7 shrink-0 items-center gap-1 rounded-lg bg-emerald-500 px-2.5 text-[11px] font-bold text-slate-950 shadow-xs active:scale-[0.97] whitespace-nowrap"
              >
                <Check className="h-3.5 w-3.5" />
                Xong nhánh
              </button>
            </div>
          )}

          {/* Legacy Connect vs Standalone Toggle Bar (hidden in unified node-first mode) */}
          {!isUnified && (
            <div className="mb-1.5 grid grid-cols-2 gap-1 rounded-xl bg-white/42 p-0.5 ring-1 ring-white/35">
              <button
                type="button"
                onClick={() => handleToggleStandaloneMode(false)}
                className={`flex h-7 items-center justify-center gap-1 rounded-lg px-2 text-[11px] font-semibold whitespace-nowrap transition ${
                  !isStandaloneActive
                    ? 'bg-sky-600 text-white shadow-xs'
                    : 'text-slate-800 active:bg-white/60'
                }`}
              >
                <Link2 className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">
                  {activeBranch ? activeBranch.name : 'Nối tuyến'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => handleToggleStandaloneMode(true)}
                className={`flex h-7 items-center justify-center gap-1 rounded-lg px-2 text-[11px] font-semibold whitespace-nowrap transition ${
                  isStandaloneActive
                    ? 'bg-violet-600 text-white shadow-xs'
                    : 'text-slate-800 active:bg-white/60'
                }`}
              >
                <MapPin className="h-3.5 w-3.5 shrink-0" />
                <span>
                  Điểm rời{activeStandalonePoints.length > 0 ? ` (${activeStandalonePoints.length})` : ''}
                </span>
              </button>
            </div>
          )}

          {/* Row 1: Mode Switch + Distance Summary + View Toggle */}
          <div className="flex items-center justify-between gap-1.5 pb-1.5">
            <div className="flex shrink-0 rounded-lg bg-white/38 p-0.5 ring-1 ring-white/30">
              <button
                type="button"
                onClick={() => {
                  if (recordingState !== 'idle') {
                    notify('Kết thúc ghi trước khi đổi.', 'warn');
                    return;
                  }
                  setMode('crosshair');
                }}
                className={`h-7 rounded-md px-2 text-[11px] font-semibold whitespace-nowrap transition ${
                  mode === 'crosshair' ? 'bg-white/85 text-slate-900 shadow-xs' : 'text-slate-800'
                }`}
              >
                Tâm ngắm
              </button>
              <button
                type="button"
                onClick={() => setMode('auto')}
                className={`h-7 rounded-md px-2 text-[11px] font-semibold whitespace-nowrap transition ${
                  mode === 'auto' ? 'bg-white/85 text-slate-900 shadow-xs' : 'text-slate-800'
                }`}
              >
                GPS
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                setProjectsSheetTab('points');
                setShowProjectsModal(true);
              }}
              title="Mở danh sách nút & ống"
              className={`min-w-0 truncate rounded-lg bg-white/45 px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums whitespace-nowrap underline underline-offset-2 active:opacity-70 ${
                isStandaloneActive
                  ? 'text-violet-900 decoration-violet-700/60'
                  : 'text-sky-900 decoration-sky-700/60'
              }`}
            >
              {isUnified ? (
                <>
                  {formatDistance(networkQty?.totalLength || 0)}{' '}
                  <span className="font-semibold text-slate-800">
                    · {activePoints.length} nút · {(activeProject.pipeLinks || []).length} ống
                  </span>
                </>
              ) : isStandaloneActive ? (
                <>
                  Điểm rời{' '}
                  <span className="font-semibold text-slate-800">
                    · {activePoints.length}đ
                  </span>
                </>
              ) : (
                <>
                  {formatDistance(routeStats.totalLength)}{' '}
                  <span className="font-semibold text-slate-800">
                    · {activePoints.length}đ
                  </span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => handleToggleViewMode(true)}
              title="Chuyển sang chế độ xem bản đồ"
              className="flex h-7 shrink-0 items-center gap-1 rounded-lg bg-slate-900/82 px-2.5 text-[11px] font-semibold text-white shadow-xs ring-1 ring-white/20 whitespace-nowrap transition active:scale-[0.97]"
            >
              <Hand className="h-3 w-3" />
              Xem
            </button>
          </div>

          {/* Row 2: Primary Action */}
          {mode === 'crosshair' ? (
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={handleDropManualVertex}
                title="Chấm nút tại tâm ngắm (phím Cách / Space)"
                className={`flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl text-sm font-bold text-white shadow-sm ring-1 ring-white/25 backdrop-blur-sm transition active:scale-[0.98] ${
                  isStandaloneActive ? 'bg-violet-600/88' : 'bg-sky-600/88'
                }`}
              >
                {isStandaloneActive ? (
                  <MapPin className="h-4.5 w-4.5" />
                ) : (
                  <Plus className="h-4.5 w-4.5" />
                )}
                <span>
                  {isUnified
                    ? `Chấm nút (${nextPointName(activeProject, 'normal')})`
                    : isStandaloneActive
                      ? `Chấm điểm rời (${nextPointName(activeProject, 'normal')})`
                      : `Chấm điểm (${nextPointName(activeProject, 'normal')})`}
                </span>
                <kbd className="hidden sm:inline-block rounded bg-white/20 px-1.5 py-0.5 font-mono text-[10px] font-semibold leading-none text-white/90">
                  Space
                </kbd>
              </button>
              {isUnified && (
                <button
                  type="button"
                  onClick={handleToggleConnectPipeMode}
                  className="flex h-11 items-center justify-center gap-1 rounded-xl bg-teal-600/90 px-3 text-xs font-bold text-white shadow-sm ring-1 ring-white/20 backdrop-blur-sm active:scale-[0.98] whitespace-nowrap"
                >
                  <Link2 className="h-3.5 w-3.5" />
                  Vẽ ống
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowNodeSheet(true)}
                className="flex h-11 items-center justify-center gap-1 rounded-xl bg-slate-900/76 px-3 text-xs font-semibold text-white ring-1 ring-white/15 backdrop-blur-sm active:scale-[0.98] whitespace-nowrap"
              >
                <Wrench className={`h-3.5 w-3.5 ${isStandaloneActive ? 'text-violet-300' : 'text-sky-300'}`} />
                Loại
              </button>
            </div>
          ) : !isUnified && isStandaloneActive ? (
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={handleDropGpsStandalone}
                className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-violet-600/88 text-sm font-bold text-white shadow-sm ring-1 ring-white/25 backdrop-blur-sm transition active:scale-[0.98]"
              >
                <MapPin className="h-4.5 w-4.5" />
                Chấm điểm rời tại GPS ({nextPointName(activeProject, 'normal')})
              </button>
              <button
                type="button"
                onClick={() => setShowNodeSheet(true)}
                className="flex h-11 items-center justify-center gap-1 rounded-xl bg-slate-900/76 px-3 text-xs font-semibold text-white ring-1 ring-white/15 backdrop-blur-sm active:scale-[0.98] whitespace-nowrap"
              >
                <Wrench className="h-3.5 w-3.5 text-violet-300" />
                Loại
              </button>
            </div>
          ) : recordingState === 'idle' ? (
            <div className="space-y-1.5">
              {isUnified && (
                <label className="flex cursor-pointer items-center justify-between rounded-lg bg-white/55 px-2.5 py-1 text-[11px] font-semibold text-slate-800 ring-1 ring-white/40">
                  <span className="flex items-center gap-1.5">
                    <Link2 className="h-3.5 w-3.5 text-teal-700" />
                    Tự nối ống khi ghi GPS liên tục
                  </span>
                  <input
                    type="checkbox"
                    checked={autoConnectOnGps}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setAutoConnectOnGps(next);
                      try {
                        localStorage.setItem('thuylo_auto_connect_gps', next ? '1' : '0');
                      } catch {
                        // ignore
                      }
                    }}
                    className="h-4 w-4 accent-teal-600"
                  />
                </label>
              )}
              <div className="flex gap-1.5">
                {isUnified && (
                  <button
                    type="button"
                    onClick={handleDropGpsStandalone}
                    className="flex h-11 flex-1 items-center justify-center gap-1 rounded-xl bg-sky-600/88 px-2 text-xs font-bold text-white shadow-sm ring-1 ring-white/25 backdrop-blur-sm active:scale-[0.98] whitespace-nowrap"
                  >
                    <MapPin className="h-4 w-4 shrink-0" />
                    Chấm GPS
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => startAutoRecording(false)}
                  className={`flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl text-xs font-bold text-white shadow-sm ring-1 ring-white/25 backdrop-blur-sm active:scale-[0.98] whitespace-nowrap ${
                    isUnified ? 'bg-teal-600/90 px-2' : 'bg-sky-600/82 text-sm'
                  }`}
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  {isUnified ? 'Ghi tự động' : 'Bắt đầu ghi'}
                </button>
                <button
                  type="button"
                  onClick={() => startAutoRecording(true)}
                  className="flex h-11 items-center justify-center gap-1 rounded-xl bg-white/60 px-2.5 text-xs font-semibold text-slate-900 ring-1 ring-white/40 backdrop-blur-sm active:bg-white/80 whitespace-nowrap"
                >
                  <Route className="h-3.5 w-3.5 text-sky-800" />
                  Thử
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={togglePauseRecording}
                className="flex h-11 items-center justify-center gap-1 rounded-xl bg-amber-500/88 text-xs font-bold text-slate-950 backdrop-blur-sm"
              >
                {recordingState === 'recording' ? (
                  <>
                    <Pause className="h-3.5 w-3.5 fill-current" />
                    Dừng
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5 fill-current" />
                    Tiếp
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setShowNodeSheet(true)}
                className="flex h-11 items-center justify-center gap-1 rounded-xl bg-slate-900/76 text-xs font-bold text-white backdrop-blur-sm"
              >
                <Wrench className="h-3.5 w-3.5 text-sky-300" />
                Nút
              </button>
              <button
                type="button"
                onClick={finishAutoRecording}
                className="flex h-11 items-center justify-center gap-1 rounded-xl bg-rose-600/85 text-xs font-bold text-white backdrop-blur-sm"
              >
                <Square className="h-3 w-3 fill-current" />
                Xong
              </button>
            </div>
          )}

          {/* Row 3: Streamlined Action Bar */}
          <div
            className={`mt-1.5 grid gap-1 border-t border-white/35 pt-1.5 ${
              !isUnified && isStandaloneActive ? 'grid-cols-2' : 'grid-cols-3'
            }`}
          >
            {(isUnified || !isStandaloneActive) && (
              <button
                type="button"
                onClick={() => setShowPipeSheet(true)}
                className="flex h-9 min-w-0 items-center justify-center gap-1 rounded-lg bg-white/55 px-1 text-[10.5px] font-semibold text-slate-900 ring-1 ring-white/35 backdrop-blur-sm active:bg-white/80"
              >
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-slate-900/25"
                  style={{
                    backgroundColor:
                      getPipeDiameterColor(pipeAttrs.diameter) ||
                      (pipeAttrs.surface
                        ? getSurfaceMeta(pipeAttrs.surface, customSurfaces).color
                        : '#94A3B8'),
                  }}
                />
                <span className="truncate font-mono">
                  {pipeAttrs.diameter || pipeAttrs.material || 'Ống'}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setProjectsSheetTab('points');
                setShowProjectsModal(true);
              }}
              className={`flex h-9 items-center justify-center gap-1 rounded-lg px-1 text-[10.5px] font-semibold ring-1 ring-white/40 backdrop-blur-sm whitespace-nowrap ${
                isStandaloneActive
                  ? 'bg-violet-100/75 text-violet-950 active:bg-violet-100'
                  : 'bg-sky-100/65 text-sky-950 active:bg-sky-100/90'
              }`}
            >
              <List className={`h-3.5 w-3.5 shrink-0 ${isStandaloneActive ? 'text-violet-800' : 'text-sky-800'}`} />
              {isUnified ? `Nút (${activePoints.length})` : `Điểm (${activePoints.length})`}
            </button>
            <button
              type="button"
              onClick={() => {
                setPhotoTargetPoint(
                  activePoints.length > 0
                    ? activePoints[activePoints.length - 1]
                    : null
                );
                setShowPhotoModal(true);
              }}
              className="flex h-9 items-center justify-center gap-1 rounded-lg bg-white/55 px-1 text-[10.5px] font-semibold text-slate-900 ring-1 ring-white/35 backdrop-blur-sm active:bg-white/80 whitespace-nowrap"
            >
              <Camera className="h-3.5 w-3.5 shrink-0 text-sky-800" />
              Ảnh
            </button>
          </div>
        </div>
        )}
      </div>

      {/* Mobile Bottom Sheet: Projects / Points / Quantities / Photos / Export */}
      {showProjectsModal && (
        <ProjectsAndExportView
          initialTab={projectsSheetTab}
          projects={projects}
          activeProject={activeProject}
          activeRouteId={effectiveRouteId}
          activePoints={activePoints}
          photos={photos}
          pipeMedia={pipeMedia}
          customSurfaces={customSurfaces}
          nodeTypes={nodeTypes}
          routeColor={routeColor}
          onSelectRoute={(rid) => setActiveRouteId(rid)}
          onCreateBranch={handleCreateBranch}
          onDeleteBranch={handleDeleteBranch}
          onClearMainRoute={handleClearMainRoute}
          onClearStandalonePoints={handleClearStandalonePoints}
          onFetchElevations={handleFetchAllElevations}
          onInsertPointAfter={handleInsertPointAfter}
          onAddReferenceLayer={handleAddReferenceLayer}
          onUpdateReferenceLayer={handleUpdateReferenceLayer}
          onToggleReferenceLayer={handleToggleReferenceLayer}
          onDeleteReferenceLayer={handleDeleteReferenceLayer}
          onFocusReferenceLayer={handleFocusReferenceLayer}
          onSelectProject={(id) => {
            setIsMapLocked(false);
            setActiveProjectId(id);
            setFitTrigger((c) => c + 1);
            setShowProjectsModal(false);
          }}
          onCreateProject={handleCreateProject}
          onUpdateProjectMeta={(id, name, notes) => {
            setProjects((prev) =>
              prev.map((p) => {
                if (p.id !== id) return p;
                const up = { ...p, name, notes, updatedAt: Date.now() };
                saveProject(up).catch(() => {});
                return up;
              })
            );
            notify('Đã lưu tên dự án');
          }}
          onDeleteProject={handleDeleteProject}
          onLoadSampleProject={handleLoadSampleProject}
          onFocusPoint={(pt) => {
            setRecenterTrigger({ lat: pt.lat, lon: pt.lon, zoom: 19, seq: Date.now() });
            setShowProjectsModal(false);
          }}
          onEditPoint={(pt) => {
            setShowProjectsModal(false);
            setEditingSegment(null);
            setEditingPoint(pt);
          }}
          onEditSegment={(routeId, toPointId) => {
            setShowProjectsModal(false);
            const br = routeId === 'main' ? null : activeBranches.find((b) => b.id === routeId) || null;
            const pts = routeId === 'main' ? activeProject.points : br?.points || [];
            const idx = pts.findIndex((p) => p.id === toPointId);
            if (idx > 0) {
              setRecenterTrigger({
                lat: (pts[idx - 1].lat + pts[idx].lat) / 2,
                lon: (pts[idx - 1].lon + pts[idx].lon) / 2,
                zoom: 18,
                seq: Date.now(),
              });
            }
            handleSelectSegment(routeId, toPointId);
          }}
          onRepositionPoint={handleStartReposition}
          onStartStakeout={handleStartStakeout}
          onRenumberRoute={handleRenumberRoute}
          onMergeProjects={handleMergeProjects}
          onDeletePhoto={handleDeletePhoto}
          onDeletePipeMedia={handleDeletePipeMedia}
          onEditPipeLink={handleSelectPipeLink}
          onStartConnectPipe={handleStartConnectFromPoint}
          onOpenRdp={() => {
            setShowProjectsModal(false);
            setRdpSourcePoints(activePoints);
            setShowRdpModal(true);
          }}
          onImportPackage={handleImportPackage}
          cloudUser={cloudUser}
          onOpenOuterSignIn={() => {
            setShowProjectsModal(false);
            setOfflineBypassAuth(false);
            setSessionEntered(false);
          }}
          onSwitchAccount={handleCloudSignIn}
          onCloudSignOut={handleCloudSignOut}
          driveAutoUploadPhotos={driveAutoUploadPhotos}
          onToggleDriveAutoUpload={handleToggleDriveAutoUpload}
          driveRootLink={driveRootLink}
          driveBackups={driveBackups}
          driveBusy={driveBusy}
          driveProgress={driveProgress}
          driveError={driveError}
          onRefreshDrive={handleRefreshDrive}
          onBackupActiveToDrive={handleBackupActiveToDrive}
          onRestoreFromDrive={handleRestoreFromDrive}
          onDeleteDriveBackup={handleDeleteDriveBackup}
          onClose={() => setShowProjectsModal(false)}
          onNotify={(m) => notify(m)}
        />
      )}

      <PipeAttributeSheet
        open={showPipeSheet}
        attributes={pipeAttrs}
        customSurfaces={customSurfaces}
        onCreateSurface={handleCreateCustomSurface}
        onDeleteCustomSurface={handleDeleteCustomSurface}
        onClose={() => setShowPipeSheet(false)}
        onSave={(next) => {
          setPipeAttrs(next);
          const sLabel = resolveSurfaceShortLabel(next.surface, customSurfaces);
          const parts = [[next.diameter, next.material].filter(Boolean).join(' '), sLabel].filter(Boolean);
          notify(parts.length > 0 ? `Mặc định đoạn mới: ${parts.join(' · ')}` : 'Mặc định đoạn mới: để trống');
        }}
      />

      <CreatePointModal
        pending={pendingNewPoint}
        nodeTypes={nodeTypes}
        isStandalone={isStandaloneActive}
        coordDisplay={coordDisplay}
        getSuggestedName={(nt) => nextPointName(activeProject, nt)}
        onOpenManageTypes={() => setShowNodeTypesModal(true)}
        onClose={() => setPendingNewPoint(null)}
        onConfirm={handleConfirmNewPoint}
      />

      <QuickNodeSheet
        open={showNodeSheet}
        nodeTypes={nodeTypes}
        defaultName={nextPointName(activeProject, 'van_chan')}
        getSuggestedName={(nt) => nextPointName(activeProject, nt)}
        isStandalone={isStandaloneActive}
        onOpenManageTypes={() => setShowNodeTypesModal(true)}
        onClose={() => setShowNodeSheet(false)}
        onDropNode={handleDropSpecialNode}
      />

      <EditPointSheet
        point={editingPoint}
        nodeTypes={nodeTypes}
        provinceMeridian={activeProvince.centralMeridian}
        zone={activeZone}
        isMainRoute={effectiveRouteId === 'main'}
        isStandalone={
          isStandaloneActive ||
          Boolean(
            editingPoint &&
              activeStandalonePoints.some((p) => p.id === editingPoint.id)
          )
        }
        getSuggestedName={(nt) => nextPointName(activeProject, nt)}
        onOpenManageTypes={() => setShowNodeTypesModal(true)}
        onClose={() => setEditingPoint(null)}
        onSave={(updated) => {
          void handleSaveEditedPoint(updated);
        }}
        onDelete={(id) => {
          const proj = activeProjectRef.current;
          const routeId = activeRouteIdRef.current;
          if (proj) {
            pushHistorySnapshot(proj, routeId);
          }
          persistProjectUpdate((p) => {
            const filterPts = (pts: SurveyPoint[]) =>
              pts.filter((pt) => pt.id !== id).map((pt, i) => ({ ...pt, order: i + 1 }));
            const nextLinks = (p.pipeLinks || []).filter(
              (lk) => lk.fromPointId !== id && lk.toPointId !== id
            );
            if (routeId === 'main') {
              return { ...p, points: filterPts(p.points), pipeLinks: nextLinks, updatedAt: Date.now() };
            }
            if (routeId === STANDALONE_ROUTE_ID) {
              return {
                ...p,
                standalonePoints: filterPts(p.standalonePoints || []),
                pipeLinks: nextLinks,
                updatedAt: Date.now(),
              };
            }
            return {
              ...p,
              branches: (p.branches || []).map((br) =>
                br.id === routeId
                  ? { ...br, points: filterPts(br.points), updatedAt: Date.now() }
                  : br
              ),
              pipeLinks: nextLinks,
              updatedAt: Date.now(),
            };
          });
          notify('Đã xóa điểm');
        }}
        onTakePhoto={(pt) => {
          setEditingPoint(null);
          setPhotoTargetPoint(pt);
          setShowPhotoModal(true);
        }}
        onStartReposition={handleStartReposition}
        onStartStakeout={handleStartStakeout}
        onStartConnectPipe={handleStartConnectFromPoint}
        onInsertAfter={isUnified || isStandaloneActive ? undefined : handleInsertPointAfter}
        onCreateBranch={isUnified ? undefined : handleCreateBranch}
      />

      <ViewPointPhotoSheet
        point={viewingPointResolved?.point || null}
        routeLabel={viewingPointResolved?.routeLabel || (isUnified ? 'Nút khảo sát' : 'Tuyến chính')}
        isStandalone={viewingPointResolved?.isStandalone || false}
        photos={viewingPointResolved?.photos || []}
        customSurfaces={customSurfaces}
        nodeTypes={nodeTypes}
        onClose={() => setViewingPoint(null)}
        onTakePhoto={(pt) => {
          setPhotoTargetPoint(pt);
          setShowPhotoModal(true);
        }}
        onEditPoint={(pt) => {
          if (viewingPointResolved) {
            setActiveRouteId(viewingPointResolved.routeId);
          }
          setViewingPoint(null);
          setEditingPoint(pt);
        }}
      />

      <EditSegmentSheet
        segment={editingSegment}
        customSurfaces={customSurfaces}
        mediaItems={
          editingSegment ? pipeMedia.filter((m) => m.pipeKey === editingSegment.pipeKey) : []
        }
        onCreateSurface={handleCreateCustomSurface}
        onDeleteCustomSurface={handleDeleteCustomSurface}
        onInsertOnSegment={handleStartInsertOnSegment}
        onEditPipeBends={handleStartEditPipeBends}
        onClearBends={handleClearPipeBends}
        onDeleteLink={handleDeletePipeLink}
        onAddMedia={handleAddPipeMedia}
        onDeleteMedia={handleDeletePipeMedia}
        onClose={() => setEditingSegment(null)}
        onSave={handleSaveSegment}
      />

      <PhotoWatermarkModal
        open={showPhotoModal}
        project={activeProject}
        targetPoint={photoTargetPoint}
        nodeTypes={nodeTypes}
        isStandaloneMode={
          isStandaloneActive ||
          Boolean(
            photoTargetPoint &&
              activeStandalonePoints.some((p) => p.id === photoTargetPoint.id)
          )
        }
        driveAutoUploadActive={Boolean(driveToken) && driveAutoUploadPhotos}
        fallbackCoords={{
          lat: centerCoord.lat,
          lon: centerCoord.lon,
          northing: crosshairVN.northing,
          easting: crosshairVN.easting,
        }}
        onClose={() => setShowPhotoModal(false)}
        onSavePhoto={handleSavePhoto}
      />

      <RdpReviewModal
        open={showRdpModal}
        rawPoints={rdpSourcePoints}
        initialTolerance={gpsFilter.rdpToleranceMeters}
        onClose={() => setShowRdpModal(false)}
        onApply={(simplified, tolerance) => {
          setGpsFilter((prev) => ({ ...prev, rdpToleranceMeters: tolerance }));
          updateActivePoints(() => simplified);
          notify(`Còn ${simplified.length}/${rdpSourcePoints.length} điểm`);
        }}
      />

      <SettingsAndRoadmapModal
        open={showSettingsModal}
        basemap={basemap}
        waybackReleaseId={waybackReleaseId}
        showWaybackLabels={showWaybackLabels}
        quotaConfig={quotaConfig}
        quotaUsage={quotaUsage}
        userMapboxToken={userMapboxToken}
        coordDisplay={coordDisplay}
        showPointLabels={showPointLabels}
        showPipeLabels={showPipeLabels}
        pointPrefix={pointPrefix}
        nodeTypes={nodeTypes}
        routeColor={routeColor}
        autoFetchDem={autoFetchDem}
        totalPointCount={
          activeProject.points.length +
          (activeProject.branches || []).reduce((acc, br) => acc + br.points.length, 0) +
          (activeProject.standalonePoints || []).length
        }
        provinceId={activeProject.provinceId}
        zone={activeProject.zone}
        gpsFilter={gpsFilter}
        currentBounds={currentBounds}
        onChangeBasemap={handleChangeBasemap}
        onChangeWaybackReleaseId={setWaybackReleaseId}
        onChangeShowWaybackLabels={setShowWaybackLabels}
        onChangeQuotaConfig={handleChangeQuotaConfig}
        onResetQuotaUsage={handleResetQuotaUsage}
        onChangeMapboxToken={handleChangeMapboxToken}
        onChangeCoordDisplay={setCoordDisplay}
        onChangeShowPointLabels={setShowPointLabels}
        onChangeShowPipeLabels={handleChangeShowPipeLabels}
        onChangePointPrefix={handleChangePointPrefix}
        onOpenNodeTypesModal={() => setShowNodeTypesModal(true)}
        onChangeRouteColor={setRouteColor}
        onChangeAutoFetchDem={setAutoFetchDem}
        onFetchAllElevations={handleFetchAllElevations}
        onChangeProvince={handleChangeProvince}
        onChangeZone={handleChangeZone}
        onChangeGpsFilter={setGpsFilter}
        onResetToSample={handleLoadSampleProject}
        onClose={() => setShowSettingsModal(false)}
        onNotify={(m) => notify(m)}
      />

      <NodeTypesModal
        open={showNodeTypesModal}
        nodeTypes={nodeTypes}
        onChangeNodeTypes={handleChangeNodeTypes}
        onClose={() => setShowNodeTypesModal(false)}
        onNotify={(m, tone) => notify(m, tone)}
      />

      {quickDxfDoc && (
        <DxfImportModal
          doc={quickDxfDoc}
          defaultProvinceId={activeProject.provinceId}
          defaultZone={activeProject.zone}
          onClose={() => setQuickDxfDoc(null)}
          onConfirmImport={(layer) => {
            handleAddReferenceLayer(layer);
            setQuickDxfDoc(null);
            notify(
              `Đã chồng bản vẽ DXF "${layer.name}" (${layer.features.length} đối tượng) lên bản đồ.`
            );
          }}
        />
      )}

      {editingDxfLayersId && (() => {
        const editingLayer = activeReferenceLayers.find((l) => l.id === editingDxfLayersId);
        if (!editingLayer) return null;
        return (
          <DxfLayersEditorModal
            layer={editingLayer}
            onUpdateHiddenSubLayers={(nextHidden) =>
              handleUpdateReferenceLayer(editingLayer.id, { hiddenSubLayers: nextHidden })
            }
            onReimportDxf={() => {
              setEditingDxfLayersId(null);
              quickDxfInputRef.current?.click();
            }}
            onClose={() => setEditingDxfLayersId(null)}
          />
        );
      })()}
      <PrintViewportModal
        open={showPrintModal}
        capture={printCapture}
        project={activeProject}
        referenceLayers={activeReferenceLayers}
        nodeTypes={nodeTypes}
        routeColor={routeColor}
        showPointLabels={showPointLabels}
        showPipeLabels={showPipeLabels}
        rulerActive={rulerActive}
        rulerPoints={rulerPoints}
        onRecapture={() => {
          const fresh = captureViewportRef.current?.() || null;
          if (fresh) {
            setPrintCapture(fresh);
            notify('Đã cập nhật ảnh chụp màn hình hiện tại');
          }
        }}
        onClose={() => setShowPrintModal(false)}
        onNotify={notify}
      />

      <SaveFileLocationModal onNotify={notify} />
    </div>
  );
}
