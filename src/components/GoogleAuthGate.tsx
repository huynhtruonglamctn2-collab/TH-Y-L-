import {
  AlertCircle,
  ArrowRight,
  Camera,
  Cloud,
  Download,
  FolderCheck,
  WifiOff,
} from 'lucide-react';
import React, { useState } from 'react';
import { User } from 'firebase/auth';
import { DRIVE_ROOT_FOLDER_NAME } from '../utils/googleDriveSync';
import { CodeExportModal } from './CodeExportModal';
import { PWAInstallFloatingButton } from './PWAInstallFloatingButton';

interface GoogleAuthGateProps {
  isCheckingAuth: boolean;
  existingUser: User | null;
  isSigningIn: boolean;
  errorMsg: string | null;
  isOffline?: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  onContinueWithoutLogin: () => void;
}

const GoogleGLogo: React.FC = () => (
  <svg viewBox="0 0 48 48" className="h-5 w-5 shrink-0" aria-hidden="true">
    <path
      fill="#EA4335"
      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
    />
    <path
      fill="#4285F4"
      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
    />
    <path
      fill="#FBBC05"
      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
    />
    <path
      fill="#34A853"
      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
    />
  </svg>
);

export const GoogleAuthGate: React.FC<GoogleAuthGateProps> = ({
  isCheckingAuth,
  existingUser,
  isSigningIn,
  errorMsg,
  isOffline = false,
  onSignIn,
  onSignOut,
  onContinueWithoutLogin,
}) => {
  const [showCodeModal, setShowCodeModal] = useState(false);
  const [gateToast, setGateToast] = useState<string | null>(null);

  const showGateNotice = (msg: string) => {
    setGateToast(msg);
    setTimeout(() => {
      setGateToast((curr) => (curr === msg ? null : curr));
    }, 3200);
  };

  return (
    <div className="relative flex h-dvh w-full flex-col items-center overflow-y-auto bg-slate-950 px-4 py-5 pb-20 text-white">
      {/* Subtle topographic grid backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 opacity-20"
        style={{
          backgroundImage:
            'radial-gradient(circle at 20% 18%, rgba(14,165,233,0.45), transparent 46%), radial-gradient(circle at 82% 82%, rgba(16,185,129,0.32), transparent 44%), linear-gradient(to right, rgba(148,163,184,0.12) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.12) 1px, transparent 1px)',
          backgroundSize: '100% 100%, 100% 100%, 36px 36px, 36px 36px',
        }}
      />

      {gateToast && (
        <div className="fixed top-4 left-1/2 z-30 -translate-x-1/2 rounded-xl bg-slate-900/95 px-3.5 py-2 text-xs font-semibold text-sky-200 shadow-xl ring-1 ring-sky-400/35 backdrop-blur-md">
          {gateToast}
        </div>
      )}

      <div className="relative z-10 my-auto w-full max-w-sm rounded-3xl bg-slate-900/90 p-5 shadow-2xl ring-1 ring-white/15 backdrop-blur-xl">
        {/* Brand header */}
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-white p-1 shadow-sm ring-1 ring-white/25">
            <img
              src={
                import.meta.env.BASE_URL === '/'
                  ? '/assets/aistudio/image_0a82307f.png'
                  : `${import.meta.env.BASE_URL}assets/aistudio/image_0a82307f.png`
              }
              alt="ThủyLộ GIS"
              className="h-full w-full object-contain"
            />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg font-bold tracking-tight text-white">ThủyLộ GIS</h1>
            <p className="text-xs text-slate-400">Khảo sát tuyến ống · VN-2000</p>
          </div>
        </div>

        {isCheckingAuth ? (
          <div className="mt-6 flex flex-col items-center justify-center gap-3 py-6">
            <div className="h-7 w-7 animate-spin rounded-full border-2 border-sky-400/30 border-t-sky-400" />
            <p className="text-xs font-medium text-slate-300">Đang kiểm tra phiên đăng nhập...</p>
            <button
              type="button"
              onClick={onContinueWithoutLogin}
              className="mt-2 inline-flex h-9 items-center gap-1.5 rounded-xl bg-white/10 px-3.5 text-xs font-semibold text-slate-200 ring-1 ring-white/15 hover:bg-white/15 active:scale-[0.98]"
            >
              Vào dùng không đăng nhập
              <ArrowRight className="h-3.5 w-3.5 text-sky-400" />
            </button>
          </div>
        ) : (
          <>
            <p className="mt-4 text-[13px] leading-relaxed text-slate-300">
              {existingUser
                ? 'Chọn kết nối Google Drive để tiếp tục đồng bộ dự án, hoặc vào dùng ngay không cần đăng nhập.'
                : 'Chọn một trong hai cách sử dụng bên dưới để bắt đầu khảo sát tuyến ống trên bản đồ.'}
            </p>

            {existingUser && (
              <div className="mt-3 flex items-center justify-between gap-2 rounded-xl bg-white/5 px-3 py-2 ring-1 ring-white/10">
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold text-white">
                    {existingUser.displayName || 'Tài khoản Google'}
                  </div>
                  <div className="truncate font-mono text-[10.5px] text-slate-400">
                    {existingUser.email}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="shrink-0 rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:bg-white/15"
                >
                  Đăng xuất
                </button>
              </div>
            )}

            {/* What connecting unlocks */}
            <div className="mt-3.5 space-y-2 rounded-2xl bg-white/[0.04] p-3 ring-1 ring-white/10">
              <div className="flex items-start gap-2.5 text-xs text-slate-200">
                <FolderCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                <span>
                  Tự tạo thư mục{' '}
                  <strong className="font-mono text-[11px] text-emerald-300">
                    {DRIVE_ROOT_FOLDER_NAME}
                  </strong>{' '}
                  trên Google Drive của người đang đăng nhập.
                </span>
              </div>
              <div className="flex items-start gap-2.5 text-xs text-slate-200">
                <Camera className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" />
                <span>Tự động tải ảnh chụp có dấu tọa độ VN-2000 lên thư mục dự án.</span>
              </div>
              <div className="flex items-start gap-2.5 text-xs text-slate-200">
                <Cloud className="mt-0.5 h-4 w-4 shrink-0 text-indigo-400" />
                <span>
                  Đồng bộ tuyến khảo sát giữa điện thoại và máy tính, hỗ trợ đổi tài khoản bất kỳ lúc nào.
                </span>
              </div>
            </div>

            {errorMsg && (
              <div className="mt-3 flex items-start gap-2 rounded-xl bg-rose-500/15 px-3 py-2 text-[11.5px] leading-snug text-rose-200 ring-1 ring-rose-400/35">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* Option 1: Sign in & Connect Google Drive */}
            <div className="mt-4">
              <div className="mb-1.5 flex items-center justify-between text-[10.5px] font-semibold uppercase tracking-wider text-sky-300/90">
                <span>Cách 1 · Đồng bộ Google Drive</span>
              </div>
              <button
                type="button"
                disabled={isSigningIn}
                onClick={onSignIn}
                className="flex h-12 w-full items-center justify-center gap-3 rounded-xl bg-white px-4 text-sm font-semibold text-slate-800 shadow-lg transition hover:bg-slate-50 active:scale-[0.98] disabled:opacity-60"
              >
                <GoogleGLogo />
                <span>
                  {isSigningIn
                    ? 'Đang mở đăng nhập Google...'
                    : existingUser
                      ? 'Kết nối Google Drive / Đổi tài khoản'
                      : 'Đăng nhập & kết nối Drive'}
                </span>
              </button>
              <p className="mt-1.5 text-center text-[10.5px] leading-snug text-slate-400">
                Chỉ truy cập thư mục do ứng dụng tạo trên Google Drive của bạn.
              </p>
            </div>

            {/* Divider */}
            <div className="my-3.5 flex items-center gap-2.5">
              <div className="h-px flex-1 bg-white/10" />
              <span className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
                hoặc
              </span>
              <div className="h-px flex-1 bg-white/10" />
            </div>

            {/* Option 2: Enter without signing in */}
            <div>
              <div className="mb-1.5 flex items-center justify-between text-[10.5px] font-semibold uppercase tracking-wider text-emerald-300/90">
                <span>Cách 2 · Dùng ngay trên máy</span>
                {isOffline && (
                  <span className="inline-flex items-center gap-1 normal-case tracking-normal text-amber-300">
                    <WifiOff className="h-3 w-3" />
                    Ngoại tuyến
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={onContinueWithoutLogin}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-white/10 px-4 text-sm font-semibold text-white ring-1 ring-white/20 transition hover:bg-white/15 active:scale-[0.98]"
              >
                <span>Vào dùng không đăng nhập</span>
                <ArrowRight className="h-4 w-4 text-emerald-300" />
              </button>
              <p className="mt-1.5 text-center text-[10.5px] leading-snug text-slate-400">
                Dữ liệu lưu cục bộ trên thiết bị · Có thể đăng nhập Drive bất cứ lúc nào.
              </p>
            </div>

          </>
        )}
      </div>

      {/* Bottom-left floating PWA install button */}
      <PWAInstallFloatingButton placement="screen" onNotify={showGateNotice} />

      {/* Bottom-right floating web code download (.zip / .html) icon button */}
      <button
        type="button"
        onClick={() => setShowCodeModal(true)}
        aria-label="Tải mã nguồn Web (.zip / .html)"
        title="Tải mã nguồn Web (.zip / .html)"
        className="fixed right-[max(1rem,env(safe-area-inset-right))] bottom-[max(1rem,env(safe-area-inset-bottom))] z-20 flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-900/90 text-sky-300 shadow-2xl ring-1 ring-white/20 backdrop-blur-md transition hover:bg-slate-800 hover:text-white active:scale-95"
      >
        <Download className="h-5 w-5" />
      </button>

      <CodeExportModal
        open={showCodeModal}
        onClose={() => setShowCodeModal(false)}
        onNotify={showGateNotice}
      />
    </div>
  );
};
