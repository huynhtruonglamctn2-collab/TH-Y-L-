import {
  AlertTriangle,
  ArrowUpCircle,
  BookOpen,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FolderOpen,
  HardDriveDownload,
  Info,
  KeyRound,
  Layers,
  Loader2,
  Lock,
  Mountain,
  RefreshCw,
  RotateCcw,
  Share2,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { VN_PROVINCES, getProvinceById } from '../data/vnProvinces';
import {
  FALLBACK_WAYBACK_RELEASES,
  WaybackRelease,
  fetchLatestWaybackReleases,
} from '../data/waybackReleases';
import { usePWAInstall } from '../hooks/usePWAInstall';
import {
  BASEMAP_META_LIST,
  BasemapType,
  GPSFilterConfig,
  MapBounds,
  NodeMeta,
  ProjectionZone,
} from '../types/survey';
import { NodeShapeBadge } from './NodeShapeIcon';
import {
  BAKED_LAST_MODIFIED_LABEL,
  CodeExportModal,
  formatVietnamDateTime,
} from './CodeExportModal';
import { UserGuideTab } from './UserGuideTab';
import { loadAskSaveLocation, saveAskSaveLocation } from '../utils/fileSave';
import {
  MapQuotaConfig,
  MapQuotaUsage,
  getQuotaStatus,
  isMapboxConfigured,
  validateMapboxPublicToken,
} from '../utils/mapQuota';
import {
  MAX_OFFLINE_TILES_PER_JOB,
  clearOfflineTileCache,
  downloadTilesForBounds,
  estimateTileCount,
  getOfflineCacheStats,
} from '../utils/offlineTiles';
import {
  DeviceStorageSummary,
  ROUTE_COLOR_PRESETS,
  formatStorageBytes,
  getDeviceStorageSummary,
  hardRefreshApp,
  requestPersistentStorage,
} from '../utils/storage';
import { formatMeridianLabel, getEffectiveCentralMeridian } from '../utils/vn2000';

function getShareableAppUrl(): string {
  if (typeof window === 'undefined') {
    return 'https://ais-pre-gofsq5i4cagappjgvfpbcm-173658385491.asia-northeast1.run.app';
  }
  const origin = window.location.origin;
  if (origin.includes('ais-dev-')) {
    return origin.replace('ais-dev-', 'ais-pre-');
  }
  return origin;
}

const SHARE_PRE_URL = getShareableAppUrl();

interface SettingsAndRoadmapModalProps {
  open: boolean;
  basemap: BasemapType;
  waybackReleaseId: string;
  showWaybackLabels: boolean;
  quotaConfig: MapQuotaConfig;
  quotaUsage: MapQuotaUsage;
  userMapboxToken: string;
  coordDisplay: 'vn2000' | 'wgs84';
  showPointLabels: boolean;
  showPipeLabels?: boolean;
  pointPrefix: string;
  nodeTypes: NodeMeta[];
  routeColor: string;
  autoFetchDem: boolean;
  totalPointCount: number;
  provinceId: string;
  zone: ProjectionZone;
  gpsFilter: GPSFilterConfig;
  currentBounds?: MapBounds | null;
  onChangeBasemap: (b: BasemapType) => void;
  onChangeWaybackReleaseId: (id: string) => void;
  onChangeShowWaybackLabels: (v: boolean) => void;
  onChangeQuotaConfig: (next: MapQuotaConfig) => void;
  onResetQuotaUsage: () => void;
  onChangeMapboxToken: (token: string) => void;
  onChangeCoordDisplay: (c: 'vn2000' | 'wgs84') => void;
  onChangeShowPointLabels: (v: boolean) => void;
  onChangeShowPipeLabels?: (v: boolean) => void;
  onChangePointPrefix: (prefix: string) => void;
  onOpenNodeTypesModal: () => void;
  onChangeRouteColor: (color: string) => void;
  onChangeAutoFetchDem: (v: boolean) => void;
  onFetchAllElevations: () => Promise<void>;
  onChangeProvince: (provinceId: string, jumpToProvince: boolean) => void;
  onChangeZone: (zone: ProjectionZone) => void;
  onChangeGpsFilter: (next: GPSFilterConfig) => void;
  onResetToSample: () => Promise<void>;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

interface ToggleSwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  activeColor?: 'sky' | 'emerald' | 'rose';
  ariaLabel?: string;
}

const ToggleSwitch: React.FC<ToggleSwitchProps> = ({
  checked,
  onChange,
  disabled = false,
  activeColor = 'sky',
  ariaLabel,
}) => {
  const activeBg =
    activeColor === 'emerald'
      ? 'bg-emerald-600'
      : activeColor === 'rose'
        ? 'bg-rose-600'
        : 'bg-sky-600';
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/60 disabled:cursor-not-allowed disabled:opacity-50 ${
        checked ? activeBg : 'bg-slate-300'
      }`}
    >
      <span
        className={`pointer-events-none inline-block h-4.5 w-4.5 rounded-full bg-white shadow-sm ring-1 ring-slate-900/10 transition-transform ${
          checked ? 'translate-x-[22px]' : 'translate-x-[3px]'
        }`}
      />
    </button>
  );
};

export const SettingsAndRoadmapModal: React.FC<SettingsAndRoadmapModalProps> = ({
  open,
  basemap,
  waybackReleaseId,
  showWaybackLabels,
  quotaConfig,
  quotaUsage,
  userMapboxToken,
  coordDisplay,
  showPointLabels,
  showPipeLabels = true,
  pointPrefix,
  nodeTypes,
  routeColor,
  autoFetchDem,
  totalPointCount,
  provinceId,
  zone,
  gpsFilter,
  currentBounds = null,
  onChangeBasemap,
  onChangeWaybackReleaseId,
  onChangeShowWaybackLabels,
  onChangeQuotaConfig,
  onResetQuotaUsage,
  onChangeMapboxToken,
  onChangeCoordDisplay,
  onChangeShowPointLabels,
  onChangeShowPipeLabels,
  onChangePointPrefix,
  onOpenNodeTypesModal,
  onChangeRouteColor,
  onChangeAutoFetchDem,
  onFetchAllElevations,
  onChangeProvince,
  onChangeZone,
  onChangeGpsFilter,
  onResetToSample,
  onClose,
  onNotify,
}) => {
  const [tab, setTab] = useState<'basic' | 'map' | 'gis' | 'guide' | 'roadmap'>('basic');
  const [jumpOnSelect, setJumpOnSelect] = useState(true);
  const [copied, setCopied] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmRefresh, setConfirmRefresh] = useState(false);
  const [wipeLocalOnRefresh, setWipeLocalOnRefresh] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [fetchingAllDem, setFetchingAllDem] = useState(false);
  const [showCodeModal, setShowCodeModal] = useState(false);
  const [lastModifiedLabel, setLastModifiedLabel] = useState<string>(BAKED_LAST_MODIFIED_LABEL);
  const [mapboxTokenDraft, setMapboxTokenDraft] = useState(userMapboxToken);
  const [showMapboxTokenValue, setShowMapboxTokenValue] = useState(false);
  const [mapboxTokenError, setMapboxTokenError] = useState('');
  const [showMapboxGuideModal, setShowMapboxGuideModal] = useState(false);
  const [waybackReleases, setWaybackReleases] = useState<WaybackRelease[]>(FALLBACK_WAYBACK_RELEASES);
  const { isInstallable, isInstalled, isIOS, isInIframe, isInAppBrowser, install } =
    usePWAInstall();
  const [showInstallGuide, setShowInstallGuide] = useState(false);

  // Offline tile pre-cache state
  const [offlineZoomPreset, setOfflineZoomPreset] = useState<'15-17' | '15-18' | '16-18'>('15-17');
  const [offlineTileCount, setOfflineTileCount] = useState(0);
  const [offlineDownloading, setOfflineDownloading] = useState(false);
  const [offlineProgress, setOfflineProgress] = useState<{ done: number; total: number } | null>(null);
  const offlineAbortRef = useRef<AbortController | null>(null);

  // Device local storage summary ("Trên thiết bị này")
  const [storageSummary, setStorageSummary] = useState<DeviceStorageSummary | null>(null);
  const [loadingStorage, setLoadingStorage] = useState(false);
  const [requestingPersist, setRequestingPersist] = useState(false);

  // Ask save location preference (applies to every exported/downloaded file)
  const [askSaveLocation, setAskSaveLocation] = useState<boolean>(() => loadAskSaveLocation());

  // Live version check & 1-tap update
  type VersionCheckState =
    | { status: 'idle' }
    | { status: 'checking' }
    | { status: 'up_to_date'; checkedAt: string; serverLabel?: string }
    | { status: 'update_available'; checkedAt: string; serverLabel?: string; viaSwOnly?: boolean }
    | { status: 'error'; message: string };
  const [versionCheck, setVersionCheck] = useState<VersionCheckState>({ status: 'idle' });
  const [updatingApp, setUpdatingApp] = useState(false);

  const localBuiltAtMs = typeof __APP_BUILT_AT_MS__ === 'number' ? __APP_BUILT_AT_MS__ : 0;
  const localModifiedIso = typeof __APP_LAST_MODIFIED_ISO__ === 'string' ? __APP_LAST_MODIFIED_ISO__ : '';
  const currentVersionLabel = localBuiltAtMs
    ? formatVietnamDateTime(new Date(localBuiltAtMs).toISOString())
    : lastModifiedLabel || BAKED_LAST_MODIFIED_LABEL;

  const handleCheckLatestVersion = async () => {
    if (versionCheck.status === 'checking' || updatingApp) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setVersionCheck({
        status: 'error',
        message: 'Thiết bị đang ngoại tuyến — cần kết nối mạng để kiểm tra phiên bản mới.',
      });
      return;
    }

    setVersionCheck({ status: 'checking' });
    const checkedAt = formatVietnamDateTime(new Date().toISOString());

    try {
      let hasWaitingSw = false;
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        try {
          const regs = await navigator.serviceWorker.getRegistrations();
          for (const reg of regs) {
            try {
              await reg.update();
            } catch {
              // ignore SW update error
            }
            if (reg.waiting || reg.installing) {
              hasWaitingSw = true;
            }
          }
        } catch {
          // ignore SW error
        }
      }

      const base = (import.meta.env.BASE_URL || '/').endsWith('/')
        ? import.meta.env.BASE_URL || '/'
        : `${import.meta.env.BASE_URL}/`;
      const buildInfoUrl = `${base}build-info.json?_t=${Date.now()}`;

      let remoteData: {
        builtAtMs?: number;
        builtAtIso?: string;
        lastModifiedMs?: number;
        lastModifiedIso?: string;
      } | null = null;

      try {
        const res = await fetch(buildInfoUrl, { cache: 'no-store' });
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        if (res.ok && ct.includes('json')) {
          remoteData = (await res.json()) as {
            builtAtMs?: number;
            builtAtIso?: string;
            lastModifiedMs?: number;
            lastModifiedIso?: string;
          };
        }
      } catch {
        remoteData = null;
      }

      if (remoteData) {
        const remoteBuiltAtMs = typeof remoteData.builtAtMs === 'number' ? remoteData.builtAtMs : 0;
        const remoteModifiedIso =
          typeof remoteData.lastModifiedIso === 'string' ? remoteData.lastModifiedIso : '';
        const serverLabel = remoteData.builtAtIso
          ? formatVietnamDateTime(remoteData.builtAtIso)
          : remoteModifiedIso
            ? formatVietnamDateTime(remoteModifiedIso)
            : undefined;

        const isNewerByBuildTime =
          remoteBuiltAtMs > 0 && localBuiltAtMs > 0 && remoteBuiltAtMs > localBuiltAtMs + 5000;
        const isNewerBySourceTime =
          Boolean(remoteModifiedIso && localModifiedIso) &&
          remoteModifiedIso !== localModifiedIso &&
          (remoteBuiltAtMs === 0 || localBuiltAtMs === 0 || remoteBuiltAtMs >= localBuiltAtMs - 5000);

        if (hasWaitingSw || isNewerByBuildTime || isNewerBySourceTime) {
          setVersionCheck({
            status: 'update_available',
            checkedAt,
            serverLabel,
            viaSwOnly: !isNewerByBuildTime && !isNewerBySourceTime && hasWaitingSw,
          });
          onNotify('Đã có phiên bản ThủyLộ GIS mới! Bấm "Cập nhật ngay" để tải về.');
        } else {
          setVersionCheck({
            status: 'up_to_date',
            checkedAt,
            serverLabel,
          });
          onNotify('Bạn đang dùng phiên bản mới nhất của ThủyLộ GIS.');
        }
        return;
      }

      if (hasWaitingSw) {
        setVersionCheck({
          status: 'update_available',
          checkedAt,
          viaSwOnly: true,
        });
        onNotify('Đã phát hiện bản cập nhật ứng dụng mới! Bấm "Cập nhật ngay".');
        return;
      }

      if (import.meta.env.DEV) {
        setVersionCheck({
          status: 'up_to_date',
          checkedAt,
          serverLabel: currentVersionLabel,
        });
        onNotify('Đang chạy bản phát triển trực tiếp mới nhất.');
        return;
      }

      setVersionCheck({
        status: 'error',
        message: 'Không đọc được tệp phiên bản từ máy chủ — bạn vẫn có thể bấm tải lại bản mới nhất bên dưới.',
      });
    } catch {
      setVersionCheck({
        status: 'error',
        message: 'Không thể kết nối máy chủ kiểm tra phiên bản. Hãy kiểm tra mạng và thử lại.',
      });
    }
  };

  const handleApplyUpdateNow = async () => {
    if (updatingApp) return;
    setUpdatingApp(true);
    onNotify('Đang tải phiên bản mới nhất (giữ nguyên dự án & ảnh đã lưu)...');
    try {
      await hardRefreshApp(false);
    } catch {
      setUpdatingApp(false);
      window.location.reload();
    }
  };

  const refreshStorageSummary = async () => {
    setLoadingStorage(true);
    try {
      const summary = await getDeviceStorageSummary();
      setStorageSummary(summary);
    } finally {
      setLoadingStorage(false);
    }
  };

  useEffect(() => {
    if (open) {
      setMapboxTokenDraft(userMapboxToken);
      setMapboxTokenError('');
      let active = true;
      fetch('/api/code-export/status', { cache: 'no-store' })
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { lastModifiedLabel?: string; lastModifiedIso?: string } | null) => {
          if (!active || !data) return;
          const label =
            data.lastModifiedLabel ||
            (data.lastModifiedIso ? formatVietnamDateTime(data.lastModifiedIso) : '');
          if (label) setLastModifiedLabel(label);
        })
        .catch(() => {
          // Standalone HTML without backend uses BAKED_LAST_MODIFIED_LABEL
        });
      setLoadingStorage(true);
      getDeviceStorageSummary()
        .then((summary) => {
          if (active) setStorageSummary(summary);
        })
        .finally(() => {
          if (active) setLoadingStorage(false);
        });
      return () => {
        active = false;
      };
    }
  }, [open, userMapboxToken]);

  useEffect(() => {
    if (!open || tab !== 'map') return;
    let active = true;
    fetchLatestWaybackReleases().then((list) => {
      if (active) setWaybackReleases(list);
    });
    getOfflineCacheStats().then((st) => {
      if (active) setOfflineTileCount(st.tileCount);
    });
    return () => {
      active = false;
    };
  }, [open, tab]);

  useEffect(() => {
    return () => {
      offlineAbortRef.current?.abort();
    };
  }, []);

  if (!open) return null;

  const selectedProv = getProvinceById(provinceId);
  const effMeridian = getEffectiveCentralMeridian(selectedProv.centralMeridian, zone);
  const activeBasemapMeta = BASEMAP_META_LIST.find((b) => b.id === basemap) || BASEMAP_META_LIST[0];
  const mapboxReady = isMapboxConfigured();
  const quotaStatus = getQuotaStatus(quotaUsage, quotaConfig);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(SHARE_PRE_URL);
      setCopied(true);
      onNotify('Đã sao chép link xem trước');
      setTimeout(() => setCopied(false), 1800);
    } catch {
      onNotify('Chạm giữ vào ô link để sao chép');
    }
  };

  const handleShareLink = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'ThủyLộ GIS — Khảo sát tuyến cấp nước',
          text: 'Mở ứng dụng khảo sát hướng tuyến cấp nước trên điện thoại:',
          url: SHARE_PRE_URL,
        });
        return;
      } catch {
        // user canceled share
      }
    }
    handleCopyLink();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        className="flex max-h-[82dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mt-2 h-1 w-9 shrink-0 rounded-full bg-slate-300" />
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2">
          <h2 className="text-sm font-bold text-slate-900">Cài đặt</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <div className="grid grid-cols-5 gap-1 border-b border-slate-100 bg-slate-50 px-2 py-1.5">
          <button
            type="button"
            onClick={() => setTab('basic')}
            className={`h-8 rounded-lg px-1 text-[10.5px] font-semibold whitespace-nowrap transition ${
              tab === 'basic' ? 'bg-slate-900 text-white' : 'text-slate-600'
            }`}
          >
            Cơ bản
          </button>
          <button
            type="button"
            onClick={() => setTab('map')}
            className={`h-8 rounded-lg px-1 text-[10.5px] font-semibold whitespace-nowrap transition ${
              tab === 'map' ? 'bg-slate-900 text-white' : 'text-slate-600'
            }`}
          >
            Bản đồ
          </button>
          <button
            type="button"
            onClick={() => setTab('gis')}
            className={`h-8 rounded-lg px-1 text-[10.5px] font-semibold whitespace-nowrap transition ${
              tab === 'gis' ? 'bg-slate-900 text-white' : 'text-slate-600'
            }`}
          >
            VN-2000
          </button>
          <button
            type="button"
            onClick={() => setTab('guide')}
            className={`h-8 rounded-lg px-1 text-[10.5px] font-semibold whitespace-nowrap transition ${
              tab === 'guide' ? 'bg-slate-900 text-white' : 'text-slate-600'
            }`}
          >
            Hướng dẫn
          </button>
          <button
            type="button"
            onClick={() => setTab('roadmap')}
            className={`h-8 rounded-lg px-1 text-[10.5px] font-semibold whitespace-nowrap transition ${
              tab === 'roadmap' ? 'bg-slate-900 text-white' : 'text-slate-600'
            }`}
          >
            Android
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-3 pb-safe">
          {tab === 'basic' && (
            <div className="space-y-4">
              {/* Device Local Storage Summary ("Trên thiết bị này") */}
              <div className="rounded-2xl bg-slate-900 p-3.5 text-white shadow-sm ring-1 ring-slate-800">
                <div className="flex items-start gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/10 text-sky-300 ring-1 ring-white/10">
                    <Smartphone className="h-5 w-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-xs font-bold text-white">Trên thiết bị này</div>
                      <button
                        type="button"
                        disabled={loadingStorage}
                        onClick={refreshStorageSummary}
                        title="Cập nhật dung lượng bộ nhớ"
                        aria-label="Cập nhật dung lượng bộ nhớ"
                        className="flex h-6 w-6 items-center justify-center rounded-lg bg-white/10 text-slate-300 transition hover:bg-white/15 hover:text-white active:scale-95 disabled:opacity-50"
                      >
                        <RefreshCw className={`h-3 w-3 ${loadingStorage ? 'animate-spin' : ''}`} />
                      </button>
                    </div>

                    {storageSummary ? (
                      <>
                        <div className="mt-0.5 text-[11px] font-medium text-slate-300">
                          {storageSummary.projectCount} dự án · {storageSummary.pointCount} cọc ·{' '}
                          {storageSummary.photoCount + storageSummary.pipeMediaCount} ảnh/video
                          {storageSummary.dxfLayerCount > 0
                            ? ` · ${storageSummary.dxfLayerCount} lớp DXF`
                            : ''}
                        </div>
                        <p className="mt-1 text-[11px] leading-snug text-slate-400">
                          {storageSummary.usageBytes !== null && storageSummary.quotaBytes !== null ? (
                            <>
                              Trang web dùng khoảng{' '}
                              <strong className="font-semibold text-slate-100">
                                {formatStorageBytes(storageSummary.usageBytes)}
                              </strong>{' '}
                              trên hạn mức{' '}
                              <strong className="font-semibold text-slate-100">
                                {formatStorageBytes(storageSummary.quotaBytes)}
                              </strong>{' '}
                              của trình duyệt.
                            </>
                          ) : storageSummary.usageBytes !== null ? (
                            <>
                              Trang web đang dùng khoảng{' '}
                              <strong className="font-semibold text-slate-100">
                                {formatStorageBytes(storageSummary.usageBytes)}
                              </strong>{' '}
                              bộ nhớ cục bộ trên thiết bị.
                            </>
                          ) : (
                            'Trình duyệt hiện không cung cấp thống kê hạn mức bộ nhớ.'
                          )}
                        </p>

                        {storageSummary.usagePercent !== null && (
                          <div className="mt-2">
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                              <div
                                className={`h-full rounded-full transition-all ${
                                  storageSummary.usagePercent >= 85
                                    ? 'bg-rose-500'
                                    : storageSummary.usagePercent >= 70
                                      ? 'bg-amber-400'
                                      : 'bg-sky-400'
                                }`}
                                style={{
                                  width: `${Math.max(
                                    storageSummary.usageBytes && storageSummary.usageBytes > 0 ? 1.5 : 0,
                                    Math.min(100, storageSummary.usagePercent)
                                  )}%`,
                                }}
                              />
                            </div>
                          </div>
                        )}

                        <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5 text-[10px] text-slate-400">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            {storageSummary.details.indexedDbBytes !== null && (
                              <span>
                                Dữ liệu &amp; ảnh:{' '}
                                <strong className="font-mono text-slate-200">
                                  {formatStorageBytes(storageSummary.details.indexedDbBytes)}
                                </strong>
                              </span>
                            )}
                            {storageSummary.details.cachesBytes !== null && (
                              <span>
                                Đệm ứng dụng:{' '}
                                <strong className="font-mono text-slate-200">
                                  {formatStorageBytes(storageSummary.details.cachesBytes)}
                                </strong>
                              </span>
                            )}
                          </div>

                          {storageSummary.persisted === true ? (
                            <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-1.5 py-0.5 font-semibold text-emerald-300 ring-1 ring-emerald-400/25">
                              <ShieldCheck className="h-3 w-3" />
                              Đã bảo vệ dữ liệu
                            </span>
                          ) : storageSummary.persisted === false ? (
                            <button
                              type="button"
                              disabled={requestingPersist}
                              onClick={async () => {
                                setRequestingPersist(true);
                                try {
                                  const granted = await requestPersistentStorage();
                                  await refreshStorageSummary();
                                  onNotify(
                                    granted
                                      ? 'Trình duyệt đã bật bảo vệ bộ nhớ bền vững cho ứng dụng.'
                                      : 'Trình duyệt chưa cấp quyền bền vững tự động — nên cài app ra màn hình chính để giữ dữ liệu lâu dài.'
                                  );
                                } finally {
                                  setRequestingPersist(false);
                                }
                              }}
                              className="inline-flex items-center gap-1 rounded-md bg-white/10 px-1.5 py-0.5 font-semibold text-sky-300 ring-1 ring-white/15 hover:bg-white/15 active:scale-95 disabled:opacity-50"
                            >
                              <ShieldCheck className="h-3 w-3" />
                              {requestingPersist ? 'Đang bật...' : 'Bảo vệ dữ liệu'}
                            </button>
                          ) : null}
                        </div>
                      </>
                    ) : (
                      <div className="mt-1 text-[11px] text-slate-400">
                        Đang kiểm tra dung lượng bộ nhớ trên thiết bị...
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Check for Latest Version & 1-Tap Update */}
              <div className="rounded-2xl border border-emerald-200/90 bg-emerald-50/60 p-3 space-y-2.5">
                <div className="flex items-start gap-2.5">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-xs">
                    <ArrowUpCircle className="h-4.5 w-4.5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-slate-900">
                      Phiên bản &amp; Cập nhật ứng dụng
                    </div>
                    <div className="mt-0.5 font-mono text-[10.5px] font-semibold text-slate-600">
                      Bản hiện tại: {currentVersionLabel}
                    </div>
                  </div>
                </div>

                {versionCheck.status === 'update_available' && (
                  <div className="rounded-xl border border-emerald-300 bg-white p-2.5 text-[11px] text-emerald-950 shadow-2xs space-y-2">
                    <div className="flex items-start gap-1.5 font-semibold text-emerald-800">
                      <ArrowUpCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                      <span>
                        Đã có phiên bản mới nhất!
                        {versionCheck.serverLabel ? ` (${versionCheck.serverLabel})` : ''}
                      </span>
                    </div>
                    <p className="text-[10.5px] leading-snug text-slate-600">
                      Bấm nút bên dưới để cập nhật ngay — toàn bộ dự án, tọa độ và ảnh đã lưu trên máy được giữ nguyên.
                    </p>
                    <button
                      type="button"
                      disabled={updatingApp}
                      onClick={() => void handleApplyUpdateNow()}
                      className="flex h-9 w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-700 active:scale-[0.98] disabled:opacity-60"
                    >
                      {updatingApp ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Download className="h-3.5 w-3.5" />
                      )}
                      {updatingApp ? 'Đang cập nhật...' : 'Cập nhật ngay'}
                    </button>
                  </div>
                )}

                {versionCheck.status === 'up_to_date' && (
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-sky-200 bg-white px-2.5 py-2 text-[11px] text-slate-700">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900">Đang là phiên bản mới nhất</div>
                        <div className="text-[10px] text-slate-500">
                          Kiểm tra lúc {versionCheck.checkedAt}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={updatingApp}
                      onClick={() => void handleApplyUpdateNow()}
                      className="shrink-0 rounded-lg bg-slate-100 px-2 py-1 text-[10.5px] font-semibold text-slate-700 hover:bg-slate-200 active:scale-95"
                    >
                      Tải lại
                    </button>
                  </div>
                )}

                {versionCheck.status === 'error' && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 px-2.5 py-2 text-[10.5px] leading-snug text-amber-900 space-y-1.5">
                    <div>{versionCheck.message}</div>
                    <button
                      type="button"
                      disabled={updatingApp}
                      onClick={() => void handleApplyUpdateNow()}
                      className="inline-flex h-7 items-center gap-1 rounded-lg bg-amber-500 px-2.5 text-[10.5px] font-bold text-slate-950 active:scale-95"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Tải lại bản mới nhất
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  disabled={versionCheck.status === 'checking' || updatingApp}
                  onClick={() => void handleCheckLatestVersion()}
                  className="flex h-9 w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 text-xs font-bold text-white shadow-xs transition hover:bg-slate-800 active:scale-[0.98] disabled:opacity-60"
                >
                  {versionCheck.status === 'checking' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-300" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5 text-emerald-300" />
                  )}
                  {versionCheck.status === 'checking'
                    ? 'Đang kiểm tra phiên bản mới nhất...'
                    : 'Kiểm tra phiên bản mới nhất'}
                </button>
              </div>

              {/* Choose Save Location for Every Downloaded File */}
              <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2.5">
                <div className="flex min-w-0 items-start gap-2.5">
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-sky-100 text-sky-700">
                    <FolderOpen className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900">
                      Hỏi vị trí lưu khi tải tệp
                    </div>
                    <div className="mt-0.5 text-[10.5px] leading-snug text-slate-600">
                      Cho phép chọn thư mục lưu hoặc đổi tên cho mọi loại tệp (PDF, DXF, Excel, KML, ZIP, ảnh...) trước khi tải về.
                    </div>
                  </div>
                </div>
                <ToggleSwitch
                  checked={askSaveLocation}
                  onChange={(next) => {
                    setAskSaveLocation(next);
                    saveAskSaveLocation(next);
                    onNotify(
                      next
                        ? 'Đã bật chọn vị trí lưu cho mọi tệp tải về.'
                        : 'Đã tắt hỏi vị trí lưu — tệp sẽ tải thẳng vào thư mục Tải xuống.'
                    );
                  }}
                  activeColor="sky"
                  ariaLabel="Hỏi vị trí lưu khi tải tệp"
                />
              </div>

              {/* Share Preview Link to Phone */}
              <div className="rounded-xl bg-sky-50 p-3 ring-1 ring-sky-100">
                <div className="text-[11px] font-bold text-sky-900">
                  Link mở trên điện thoại (Pre)
                </div>
                <input
                  type="text"
                  readOnly
                  value={SHARE_PRE_URL}
                  onFocus={(e) => e.currentTarget.select()}
                  className="mt-1.5 h-9 w-full rounded-lg border border-sky-200 bg-white px-2.5 font-mono text-[10.5px] text-slate-700"
                />
                <div className="mt-2 grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={handleCopyLink}
                    className="flex h-9 items-center justify-center gap-1.5 rounded-lg bg-white text-xs font-semibold text-slate-800 ring-1 ring-slate-200 active:bg-slate-100"
                  >
                    {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                    {copied ? 'Đã chép' : 'Sao chép'}
                  </button>
                  <button
                    type="button"
                    onClick={handleShareLink}
                    className="flex h-9 items-center justify-center gap-1.5 rounded-lg bg-sky-600 text-xs font-semibold text-white active:scale-[0.98]"
                  >
                    <Share2 className="h-3.5 w-3.5" />
                    Chia sẻ
                  </button>
                </div>
              </div>

              {/* Quick Basemap Shortcut */}
              <button
                type="button"
                onClick={() => setTab('map')}
                className="flex w-full items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-left active:bg-slate-100"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-sky-100 text-sky-700">
                    <Layers className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold text-slate-500">Nền bản đồ & API</div>
                    <div className="flex items-center gap-1 truncate text-xs font-bold text-slate-900">
                      {activeBasemapMeta.recommended && (
                        <Star className="h-3 w-3 shrink-0 fill-amber-400 text-amber-500" />
                      )}
                      <span className="truncate">{activeBasemapMeta.label}</span>
                    </div>
                  </div>
                </div>
                <span className="shrink-0 rounded-lg bg-white px-2 py-1 text-[10.5px] font-semibold text-sky-700 ring-1 ring-slate-200">
                  Đổi lớp
                </span>
              </button>

              {/* Default coordinate system display */}
              <div>
                <div className="mb-1.5 text-[11px] font-semibold text-slate-600">Hiển thị tọa độ</div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => onChangeCoordDisplay('vn2000')}
                    className={`h-9 rounded-xl border text-xs font-semibold ${
                      coordDisplay === 'vn2000'
                        ? 'border-sky-600 bg-sky-50 text-sky-900'
                        : 'border-slate-200 text-slate-700'
                    }`}
                  >
                    VN-2000 (X, Y)
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeCoordDisplay('wgs84')}
                    className={`h-9 rounded-xl border text-xs font-semibold ${
                      coordDisplay === 'wgs84'
                        ? 'border-sky-600 bg-sky-50 text-sky-900'
                        : 'border-slate-200 text-slate-700'
                    }`}
                  >
                    WGS-84 (Lat, Lon)
                  </button>
                </div>
              </div>

              {/* Point Types Manager + Point Prefix & Labels Toggle */}
              <div className="space-y-3 border-t border-slate-100 pt-3">
                <div className="rounded-xl border border-sky-200/90 bg-sky-50/55 p-3 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-start gap-2">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-sky-300">
                        <SlidersHorizontal className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900">
                          Đặt loại cọc & ký hiệu ({nodeTypes.length})
                        </div>
                        <p className="mt-0.5 text-[10.5px] leading-snug text-slate-600">
                          Tùy chỉnh tên, tiền tố viết tắt, màu sắc, hình thù và xuất/nhập bộ định dạng cọc cho dự án khác.
                        </p>
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {nodeTypes.slice(0, 7).map((item) => (
                      <span
                        key={item.type}
                        className="inline-flex items-center gap-1 rounded-lg bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 ring-1 ring-slate-200/80"
                      >
                        <NodeShapeBadge
                          shape={item.shape}
                          color={item.color}
                          label={item.code}
                          size={18}
                        />
                        {item.code}
                      </span>
                    ))}
                    {nodeTypes.length > 7 && (
                      <span className="rounded-lg bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 ring-1 ring-slate-200/80">
                        +{nodeTypes.length - 7}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={onOpenNodeTypesModal}
                    className="flex h-9 w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 text-xs font-bold text-white shadow-xs active:scale-[0.98]"
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5 text-sky-300" />
                    Mở hộp thoại đặt loại cọc
                  </button>
                </div>

                <div>
                  <label className="mb-1.5 block text-[11px] font-semibold text-slate-600">
                    Tiền tố nhanh cọc tuyến cơ bản
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {['C', 'Coc', 'P'].map((px) => (
                      <button
                        key={px}
                        type="button"
                        onClick={() => onChangePointPrefix(px)}
                        className={`h-9 rounded-lg font-mono text-xs font-semibold ${
                          pointPrefix === px
                            ? 'bg-slate-900 text-white'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {px}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900">
                      Hiện nhãn cọc trên bản đồ
                    </div>
                    <div className="text-[10.5px] text-slate-500">
                      Hiển thị tên điểm (C1, C2...) ngay cạnh biểu tượng nút
                    </div>
                  </div>
                  <ToggleSwitch
                    checked={showPointLabels}
                    onChange={onChangeShowPointLabels}
                    activeColor="emerald"
                    ariaLabel="Hiện nhãn cọc trên bản đồ"
                  />
                </div>
                {onChangeShowPipeLabels && (
                  <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900">
                        Hiện nhãn đường kính & chiều dài ống
                      </div>
                      <div className="text-[10.5px] text-slate-500">
                        Hiển thị nhanh quy cách & chiều dài (VD: D110 · 48.5m) trên thân ống
                      </div>
                    </div>
                    <ToggleSwitch
                      checked={showPipeLabels}
                      onChange={onChangeShowPipeLabels}
                      activeColor="emerald"
                      ariaLabel="Hiện nhãn đường kính và chiều dài ống"
                    />
                  </div>
                )}
              </div>

              {/* Shared DEM Elevation Controls */}
              <div className="border-t border-slate-100 pt-3">
                <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-2">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-sky-600 text-white">
                        <Mountain className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900">
                          Cao độ vệ tinh DEM (dùng chung)
                        </div>
                        <p className="mt-0.5 text-[10.5px] leading-snug text-slate-600">
                          Tự lấy cao độ địa hình (SRTM / Open-Meteo, sai số tham khảo ±2–5m) mỗi khi chấm hoặc dời nút. Tự bỏ qua khi ngoại tuyến.
                        </p>
                      </div>
                    </div>
                    <ToggleSwitch
                      checked={autoFetchDem}
                      onChange={onChangeAutoFetchDem}
                      activeColor="sky"
                      ariaLabel="Tự động lấy cao độ DEM khi chấm hoặc dời nút"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={fetchingAllDem || totalPointCount === 0}
                    onClick={async () => {
                      if (fetchingAllDem || totalPointCount === 0) return;
                      setFetchingAllDem(true);
                      try {
                        await onFetchAllElevations();
                      } finally {
                        setFetchingAllDem(false);
                      }
                    }}
                    className="flex h-9 w-full items-center justify-center gap-1.5 rounded-xl bg-sky-600 text-xs font-bold text-white shadow-xs active:scale-[0.98] disabled:opacity-50"
                  >
                    <Mountain className="h-3.5 w-3.5" />
                    {fetchingAllDem
                      ? 'Đang lấy cao độ DEM...'
                      : totalPointCount > 0
                        ? `Cập nhật cao độ DEM toàn dự án (${totalPointCount} nút)`
                        : 'Chưa có nút để lấy cao độ DEM'}
                  </button>
                </div>
              </div>

              {/* Single Route Line Color Picker */}
              <div className="border-t border-slate-100 pt-3">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-slate-600">
                    Màu đường nối giữa các nút
                  </span>
                  <span className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold uppercase text-slate-500">
                    <span
                      className="inline-block h-1.5 w-6 rounded-full ring-1 ring-slate-900/20"
                      style={{ backgroundColor: routeColor }}
                    />
                    {routeColor}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {ROUTE_COLOR_PRESETS.map((hex) => {
                    const active = routeColor.toUpperCase() === hex.toUpperCase();
                    return (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => onChangeRouteColor(hex)}
                        title={hex}
                        aria-label={`Chọn màu ${hex}`}
                        className={`flex h-8 w-8 items-center justify-center rounded-full ring-2 transition active:scale-95 ${
                          active
                            ? 'ring-slate-900 ring-offset-2'
                            : 'ring-slate-200 hover:ring-slate-400'
                        }`}
                        style={{ backgroundColor: hex }}
                      >
                        {active && (
                          <Check
                            className={`h-3.5 w-3.5 ${
                              hex === '#FFFFFF' || hex === '#FACC15' ? 'text-slate-900' : 'text-white'
                            }`}
                          />
                        )}
                      </button>
                    );
                  })}
                  <label
                    title="Chọn màu tùy ý"
                    className="relative flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 text-[11px] font-semibold text-slate-700 active:bg-slate-100"
                  >
                    <span
                      className="h-3.5 w-3.5 rounded-full ring-1 ring-slate-300"
                      style={{ backgroundColor: routeColor }}
                    />
                    Tùy chọn
                    <input
                      type="color"
                      value={/^#[0-9a-fA-F]{6}$/.test(routeColor) ? routeColor : '#0EA5E9'}
                      onChange={(e) => onChangeRouteColor(e.target.value.toUpperCase())}
                      className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                    />
                  </label>
                </div>
              </div>

              {/* PWA Install */}
              {!isInstalled && (
                <div className="border-t border-slate-100 pt-3">
                  <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-900 px-3 py-2.5 text-white">
                    <div className="flex min-w-0 items-center gap-2">
                      <Smartphone className="h-4 w-4 shrink-0 text-sky-300" />
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold">Cài ra màn hình chính</div>
                        <div className="truncate text-[10px] text-slate-400">
                          {isInstallable
                            ? 'Sẵn sàng cài đặt 1 chạm'
                            : isInIframe
                              ? 'Cần mở trực tiếp trên trình duyệt'
                              : isInAppBrowser
                                ? 'Cần mở bằng Chrome hoặc Safari'
                                : isIOS
                                  ? 'Hỗ trợ cài qua Safari'
                                  : 'Cài qua menu trình duyệt'}
                        </div>
                      </div>
                    </div>
                    {isInstallable ? (
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await install();
                          if (res === 'accepted') {
                            onNotify('Đang cài ThủyLộ GIS ra màn hình chính...');
                          } else if (res === 'dismissed') {
                            onNotify('Đã hủy cài đặt — bạn có thể cài lại qua menu trình duyệt');
                          } else {
                            setShowInstallGuide(true);
                          }
                        }}
                        className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-sky-500 px-3 text-xs font-semibold text-white active:scale-[0.98]"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Cài ngay
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setShowInstallGuide((v) => !v)}
                        className="h-8 shrink-0 rounded-lg bg-white px-2.5 text-xs font-semibold text-slate-900 active:scale-[0.98]"
                      >
                        {showInstallGuide ? 'Ẩn' : 'Cách cài'}
                      </button>
                    )}
                  </div>
                  {showInstallGuide && (
                    <div className="mt-2 space-y-1.5 rounded-xl bg-slate-100 p-2.5 text-[11px] leading-relaxed text-slate-700">
                      {isInIframe ? (
                        <>
                          <p>
                            Bạn đang xem ứng dụng trong khung xem trước nên trình duyệt chặn nút cài trực tiếp.
                          </p>
                          <p>
                            1. Nhấn <strong>Sao chép</strong> ở ô link phía trên.<br />
                            2. Dán mở trong <strong>Chrome</strong> (Android) hoặc <strong>Safari</strong> (iPhone/iPad) để cài ra màn hình chính.
                          </p>
                        </>
                      ) : isInAppBrowser ? (
                        <p>
                          Trình duyệt bên trong Zalo/Facebook không hỗ trợ cài ứng dụng. Nhấn nút <strong>⋮</strong> hoặc <strong>⋯</strong> ở góc trên → chọn <strong>Mở bằng trình duyệt</strong> (Chrome trên Android / Safari trên iPhone), sau đó cài lại.
                        </p>
                      ) : isIOS ? (
                        <p>
                          Mở bằng <strong>Safari</strong> → nhấn biểu tượng <strong>Chia sẻ</strong> (hình vuông có mũi tên lên) → cuộn xuống chọn <strong>Thêm vào Màn hình chính</strong> → <strong>Thêm</strong>.
                        </p>
                      ) : (
                        <p>
                          Trên <strong>Chrome / Edge</strong>: nhấn nút <strong>⋮</strong> ở góc trên bên phải → chọn <strong>Cài đặt ứng dụng</strong> hoặc <strong>Thêm vào màn hình chính</strong>. (Nếu vừa đóng hộp thoại cài đặt, trình duyệt sẽ ẩn nút cài nhanh trong vài phút.)
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Learning Sample Data */}
              <div className="border-t border-slate-100 pt-3">
                <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-3">
                  <div className="flex items-start gap-2">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-sky-600 text-white">
                      <BookOpen className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold text-slate-900">
                        Dữ liệu mẫu (Học cách dùng)
                      </div>
                      <p className="mt-0.5 text-[10.5px] leading-snug text-slate-600">
                        Nạp dự án mẫu gồm đủ 9 loại nút, 4 vật liệu ống, lớp phủ hạ tầng, cao độ trắc dọc (VXK/VXC), 2 tuyến nhánh, lớp tham chiếu GeoJSON và 2 ảnh đóng dấu tọa độ.
                      </p>
                    </div>
                  </div>
                  {!confirmReset ? (
                    <button
                      type="button"
                      onClick={() => setConfirmReset(true)}
                      className="mt-2.5 flex h-9 w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 text-xs font-semibold text-white active:scale-[0.98]"
                    >
                      <BookOpen className="h-3.5 w-3.5 text-sky-300" />
                      Tải dữ liệu mẫu
                    </button>
                  ) : (
                    <div className="mt-2.5 flex items-center gap-2 rounded-xl bg-white p-1.5 ring-1 ring-sky-200">
                      <span className="flex-1 pl-1.5 text-[11px] font-semibold text-slate-800">
                        Tạo dự án mẫu mới?
                      </span>
                      <button
                        type="button"
                        onClick={() => setConfirmReset(false)}
                        className="h-8 rounded-lg bg-slate-100 px-2.5 text-xs font-semibold text-slate-700"
                      >
                        Hủy
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          setConfirmReset(false);
                          await onResetToSample();
                          onClose();
                        }}
                        className="h-8 rounded-lg bg-sky-600 px-2.5 text-xs font-semibold text-white"
                      >
                        Tải ngay
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Mobile Hard Refresh (equivalent to Ctrl+Shift+R) */}
              <div className="border-t border-slate-100 pt-3">
                <div className="rounded-xl border border-amber-200 bg-amber-50/75 p-3">
                  <div className="flex items-start gap-2">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-500 text-slate-950">
                      <RotateCcw className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold text-slate-900">
                        Làm mới ứng dụng (như Ctrl+Shift+R)
                      </div>
                      <p className="mt-0.5 text-[10.5px] leading-snug text-slate-700">
                        Xóa bộ nhớ đệm bản cũ trên điện thoại để tải lại phiên bản mới nhất. Mặc định giữ nguyên dự án và ảnh đã lưu.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setWipeLocalOnRefresh(false);
                      setConfirmRefresh(true);
                    }}
                    className="mt-2.5 flex h-9 w-full items-center justify-center gap-1.5 rounded-xl bg-amber-500 text-xs font-bold text-slate-950 shadow-xs active:scale-[0.98]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Làm mới & tải lại
                  </button>
                </div>
              </div>

              {/* Download Latest Standalone HTML Code (Password-Protected) */}
              <div className="border-t border-slate-100 pt-3">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <div className="flex items-start gap-2">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-sky-300">
                      <Code2 className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold text-slate-900">
                        Tải mã nguồn Web (.zip / .html)
                      </div>
                      <p className="mt-0.5 text-[10.5px] leading-snug text-slate-600">
                        Chọn tải gói Web tĩnh hoàn chỉnh (.zip, đủ PWA &amp; hosting) hoặc 1 tệp HTML duy nhất gộp trọn bộ (kể cả xuất PDF &amp; icon).
                      </p>
                      {lastModifiedLabel && (
                        <div className="mt-1.5 inline-flex items-center gap-1 rounded-md bg-white px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-700 ring-1 ring-slate-200">
                          Chỉnh sửa cuối: {lastModifiedLabel}
                        </div>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowCodeModal(true)}
                    className="mt-2.5 flex h-9 w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 text-xs font-semibold text-white active:scale-[0.98]"
                  >
                    <Download className="h-3.5 w-3.5 text-sky-300" />
                    Tải mã nguồn mới nhất (.html / .zip)
                  </button>
                </div>
              </div>
            </div>
          )}

          {tab === 'map' && (
            <div className="space-y-4">
              {/* Group 1 (PRIORITY): Standalone Mapbox GL JS */}
              <div className="rounded-xl border border-amber-200/90 bg-amber-50/45 p-2.5">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1 text-[11px] font-bold text-slate-900">
                    <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                    Mapbox GL JS (Ưu tiên)
                  </span>
                  <span
                    className={`rounded-md px-1.5 py-0.5 text-[9.5px] font-bold ${
                      mapboxReady
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {mapboxReady ? 'Đã kết nối' : 'Chưa gắn khóa'}
                  </span>
                </div>

                <p className="mb-2 text-[10.5px] leading-snug text-slate-700">
                  Mỗi phiên mở (<strong>12 tiếng</strong>) chỉ tính <strong>1 lượt</strong> — kéo, zoom, xoay tự do không tốn thêm lượt. Miễn phí <strong>50.000 lượt/tháng</strong> cho mỗi tài khoản.
                </p>

                {/* Per-user Mapbox Access Token Input with (i) Guide */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const check = validateMapboxPublicToken(mapboxTokenDraft);
                    if (!check.valid) {
                      setMapboxTokenError(check.error || 'Token không hợp lệ.');
                      return;
                    }
                    setMapboxTokenError('');
                    onChangeMapboxToken(check.token);
                    setMapboxTokenDraft(check.token);
                  }}
                  className="mb-2.5 rounded-xl bg-white p-2.5 ring-1 ring-amber-200/90 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <KeyRound className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                      <span className="text-[11px] font-bold text-slate-900">
                        Nhập khóa Mapbox của bạn
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowMapboxGuideModal(true)}
                        aria-label="Hướng dẫn lấy Mapbox Access Token"
                        title="Hướng dẫn lấy khóa Mapbox miễn phí"
                        className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-sky-100 text-sky-700 transition hover:bg-sky-200 active:scale-95"
                      >
                        <Info className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <span className="font-mono text-[9.5px] font-semibold text-slate-500">
                      pk.*
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <div className="relative flex-1">
                      <input
                        type={showMapboxTokenValue ? 'text' : 'password'}
                        autoComplete="off"
                        spellCheck={false}
                        value={mapboxTokenDraft}
                        onChange={(e) => {
                          setMapboxTokenDraft(e.target.value);
                          if (mapboxTokenError) setMapboxTokenError('');
                        }}
                        placeholder="Dán khóa pk.eyJ1..."
                        className="h-9 w-full rounded-lg border border-slate-300 bg-slate-50 pl-2.5 pr-8 font-mono text-[11px] text-slate-900 focus:border-sky-600 focus:bg-white focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowMapboxTokenValue((v) => !v)}
                        aria-label={showMapboxTokenValue ? 'Ẩn khóa' : 'Hiện khóa'}
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 flex h-6 w-6 items-center justify-center rounded-md text-slate-500 hover:bg-slate-200/70"
                      >
                        {showMapboxTokenValue ? (
                          <EyeOff className="h-3.5 w-3.5" />
                        ) : (
                          <Eye className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                    <button
                      type="submit"
                      disabled={!mapboxTokenDraft.trim()}
                      className="h-9 shrink-0 rounded-lg bg-slate-900 px-3 text-[11px] font-bold text-white active:scale-[0.98] disabled:opacity-40"
                    >
                      Áp dụng
                    </button>
                  </div>

                  {mapboxTokenError && (
                    <p className="text-[10.5px] font-semibold text-rose-600">{mapboxTokenError}</p>
                  )}

                  <div className="flex items-center justify-between gap-2 text-[10px] text-slate-500">
                    <span>
                      {userMapboxToken
                        ? 'Khóa đang lưu riêng trên máy này.'
                        : 'Chưa nhập khóa sẽ tạm hiển thị nền Esri + Carto.'}
                    </span>
                    {userMapboxToken && (
                      <button
                        type="button"
                        onClick={() => {
                          onChangeMapboxToken('');
                          setMapboxTokenDraft('');
                          setMapboxTokenError('');
                        }}
                        className="shrink-0 font-semibold text-rose-600 hover:underline"
                      >
                        Xóa khóa
                      </button>
                    )}
                  </div>
                </form>

                <div className="grid grid-cols-2 gap-1.5">
                  {BASEMAP_META_LIST.filter((b) => b.provider === 'mapbox').map((item) => {
                    const active = basemap === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => onChangeBasemap(item.id)}
                        className={`rounded-xl border px-2.5 py-2 text-left transition ${
                          active
                            ? 'border-slate-900 bg-slate-900 text-white shadow-xs'
                            : 'border-amber-200 bg-white text-slate-800 active:bg-amber-50'
                        }`}
                      >
                        <div className="flex items-center gap-1 truncate text-xs font-bold">
                          <Star className={`h-3 w-3 shrink-0 fill-amber-400 text-amber-400`} />
                          <span className="truncate">{item.label}</span>
                        </div>
                        <div className={`truncate text-[10px] ${active ? 'text-slate-300' : 'text-slate-500'}`}>
                          {item.description}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Group 2: Free comparison layers (Leaflet) */}
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-[11px] font-bold text-slate-800">
                    Nền miễn phí dự phòng (Leaflet)
                  </span>
                  <span className="font-mono text-[10px] text-emerald-700">6 lớp</span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {BASEMAP_META_LIST.filter((b) => b.provider === 'free').map((item) => {
                    const active = basemap === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => onChangeBasemap(item.id)}
                        className={`rounded-xl border px-2.5 py-2 text-left transition ${
                          active
                            ? 'border-sky-600 bg-sky-50 text-sky-950'
                            : 'border-slate-200 bg-white text-slate-800 active:bg-slate-50'
                        }`}
                      >
                        <div className="truncate text-xs font-bold">{item.label}</div>
                        <div className="truncate text-[10px] text-slate-500">{item.description}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Esri Wayback capture date selector */}
              {basemap === 'wayback' && (
                <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-sky-900">
                      Mốc thời gian ảnh vệ tinh (Wayback)
                    </span>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <span className="text-[10.5px] font-semibold text-slate-600">Nhãn đường</span>
                      <ToggleSwitch
                        checked={showWaybackLabels}
                        onChange={onChangeShowWaybackLabels}
                        activeColor="sky"
                        ariaLabel="Hiện nhãn đường trên nền Wayback"
                      />
                    </div>
                  </div>
                  <select
                    value={waybackReleaseId}
                    onChange={(e) => onChangeWaybackReleaseId(e.target.value)}
                    className="h-9 w-full rounded-lg border border-sky-200 bg-white px-2.5 font-mono text-xs font-semibold text-slate-900 focus:border-sky-600 focus:outline-none"
                  >
                    {waybackReleases.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Group 3: API Quota Counter & Warning Controls */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-900">
                    <AlertTriangle
                      className={`h-3.5 w-3.5 ${
                        quotaStatus.level === 'limit' || quotaStatus.level === 'critical'
                          ? 'text-rose-600'
                          : quotaStatus.level === 'warn'
                            ? 'text-amber-600'
                            : 'text-emerald-600'
                      }`}
                    />
                    Cảnh báo lượt mở API
                  </div>
                  <span className="font-mono text-[10px] font-semibold text-slate-500">
                    Tháng {quotaUsage.month}
                  </span>
                </div>

                <div>
                  <div className="flex items-baseline justify-between text-[11px]">
                    <span className="font-semibold text-slate-700">
                      Mapbox:{' '}
                      <span className="font-mono text-slate-900">
                        {quotaUsage.mapboxLoads.toLocaleString('vi-VN')}
                      </span>{' '}
                      / {quotaConfig.monthlyLimit.toLocaleString('vi-VN')}
                    </span>
                    <span
                      className={`font-mono font-bold ${
                        quotaStatus.level === 'limit' || quotaStatus.level === 'critical'
                          ? 'text-rose-600'
                          : quotaStatus.level === 'warn'
                            ? 'text-amber-600'
                            : 'text-emerald-700'
                      }`}
                    >
                      {quotaStatus.percent.toFixed(quotaStatus.percent < 1 ? 1 : 0)}%
                    </span>
                  </div>
                  <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-200">
                    <div
                      className={`h-full rounded-full transition-all ${
                        quotaStatus.level === 'limit' || quotaStatus.level === 'critical'
                          ? 'bg-rose-500'
                          : quotaStatus.level === 'warn'
                            ? 'bg-amber-500'
                            : 'bg-emerald-500'
                      }`}
                      style={{ width: `${Math.min(100, quotaStatus.percent)}%` }}
                    />
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[10px] text-slate-500">
                    <span>
                      Nền miễn phí đã mở: <strong className="font-mono text-slate-700">{quotaUsage.freeLoads}</strong> lượt
                    </span>
                    <span>
                      Còn <strong className="font-mono text-slate-700">{quotaStatus.remaining.toLocaleString('vi-VN')}</strong>
                    </span>
                  </div>
                </div>

                <div>
                  <div className="mb-1 text-[10.5px] font-semibold text-slate-600">
                    Giới hạn cảnh báo / tháng
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {[1000, 10000, 35000, 50000].map((lim) => (
                      <button
                        key={lim}
                        type="button"
                        onClick={() => onChangeQuotaConfig({ ...quotaConfig, monthlyLimit: lim })}
                        className={`h-7 rounded-lg font-mono text-[10.5px] font-semibold ${
                          quotaConfig.monthlyLimit === lim
                            ? 'bg-slate-900 text-white'
                            : 'bg-white text-slate-700 ring-1 ring-slate-200'
                        }`}
                      >
                        {lim >= 1000 ? `${lim / 1000}k` : lim}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-[10.5px]">
                    <span className="font-semibold text-slate-600">Báo vàng khi đạt</span>
                    <span className="font-mono font-bold text-amber-700">
                      {quotaConfig.warnPercent}% ({Math.round((quotaConfig.monthlyLimit * quotaConfig.warnPercent) / 100).toLocaleString('vi-VN')} lượt)
                    </span>
                  </div>
                  <input
                    type="range"
                    min="50"
                    max="90"
                    step="5"
                    value={quotaConfig.warnPercent}
                    onChange={(e) => {
                      const nextWarn = Number(e.target.value);
                      onChangeQuotaConfig({
                        ...quotaConfig,
                        warnPercent: nextWarn,
                        criticalPercent: Math.max(nextWarn + 5, Math.min(98, quotaConfig.criticalPercent)),
                      });
                    }}
                    className="mt-1 h-2 w-full appearance-none rounded-lg bg-slate-200 accent-amber-500"
                  />
                </div>

                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <div className="flex min-w-0 items-center gap-2">
                    <ToggleSwitch
                      checked={quotaConfig.autoFallbackOnLimit}
                      onChange={(v) =>
                        onChangeQuotaConfig({ ...quotaConfig, autoFallbackOnLimit: v })
                      }
                      activeColor="sky"
                      ariaLabel="Tự chuyển nền miễn phí khi đạt 100%"
                    />
                    <span className="text-[10.5px] font-medium leading-tight text-slate-700">
                      Tự chuyển nền miễn phí khi 100%
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={onResetQuotaUsage}
                    className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg bg-white px-2 text-[10.5px] font-semibold text-slate-700 ring-1 ring-slate-200 active:bg-slate-100"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Đặt lại
                  </button>
                </div>
              </div>

              {/* Group 4: Offline Tile Pre-cache for Current Map Viewport */}
              <div className="rounded-xl border border-emerald-200/90 bg-emerald-50/45 p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-[11px] font-bold text-slate-900">
                    <HardDriveDownload className="h-3.5 w-3.5 text-emerald-700" />
                    Tải trước bản đồ ngoại tuyến
                  </span>
                  <span className="font-mono text-[10px] font-semibold text-emerald-800">
                    Đã lưu: {offlineTileCount} ô
                  </span>
                </div>

                <p className="text-[10.5px] leading-snug text-slate-600">
                  Lưu sẵn ảnh vệ tinh / nhãn đường vùng đang xem vào bộ nhớ máy (tối đa {MAX_OFFLINE_TILES_PER_JOB} ô/lượt) để dùng nơi sóng yếu.
                </p>

                <div className="grid grid-cols-3 gap-1">
                  {(['15-17', '15-18', '16-18'] as const).map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      disabled={offlineDownloading}
                      onClick={() => setOfflineZoomPreset(preset)}
                      className={`h-7 rounded-lg font-mono text-[10.5px] font-semibold transition ${
                        offlineZoomPreset === preset
                          ? 'bg-emerald-700 text-white'
                          : 'bg-white text-slate-700 ring-1 ring-emerald-200'
                      }`}
                    >
                      z{preset}
                    </button>
                  ))}
                </div>

                {(() => {
                  const [zMin, zMax] = offlineZoomPreset.split('-').map(Number);
                  const est = currentBounds
                    ? estimateTileCount(currentBounds, zMin, zMax, basemap)
                    : null;
                  return (
                    <div className="space-y-2">
                      {est && (
                        <div className="flex items-center justify-between text-[10.5px] text-slate-600">
                          <span>
                            Ước tính: <strong className="font-mono text-slate-900">{Math.min(est.tiles, MAX_OFFLINE_TILES_PER_JOB)}</strong> ô
                            {est.tiles > MAX_OFFLINE_TILES_PER_JOB && (
                              <span className="text-amber-700"> (giới hạn {MAX_OFFLINE_TILES_PER_JOB}/{est.tiles})</span>
                            )}
                          </span>
                          <span className="font-mono font-semibold text-slate-700">
                            ~{Math.min(est.estimatedMB, (MAX_OFFLINE_TILES_PER_JOB * 18) / 1024).toFixed(1)} MB
                          </span>
                        </div>
                      )}

                      {offlineProgress && (
                        <div className="space-y-1">
                          <div className="h-2 w-full overflow-hidden rounded-full bg-emerald-100">
                            <div
                              className="h-full rounded-full bg-emerald-600 transition-all"
                              style={{
                                width: `${offlineProgress.total > 0 ? (offlineProgress.done / offlineProgress.total) * 100 : 0}%`,
                              }}
                            />
                          </div>
                          <div className="text-right font-mono text-[10px] text-emerald-800">
                            {offlineProgress.done}/{offlineProgress.total} ô
                          </div>
                        </div>
                      )}

                      <div className="flex gap-1.5">
                        {!offlineDownloading ? (
                          <button
                            type="button"
                            disabled={!currentBounds}
                            onClick={async () => {
                              if (!currentBounds) return;
                              const ctrl = new AbortController();
                              offlineAbortRef.current = ctrl;
                              setOfflineDownloading(true);
                              setOfflineProgress({ done: 0, total: Math.min(est?.tiles || 0, MAX_OFFLINE_TILES_PER_JOB) });
                              try {
                                const res = await downloadTilesForBounds(
                                  currentBounds,
                                  zMin,
                                  zMax,
                                  basemap,
                                  waybackReleaseId,
                                  {
                                    signal: ctrl.signal,
                                    onProgress: (done, total) => setOfflineProgress({ done, total }),
                                  }
                                );
                                const st = await getOfflineCacheStats();
                                setOfflineTileCount(st.tileCount);
                                onNotify(
                                  res.aborted
                                    ? `Đã dừng (${res.cached} ô mới đã lưu).`
                                    : `Đã tải ${res.cached} ô mới (${res.skipped} có sẵn).`
                                );
                              } catch (err) {
                                onNotify(err instanceof Error ? err.message : 'Không tải được bản đồ ngoại tuyến.');
                              } finally {
                                setOfflineDownloading(false);
                                setOfflineProgress(null);
                                offlineAbortRef.current = null;
                              }
                            }}
                            className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-700 text-xs font-bold text-white active:scale-[0.98] disabled:opacity-50"
                          >
                            <Download className="h-3.5 w-3.5" />
                            Tải vùng đang xem
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => offlineAbortRef.current?.abort()}
                            className="flex h-9 flex-1 items-center justify-center rounded-xl bg-rose-600 text-xs font-bold text-white"
                          >
                            Dừng tải
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={offlineDownloading || offlineTileCount === 0}
                          onClick={async () => {
                            await clearOfflineTileCache();
                            setOfflineTileCount(0);
                            onNotify('Đã xóa bộ nhớ đệm bản đồ ngoại tuyến');
                          }}
                          title="Xóa cache"
                          className="flex h-9 w-10 items-center justify-center rounded-xl bg-white text-rose-600 ring-1 ring-slate-200 disabled:opacity-40"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })()}
              </div>
            </div>
          )}

          {tab === 'gis' && (
            <div className="space-y-4">
              <div className="space-y-2.5">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                    Tỉnh / Thành phố (KT trục VN-2000)
                  </label>
                  <select
                    value={provinceId}
                    onChange={(e) => onChangeProvince(e.target.value, jumpOnSelect)}
                    className="h-10 w-full rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-900 focus:border-sky-600 focus:outline-none"
                  >
                    {VN_PROVINCES.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} — KT {formatMeridianLabel(p.centralMeridian)}
                      </option>
                    ))}
                  </select>
                  <div className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2">
                    <span className="text-[11px] font-semibold text-slate-700">
                      Chuyển bản đồ tới tỉnh đã chọn
                    </span>
                    <ToggleSwitch
                      checked={jumpOnSelect}
                      onChange={setJumpOnSelect}
                      activeColor="sky"
                      ariaLabel="Chuyển bản đồ tới tỉnh đã chọn"
                    />
                  </div>
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-slate-600">Múi chiếu</span>
                    <span className="font-mono text-slate-500">
                      KT {formatMeridianLabel(effMeridian)}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => onChangeZone(3)}
                      className={`h-9 rounded-xl border text-xs font-semibold ${
                        zone === 3
                          ? 'border-sky-600 bg-sky-50 text-sky-900'
                          : 'border-slate-200 text-slate-700'
                      }`}
                    >
                      Múi 3° (k=0.9999)
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangeZone(6)}
                      className={`h-9 rounded-xl border text-xs font-semibold ${
                        zone === 6
                          ? 'border-sky-600 bg-sky-50 text-sky-900'
                          : 'border-slate-200 text-slate-700'
                      }`}
                    >
                      Múi 6° (k=0.9996)
                    </button>
                  </div>
                </div>
              </div>

              <div className="space-y-3 border-t border-slate-100 pt-3">
                <div className="text-[11px] font-bold text-slate-800">Bộ lọc GPS tự động</div>

                <div>
                  <div className="flex justify-between text-[11px]">
                    <span className="text-slate-600">Khoảng cách ghi tối thiểu</span>
                    <span className="font-mono font-bold text-sky-700">{gpsFilter.minDistanceMeters}m</span>
                  </div>
                  <div className="mt-1 grid grid-cols-4 gap-1.5">
                    {[3, 5, 10, 15].map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => onChangeGpsFilter({ ...gpsFilter, minDistanceMeters: d })}
                        className={`h-8 rounded-lg font-mono text-xs font-semibold ${
                          gpsFilter.minDistanceMeters === d
                            ? 'bg-slate-900 text-white'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {d}m
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-[11px]">
                    <span className="text-slate-600">Bỏ qua sai số GPS &gt;</span>
                    <span className="font-mono font-bold text-rose-700">{gpsFilter.maxAccuracyMeters}m</span>
                  </div>
                  <input
                    type="range"
                    min="5"
                    max="30"
                    step="1"
                    value={gpsFilter.maxAccuracyMeters}
                    onChange={(e) =>
                      onChangeGpsFilter({ ...gpsFilter, maxAccuracyMeters: Number(e.target.value) })
                    }
                    className="mt-1.5 h-2 w-full appearance-none rounded-lg bg-slate-200 accent-sky-600"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-[11px]">
                    <span className="text-slate-600">Chống trôi đứng yên (tốc độ tối thiểu)</span>
                    <span className="font-mono font-bold text-slate-900">{gpsFilter.minSpeedMps.toFixed(2)} m/s</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="1.5"
                    step="0.05"
                    value={gpsFilter.minSpeedMps}
                    onChange={(e) =>
                      onChangeGpsFilter({ ...gpsFilter, minSpeedMps: Number(e.target.value) })
                    }
                    className="mt-1.5 h-2 w-full appearance-none rounded-lg bg-slate-200 accent-sky-600"
                  />
                </div>
              </div>
            </div>
          )}

          {tab === 'guide' && <UserGuideTab />}

          {tab === 'roadmap' && (
            <div className="space-y-3 text-[11.5px] leading-relaxed text-slate-700">
              <div className="rounded-xl bg-amber-50 p-2.5 text-amber-900">
                Bản web để xem trước trên điện thoại. Đề xuất kiến trúc khi chuyển sang app Android gốc:
              </div>
              <div>
                <div className="font-bold text-slate-900">B1: Tech Stack & CSDL</div>
                <p className="mt-1">
                  Chọn <strong>Kotlin Native</strong> (Foreground Service + FusedLocation chạy GPS tắt màn hình ổn định hơn Flutter, kèm Proj4J cho VN-2000 và MapLibre offline).
                </p>
                <p className="mt-1 font-mono text-[10.5px] text-slate-600">
                  Room: projects → survey_points → geo_photos
                </p>
              </div>
              <div>
                <div className="font-bold text-slate-900">B2: Lộ trình 3 giai đoạn</div>
                <ol className="mt-1 list-decimal space-y-1 pl-4">
                  <li><strong>GĐ 1:</strong> Bản đồ Hybrid + Tâm ngắm + Ghi tuyến nền + VN-2000.</li>
                  <li><strong>GĐ 2:</strong> Nút cấp nước + Kết cấu mặt đường + CameraX Watermark.</li>
                  <li><strong>GĐ 3:</strong> Xuất DXF 3 layer, KMZ, Excel bóc tách khối lượng.</li>
                </ol>
              </div>
            </div>
          )}
        </div>
      </div>

      {confirmRefresh && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-[1px]"
          onClick={() => !refreshing && setConfirmRefresh(false)}
        >
          <div
            className="w-full max-w-xs rounded-2xl bg-white p-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-2.5">
              <span
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                  wipeLocalOnRefresh ? 'bg-rose-100 text-rose-600' : 'bg-amber-100 text-amber-700'
                }`}
              >
                <AlertTriangle className="h-4.5 w-4.5" />
              </span>
              <div className="min-w-0 flex-1">
                <h3 className="text-sm font-bold text-slate-900">
                  Cảnh báo làm mới ứng dụng
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  Ứng dụng sẽ xóa bộ nhớ đệm cũ và tải lại trang. Nếu đang ghi GPS hoặc có thao tác chưa lưu trên Cloud, hãy kiểm tra trước khi tiếp tục.
                </p>
              </div>
            </div>

            <div
              className={`mt-3 flex items-center justify-between gap-2.5 rounded-xl border p-2.5 text-[11px] leading-snug transition ${
                wipeLocalOnRefresh
                  ? 'border-rose-300 bg-rose-50 text-rose-900'
                  : 'border-slate-200 bg-slate-50 text-slate-700'
              }`}
            >
              <span className="min-w-0">
                <strong>Xóa luôn toàn bộ dữ liệu trên máy</strong> (dự án, ảnh, cài đặt & bản đồ offline). Không thể hoàn tác nếu chưa xuất .zip hoặc đồng bộ Cloud!
              </span>
              <ToggleSwitch
                checked={wipeLocalOnRefresh}
                onChange={setWipeLocalOnRefresh}
                disabled={refreshing}
                activeColor="rose"
                ariaLabel="Xóa luôn toàn bộ dữ liệu trên máy"
              />
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={refreshing}
                onClick={() => setConfirmRefresh(false)}
                className="h-10 rounded-xl bg-slate-100 text-xs font-semibold text-slate-800 active:bg-slate-200 disabled:opacity-50"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={refreshing}
                onClick={async () => {
                  setRefreshing(true);
                  await hardRefreshApp(wipeLocalOnRefresh);
                }}
                className={`h-10 rounded-xl text-xs font-bold text-white active:scale-[0.98] disabled:opacity-60 ${
                  wipeLocalOnRefresh ? 'bg-rose-600' : 'bg-slate-900'
                }`}
              >
                {refreshing ? 'Đang làm mới...' : wipeLocalOnRefresh ? 'Xóa & tải lại' : 'Làm mới ngay'}
              </button>
            </div>
          </div>
        </div>
      )}

      <CodeExportModal
        open={showCodeModal}
        onClose={() => setShowCodeModal(false)}
        onNotify={onNotify}
        onStatusLoaded={setLastModifiedLabel}
      />

      {showMapboxGuideModal && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-[1px]"
          onClick={() => setShowMapboxGuideModal(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white p-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-100 text-sky-700">
                  <Info className="h-4.5 w-4.5" />
                </span>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Hướng dẫn lấy khóa Mapbox
                  </h3>
                  <p className="text-[10.5px] text-slate-500">
                    Miễn phí 50.000 lượt mở bản đồ / tháng
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowMapboxGuideModal(false)}
                aria-label="Đóng hướng dẫn"
                className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <ol className="mt-3 space-y-2 text-[11.5px] leading-relaxed text-slate-700">
              <li className="flex gap-2">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-900 font-mono text-[10px] font-bold text-white">
                  1
                </span>
                <span>
                  Vào trang <strong>mapbox.com</strong> và đăng ký tài khoản miễn phí (hoặc đăng nhập nếu đã có).
                </span>
              </li>
              <li className="flex gap-2">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-900 font-mono text-[10px] font-bold text-white">
                  2
                </span>
                <span>
                  Tại trang quản trị <strong>Account → Access tokens</strong>, tìm mục <strong>Default public token</strong> (hoặc bấm <em>Create a token</em> với quyền mặc định).
                </span>
              </li>
              <li className="flex gap-2">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-900 font-mono text-[10px] font-bold text-white">
                  3
                </span>
                <span>
                  Sao chép chuỗi khóa bắt đầu bằng <span className="rounded bg-slate-100 px-1 font-mono text-[11px] font-bold text-slate-900">pk.</span>, dán vào ô nhập trong ứng dụng rồi nhấn <strong>Áp dụng</strong>.
                </span>
              </li>
            </ol>

            <div className="mt-3 rounded-xl bg-amber-50 p-2.5 text-[10.5px] leading-snug text-amber-900 ring-1 ring-amber-200/80">
              <strong>Lưu ý bảo mật:</strong> Chỉ dán khóa công khai (<span className="font-mono font-semibold">pk.</span>), không nhập khóa bí mật (<span className="font-mono font-semibold">sk.</span>). Khóa chỉ lưu cục bộ trên máy của bạn và không chia sẻ cho người dùng khác.
            </div>

            <div className="mt-3.5 grid grid-cols-2 gap-2">
              <a
                href="https://account.mapbox.com/access-tokens/"
                target="_blank"
                rel="noopener noreferrer"
                className="flex h-9 items-center justify-center gap-1.5 rounded-xl bg-sky-600 text-xs font-bold text-white active:scale-[0.98]"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Mở trang Mapbox
              </a>
              <button
                type="button"
                onClick={() => setShowMapboxGuideModal(false)}
                className="h-9 rounded-xl bg-slate-100 text-xs font-semibold text-slate-800 active:bg-slate-200"
              >
                Đã hiểu
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
