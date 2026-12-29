import {
  ArrowDown,
  ArrowUpRight,
  Check,
  Copy,
  Download,
  ExternalLink,
  Monitor,
  MoreVertical,
  PlusSquare,
  Share,
  Smartphone,
  X,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';

type DeviceTab = 'ios' | 'android' | 'desktop';

interface PWAInstallFloatingButtonProps {
  /** 'map' = màn hình bản đồ chính (tránh đè dock trên điện thoại), 'screen' = màn hình đăng nhập */
  placement?: 'map' | 'screen';
  /** Khi ở chế độ Xem trên màn hình bản đồ, dock thấp hơn nên hạ nút sát góc trái dưới hơn */
  compactDock?: boolean;
  onNotify?: (msg: string, tone?: 'info' | 'warn') => void;
}

const DISMISS_SESSION_KEY = 'thuylo_pwa_btn_dismissed_v1';

function detectDefaultTab(isIOS: boolean): DeviceTab {
  if (isIOS) return 'ios';
  if (typeof window !== 'undefined') {
    const ua = window.navigator.userAgent || '';
    if (/android/i.test(ua)) return 'android';
  }
  return 'desktop';
}

function detectIOSChrome(): boolean {
  if (typeof window === 'undefined') return false;
  return /CriOS/i.test(window.navigator.userAgent || '');
}

export const PWAInstallFloatingButton: React.FC<PWAInstallFloatingButtonProps> = ({
  placement = 'map',
  compactDock = false,
  onNotify,
}) => {
  const { isInstallable, isInstalled, isIOS, isInIframe, isInAppBrowser, install } =
    usePWAInstall();
  const [dismissed, setDismissed] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(DISMISS_SESSION_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [showIOSSpotlight, setShowIOSSpotlight] = useState(false);
  const [showGuideModal, setShowGuideModal] = useState(false);
  const [activeTab, setActiveTab] = useState<DeviceTab>(() => detectDefaultTab(isIOS));
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [installing, setInstalling] = useState(false);

  const isIOSChrome = useMemo(() => isIOS && detectIOSChrome(), [isIOS]);

  const appUrl = useMemo(() => {
    if (typeof window === 'undefined') return '';
    return `${window.location.origin}${window.location.pathname}`;
  }, []);

  // Tự động ẩn hoàn toàn nếu đã cài và đang chạy dưới dạng ứng dụng độc lập (standalone PWA)
  if (isInstalled || dismissed) {
    return null;
  }

  const handleCopyUrl = async () => {
    if (!appUrl) return;
    try {
      await navigator.clipboard.writeText(appUrl);
      setCopiedUrl(true);
      onNotify?.('Đã sao chép đường link ứng dụng.');
      window.setTimeout(() => setCopiedUrl(false), 2400);
    } catch {
      onNotify?.('Không sao chép tự động được — hãy sao chép trực tiếp từ thanh địa chỉ.', 'warn');
    }
  };

  const handleTriggerInstall = async () => {
    // 1. Android / Desktop (Chrome, Edge, Samsung Internet): bật thẳng hộp thoại cài đặt gốc của hệ thống
    if (isInstallable) {
      setInstalling(true);
      try {
        const outcome = await install();
        if (outcome === 'accepted') {
          onNotify?.('Đang cài ThủyLộ GIS ra màn hình chính...');
          setShowGuideModal(false);
          setShowIOSSpotlight(false);
          return;
        }
        if (outcome === 'dismissed') {
          onNotify?.('Đã hủy cài đặt — bạn có thể bấm lại bất cứ lúc nào.', 'info');
          return;
        }
      } finally {
        setInstalling(false);
      }
    }

    // 2. iPhone / iPad đang mở trực tiếp trên Safari hoặc Chrome iOS:
    // Apple không cho web tự cài 1 chạm -> bật mũi tên chỉ thẳng vào nút Chia sẻ trên thanh trình duyệt
    if (isIOS && !isInIframe && !isInAppBrowser) {
      setShowIOSSpotlight(true);
      return;
    }

    // 3. Trường hợp còn lại (khung xem trước iframe, Zalo/Facebook, Firefox, hoặc trình duyệt chưa bật prompt):
    setActiveTab(detectDefaultTab(isIOS));
    setShowGuideModal(true);
  };

  const handleDismiss = (e: React.MouseEvent) => {
    e.stopPropagation();
    setDismissed(true);
    try {
      sessionStorage.setItem(DISMISS_SESSION_KEY, '1');
    } catch {
      // ignore storage errors
    }
  };

  const positionClass =
    placement === 'screen'
      ? 'fixed left-[max(0.75rem,env(safe-area-inset-left))] bottom-[max(1rem,env(safe-area-inset-bottom))] z-30'
      : compactDock
        ? 'fixed left-[max(0.625rem,env(safe-area-inset-left))] bottom-[calc(4.25rem+env(safe-area-inset-bottom))] sm:bottom-[max(2.5rem,calc(2rem+env(safe-area-inset-bottom)))] sm:left-3 z-[25]'
        : 'fixed left-[max(0.625rem,env(safe-area-inset-left))] bottom-[calc(6.85rem+env(safe-area-inset-bottom))] sm:bottom-[max(2.5rem,calc(2rem+env(safe-area-inset-bottom)))] sm:left-3 z-[25]';

  return (
    <>
      <div className={`${positionClass} flex items-center`}>
        <div className="flex items-center overflow-hidden rounded-2xl bg-slate-900/92 text-white shadow-xl ring-1 ring-sky-400/45 backdrop-blur-md">
          <button
            type="button"
            disabled={installing}
            onClick={handleTriggerInstall}
            title="Cài đặt ứng dụng ThủyLộ GIS ra màn hình chính (iPhone, Android, Máy tính)"
            className="flex h-10 items-center gap-2 pl-3 pr-2.5 text-xs font-bold text-white transition hover:bg-white/10 active:scale-[0.98] disabled:opacity-60"
          >
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-sky-500 text-slate-950 shadow-xs">
              <Download className="h-3.5 w-3.5 stroke-[2.5]" />
            </span>
            <span className="whitespace-nowrap">
              {installing ? 'Đang cài...' : 'Cài đặt ngay'}
            </span>
          </button>
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Ẩn nút cài đặt"
            title="Ẩn tạm thời"
            className="flex h-10 w-7 items-center justify-center border-l border-white/10 text-slate-400 transition hover:bg-white/10 hover:text-white active:bg-white/15"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* iOS Live Spotlight Walkthrough: chỉ thẳng mũi tên vào nút Chia sẻ trên iPhone/iPad */}
      {showIOSSpotlight && (
        <div
          className="fixed inset-0 z-[95] flex flex-col justify-between bg-slate-950/70 p-4 backdrop-blur-[2px]"
          onClick={() => setShowIOSSpotlight(false)}
        >
          {/* Nếu mở bằng Chrome iOS: nút Chia sẻ nằm góc trên phải */}
          {isIOSChrome ? (
            <div className="flex flex-col items-end pt-2" onClick={(e) => e.stopPropagation()}>
              <div className="mb-1.5 mr-2 flex items-center gap-1 rounded-full bg-sky-500 px-2.5 py-1 text-[11px] font-bold text-slate-950 shadow-lg animate-bounce">
                <span>Bấm Chia sẻ ở đây</span>
                <ArrowUpRight className="h-4 w-4 stroke-[2.5]" />
              </div>
              <div className="w-full max-w-sm rounded-2xl bg-slate-900 p-4 text-white shadow-2xl ring-1 ring-sky-400/40">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <img
                      src={
                        import.meta.env.BASE_URL === '/'
                          ? '/pwa-192x192.png'
                          : `${import.meta.env.BASE_URL}pwa-192x192.png`
                      }
                      alt="ThủyLộ GIS"
                      className="h-9 w-9 rounded-xl ring-1 ring-white/20"
                    />
                    <div>
                      <div className="text-sm font-bold">Đưa ra màn hình chính iPhone</div>
                      <div className="text-[11px] text-sky-300">Chỉ cần 2 chạm (quy định iOS)</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowIOSSpotlight(false)}
                    aria-label="Đóng"
                    className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/10 text-slate-300"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <ol className="mt-3 space-y-2 text-xs text-slate-200">
                  <li className="flex items-center gap-2 rounded-xl bg-white/8 px-3 py-2">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-sky-500 font-mono text-[10px] font-bold text-slate-950">
                      1
                    </span>
                    <span>
                      Chạm biểu tượng{' '}
                      <strong className="inline-flex items-center gap-0.5 text-sky-300">
                        <Share className="h-3.5 w-3.5" /> Chia sẻ
                      </strong>{' '}
                      ở góc trên bên phải thanh địa chỉ.
                    </span>
                  </li>
                  <li className="flex items-center gap-2 rounded-xl bg-white/8 px-3 py-2">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500 font-mono text-[10px] font-bold text-slate-950">
                      2
                    </span>
                    <span>
                      Chọn{' '}
                      <strong className="inline-flex items-center gap-0.5 text-emerald-300">
                        <PlusSquare className="h-3.5 w-3.5" /> Thêm vào Màn hình chính
                      </strong>{' '}
                      → bấm <strong>Thêm</strong>.
                    </span>
                  </li>
                </ol>
              </div>
            </div>
          ) : (
            <div />
          )}

          {/* Mặc định Safari iPhone: nút Chia sẻ nằm chính giữa mép dưới */}
          {!isIOSChrome && (
            <div
              className="mx-auto flex w-full max-w-sm flex-col items-center pb-[max(0.5rem,env(safe-area-inset-bottom))]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="w-full rounded-2xl bg-slate-900 p-4 text-white shadow-2xl ring-1 ring-sky-400/45">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <img
                      src={
                        import.meta.env.BASE_URL === '/'
                          ? '/pwa-192x192.png'
                          : `${import.meta.env.BASE_URL}pwa-192x192.png`
                      }
                      alt="ThủyLộ GIS"
                      className="h-9 w-9 rounded-xl ring-1 ring-white/20"
                    />
                    <div>
                      <div className="text-sm font-bold">Đưa ra màn hình chính iPhone</div>
                      <div className="text-[11px] text-sky-300">
                        2 chạm trực tiếp trên Safari (quy định Apple iOS)
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowIOSSpotlight(false)}
                    aria-label="Đóng"
                    className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/10 text-slate-300"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <ol className="mt-3 space-y-2 text-xs text-slate-200">
                  <li className="flex items-center gap-2 rounded-xl bg-white/8 px-3 py-2">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-sky-500 font-mono text-[10px] font-bold text-slate-950">
                      1
                    </span>
                    <span>
                      Chạm biểu tượng{' '}
                      <strong className="inline-flex items-center gap-0.5 text-sky-300">
                        <Share className="h-3.5 w-3.5" /> Chia sẻ
                      </strong>{' '}
                      ngay bên dưới mũi tên chỉ.
                    </span>
                  </li>
                  <li className="flex items-center gap-2 rounded-xl bg-white/8 px-3 py-2">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500 font-mono text-[10px] font-bold text-slate-950">
                      2
                    </span>
                    <span>
                      Kéo xuống chọn{' '}
                      <strong className="inline-flex items-center gap-0.5 text-emerald-300">
                        <PlusSquare className="h-3.5 w-3.5" /> Thêm vào Màn hình chính
                      </strong>{' '}
                      → bấm <strong>Thêm</strong>.
                    </span>
                  </li>
                </ol>
              </div>

              {/* Mũi tên chỉ thẳng xuống biểu tượng Share ở thanh đáy Safari */}
              <div className="mt-2 flex flex-col items-center gap-0.5 text-sky-400 animate-bounce">
                <span className="rounded-full bg-sky-500 px-2.5 py-0.5 text-[10.5px] font-bold text-slate-950 shadow">
                  Bấm nút Chia sẻ ở đây
                </span>
                <ArrowDown className="h-6 w-6 stroke-[2.75] drop-shadow" />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Modal hướng dẫn đầy đủ (dùng khi mở trong iframe, Zalo/FB, hoặc trình duyệt chưa bật prompt gốc) */}
      {showGuideModal && (
        <div
          className="fixed inset-0 z-[90] flex items-end justify-center bg-slate-950/75 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
          onClick={() => setShowGuideModal(false)}
        >
          <div
            className="flex max-h-[90dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl bg-white text-slate-900 shadow-2xl ring-1 ring-slate-200 sm:rounded-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-2.5 bg-slate-900 px-4 py-3.5 text-white">
              <div className="flex min-w-0 items-center gap-2.5">
                <img
                  src={
                    import.meta.env.BASE_URL === '/'
                      ? '/pwa-192x192.png'
                      : `${import.meta.env.BASE_URL}pwa-192x192.png`
                  }
                  alt="ThủyLộ GIS"
                  className="h-10 w-10 shrink-0 rounded-xl bg-slate-800 ring-1 ring-white/20"
                />
                <div className="min-w-0">
                  <h3 className="truncate text-sm font-bold">Cài đặt ThủyLộ GIS (PWA)</h3>
                  <p className="truncate text-[11px] text-sky-300">
                    Đưa ứng dụng ra màn hình chính để mở nhanh
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                aria-label="Đóng"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/10 text-slate-200 active:bg-white/20"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3.5">
              {/* Cảnh báo nếu đang ở trong iframe xem trước: kèm nút mở tab độc lập 1 chạm */}
              {isInIframe && (
                <div className="space-y-2 rounded-xl border border-sky-200 bg-sky-50 p-3 text-[11.5px] leading-relaxed text-slate-800">
                  <div className="font-bold text-slate-950">
                    Mở tab riêng để bấm cài đặt trực tiếp
                  </div>
                  <p className="text-slate-700">
                    Trình duyệt chặn cài ứng dụng bên trong khung xem trước. Bấm nút bên dưới để mở link độc lập trên{' '}
                    <strong>Chrome / Safari</strong> rồi nhấn <strong>Cài đặt ngay</strong>:
                  </p>
                  <a
                    href={appUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex h-9 w-full items-center justify-center gap-1.5 rounded-xl bg-sky-600 text-xs font-bold text-white shadow-sm active:scale-[0.98]"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Mở trang độc lập để cài ngay
                  </a>
                </div>
              )}

              {!isInIframe && isInAppBrowser && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-[11.5px] leading-relaxed text-amber-950">
                  <div className="flex items-center gap-1.5 font-bold">
                    <ExternalLink className="h-3.5 w-3.5 shrink-0 text-amber-700" />
                    Đang mở trong Zalo / Facebook
                  </div>
                  <p className="mt-0.5 text-amber-900">
                    Nhấn nút <strong>⋮</strong> hoặc <strong>⋯</strong> ở góc trên → chọn{' '}
                    <strong>Mở bằng trình duyệt</strong> (Safari trên iPhone / Chrome trên Android) rồi bấm{' '}
                    <strong>Cài đặt ngay</strong>.
                  </p>
                </div>
              )}

              {/* Chọn nền tảng */}
              <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setActiveTab('ios')}
                  className={`flex h-8 items-center justify-center gap-1 rounded-lg transition ${
                    activeTab === 'ios'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Smartphone className="h-3.5 w-3.5" />
                  iPhone / iPad
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('android')}
                  className={`flex h-8 items-center justify-center gap-1 rounded-lg transition ${
                    activeTab === 'android'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Smartphone className="h-3.5 w-3.5" />
                  Android
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('desktop')}
                  className={`flex h-8 items-center justify-center gap-1 rounded-lg transition ${
                    activeTab === 'desktop'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Monitor className="h-3.5 w-3.5" />
                  Máy tính
                </button>
              </div>

              {activeTab === 'ios' && (
                <div className="space-y-2.5 text-xs leading-relaxed text-slate-700">
                  <div className="flex items-start gap-2.5 rounded-xl bg-slate-50 p-2.5 ring-1 ring-slate-200/80">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-sky-600 font-mono text-[11px] font-bold text-white">
                      1
                    </span>
                    <div>
                      Mở trang web bằng <strong>Safari</strong> trên iPhone/iPad.
                    </div>
                  </div>
                  <div className="flex items-start gap-2.5 rounded-xl bg-slate-50 p-2.5 ring-1 ring-slate-200/80">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-sky-600 font-mono text-[11px] font-bold text-white">
                      2
                    </span>
                    <div>
                      Nhấn biểu tượng{' '}
                      <span className="inline-flex items-center gap-1 rounded bg-sky-100 px-1.5 py-0.5 font-semibold text-sky-900">
                        <Share className="h-3 w-3" /> Chia sẻ
                      </span>{' '}
                      ở thanh dưới cùng Safari.
                    </div>
                  </div>
                  <div className="flex items-start gap-2.5 rounded-xl bg-slate-50 p-2.5 ring-1 ring-slate-200/80">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-sky-600 font-mono text-[11px] font-bold text-white">
                      3
                    </span>
                    <div>
                      Chọn{' '}
                      <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-1.5 py-0.5 font-semibold text-emerald-900">
                        <PlusSquare className="h-3 w-3" /> Thêm vào Màn hình chính
                      </span>{' '}
                      → bấm <strong>Thêm</strong>.
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'android' && (
                <div className="space-y-2.5 text-xs leading-relaxed text-slate-700">
                  {isInstallable && (
                    <button
                      type="button"
                      onClick={handleTriggerInstall}
                      className="flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-sky-600 text-xs font-bold text-white shadow-sm active:scale-[0.98]"
                    >
                      <Download className="h-4 w-4" />
                      Cài đặt trực tiếp ngay (1 chạm)
                    </button>
                  )}
                  <div className="flex items-start gap-2.5 rounded-xl bg-slate-50 p-2.5 ring-1 ring-slate-200/80">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-sky-600 font-mono text-[11px] font-bold text-white">
                      1
                    </span>
                    <div>
                      Mở trang web bằng <strong>Google Chrome</strong> (hoặc Edge / Samsung Internet).
                    </div>
                  </div>
                  <div className="flex items-start gap-2.5 rounded-xl bg-slate-50 p-2.5 ring-1 ring-slate-200/80">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-sky-600 font-mono text-[11px] font-bold text-white">
                      2
                    </span>
                    <div>
                      Nhấn menu{' '}
                      <span className="inline-flex items-center rounded bg-slate-200 px-1 py-0.5 font-bold text-slate-900">
                        <MoreVertical className="h-3 w-3" />
                      </span>{' '}
                      góc trên phải → chọn <strong>Cài đặt ứng dụng</strong> (hoặc{' '}
                      <strong>Thêm vào màn hình chính</strong>) → <strong>Cài đặt</strong>.
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'desktop' && (
                <div className="space-y-2.5 text-xs leading-relaxed text-slate-700">
                  {isInstallable && (
                    <button
                      type="button"
                      onClick={handleTriggerInstall}
                      className="flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-sky-600 text-xs font-bold text-white shadow-sm active:scale-[0.98]"
                    >
                      <Download className="h-4 w-4" />
                      Cài đặt trực tiếp ngay (1 chạm)
                    </button>
                  )}
                  <div className="flex items-start gap-2.5 rounded-xl bg-slate-50 p-2.5 ring-1 ring-slate-200/80">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-sky-600 font-mono text-[11px] font-bold text-white">
                      1
                    </span>
                    <div>
                      Mở trên <strong>Chrome</strong> hoặc <strong>Edge</strong> rồi bấm biểu tượng{' '}
                      <strong>Cài đặt</strong> ở cuối thanh địa chỉ (hoặc menu{' '}
                      <strong>⋮ → Cài đặt trang dưới dạng ứng dụng</strong>).
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="flex items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-4 py-3">
              <button
                type="button"
                onClick={handleCopyUrl}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-white px-3 text-xs font-semibold text-slate-800 ring-1 ring-slate-200 active:scale-95"
              >
                {copiedUrl ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    Đã sao chép link
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5 text-sky-600" />
                    Sao chép link
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="inline-flex h-9 items-center rounded-xl bg-slate-900 px-4 text-xs font-bold text-white active:scale-95"
              >
                Đã hiểu
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
