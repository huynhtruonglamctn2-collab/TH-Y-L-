import { Archive, Download, FileCode2, Lock, X } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { triggerDownload } from '../utils/exporters';

export function formatVietnamDateTime(isoOrMs: string | number): string {
  const d = new Date(isoOrMs);
  if (Number.isNaN(d.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value || '00';
  return `${get('day')}/${get('month')}/${get('year')} ${get('hour')}:${get('minute')}:${get('second')} (GMT+7)`;
}

export const BAKED_LAST_MODIFIED_LABEL =
  typeof __APP_LAST_MODIFIED_ISO__ === 'string' && __APP_LAST_MODIFIED_ISO__
    ? formatVietnamDateTime(__APP_LAST_MODIFIED_ISO__)
    : '';

interface StaticDownloadsMeta {
  stamp?: string;
  html?: string;
  htmlFilename?: string;
  htmlBytes?: number;
  zip?: string;
  zipFilename?: string;
  zipBytes?: number;
}

function formatSizeMb(bytes?: number): string {
  if (!bytes || !Number.isFinite(bytes)) return '';
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getBasePath(): string {
  const raw = import.meta.env.BASE_URL || '/';
  return raw.endsWith('/') ? raw : `${raw}/`;
}

interface CodeExportModalProps {
  open: boolean;
  onClose: () => void;
  onNotify?: (msg: string) => void;
  onStatusLoaded?: (lastModifiedLabel: string) => void;
}

export const CodeExportModal: React.FC<CodeExportModalProps> = ({
  open,
  onClose,
  onNotify,
  onStatusLoaded,
}) => {
  const [exportMode, setExportMode] = useState<'server' | 'static' | 'unavailable'>('server');
  const [staticDownloads, setStaticDownloads] = useState<StaticDownloadsMeta | null>(null);
  const [codeStatus, setCodeStatus] = useState<{
    configured: boolean;
    claimed: boolean;
    lastModifiedLabel?: string;
  } | null>(null);
  const [lastModifiedLabel, setLastModifiedLabel] = useState<string>(BAKED_LAST_MODIFIED_LABEL);
  const [codeStatusLoading, setCodeStatusLoading] = useState(false);
  const [codePassword, setCodePassword] = useState('');
  const [codeConfirmPassword, setCodeConfirmPassword] = useState('');
  const [exportFormat, setExportFormat] = useState<'zip' | 'html'>('html');
  const [codeError, setCodeError] = useState('');
  const [codeBusy, setCodeBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setCodePassword('');
    setCodeConfirmPassword('');
    setCodeError('');
    setCodeStatusLoading(true);
    setStaticDownloads(null);

    const loadStatus = async () => {
      // 1. Try Node server API first (AI Studio / local server.ts with password gate)
      try {
        const res = await fetch('/api/code-export/status', { cache: 'no-store' });
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        if (res.ok && ct.includes('json')) {
          const data = (await res.json()) as {
            configured: boolean;
            claimed: boolean;
            lastModifiedLabel?: string;
            lastModifiedIso?: string;
          };
          if (!active) return;
          const label =
            data.lastModifiedLabel ||
            (data.lastModifiedIso ? formatVietnamDateTime(data.lastModifiedIso) : BAKED_LAST_MODIFIED_LABEL);
          if (label) {
            setLastModifiedLabel(label);
            onStatusLoaded?.(label);
          }
          setExportMode('server');
          setCodeStatus({
            configured: Boolean(data.configured),
            claimed: Boolean(data.claimed),
            lastModifiedLabel: label,
          });
          setCodeStatusLoading(false);
          return;
        }
      } catch {
        // Fall through to static hosting mode
      }

      // 2. Static hosting mode (GitHub Pages / Netlify / Cloudflare): read build-info.json
      try {
        const base = getBasePath();
        const res = await fetch(`${base}build-info.json?_t=${Date.now()}`, { cache: 'no-store' });
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        if (res.ok && ct.includes('json')) {
          const info = (await res.json()) as {
            lastModifiedLabel?: string;
            lastModifiedIso?: string;
            builtAtIso?: string;
            downloads?: StaticDownloadsMeta;
          };
          if (!active) return;
          const label =
            info.lastModifiedLabel ||
            (info.builtAtIso ? formatVietnamDateTime(info.builtAtIso) : '') ||
            (info.lastModifiedIso ? formatVietnamDateTime(info.lastModifiedIso) : '') ||
            BAKED_LAST_MODIFIED_LABEL;
          if (label) {
            setLastModifiedLabel(label);
            onStatusLoaded?.(label);
          }
          if (info.downloads && (info.downloads.html || info.downloads.zip)) {
            setStaticDownloads(info.downloads);
            setExportMode('static');
            setCodeStatus(null);
            setCodeStatusLoading(false);
            return;
          }
        }
      } catch {
        // ignore
      }

      if (!active) return;
      setExportMode('unavailable');
      setCodeStatus(null);
      setCodeError('Không kết nối được máy chủ xuất mã nguồn hoặc bản tĩnh chưa đóng gói tệp tải.');
      setCodeStatusLoading(false);
    };

    void loadStatus();

    return () => {
      active = false;
    };
  }, [open, onStatusLoaded]);

  if (!open) return null;

  const handleSetupCodePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setCodeError('');
    const pw = codePassword.trim();
    if (pw.length < 6) {
      setCodeError('Mật khẩu cần tối thiểu 6 ký tự.');
      return;
    }
    if (pw !== codeConfirmPassword.trim()) {
      setCodeError('Hai ô mật khẩu chưa khớp.');
      return;
    }
    setCodeBusy(true);
    try {
      const res = await fetch('/api/code-export/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: pw }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setCodeError(data.error || 'Không thiết lập được mật khẩu.');
        return;
      }
      setCodeStatus({ configured: false, claimed: true, lastModifiedLabel });
      setCodeConfirmPassword('');
      setCodePassword('');
      onNotify?.('Đã thiết lập mật khẩu tải mã nguồn');
    } catch {
      setCodeError('Lỗi kết nối máy chủ.');
    } finally {
      setCodeBusy(false);
    }
  };

  const handleDownloadStatic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!staticDownloads || codeBusy) return;
    setCodeError('');
    const relPath = exportFormat === 'html' ? staticDownloads.html : staticDownloads.zip;
    if (!relPath) {
      setCodeError('Định dạng này chưa có sẵn trên bản tĩnh hiện tại.');
      return;
    }
    const base = getBasePath();
    const url = `${base}${relPath.replace(/^\/+/, '')}?_t=${Date.now()}`;
    const fileName =
      exportFormat === 'html'
        ? staticDownloads.htmlFilename || 'thuylo-gis-latest.html'
        : staticDownloads.zipFilename || 'thuylo-gis-web-latest.zip';

    setCodeBusy(true);
    try {
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) {
        setCodeError('Không tải được bản đóng gói mới nhất. Vui lòng thử lại.');
        return;
      }
      const blob = await res.blob();
      triggerDownload(blob, fileName);
      onClose();
      onNotify?.(
        exportFormat === 'zip'
          ? `Đã tạo ${fileName} (gói web tĩnh mới nhất) — chọn vị trí để lưu.`
          : `Đã tạo ${fileName} (1 file HTML mới nhất gộp trọn bộ) — chọn vị trí để lưu.`
      );
    } catch {
      setCodeError(
        exportFormat === 'zip'
          ? 'Lỗi kết nối khi tải gói web (.zip).'
          : 'Lỗi kết nối khi tải file HTML.'
      );
    } finally {
      setCodeBusy(false);
    }
  };

  const handleDownloadCode = async (e: React.FormEvent) => {
    if (exportMode === 'static') {
      await handleDownloadStatic(e);
      return;
    }
    e.preventDefault();
    setCodeError('');
    const pw = codePassword.trim();
    if (!pw) {
      setCodeError('Vui lòng nhập mật khẩu.');
      return;
    }
    setCodeBusy(true);
    try {
      const res = await fetch('/api/code-export/download', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: pw, format: exportFormat }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setCodeError(
          data.error ||
            (exportFormat === 'zip'
              ? 'Không tải được gói web (.zip).'
              : 'Không tải được file HTML.')
        );
        return;
      }
      const blob = await res.blob();
      const cd = res.headers.get('Content-Disposition') || '';
      const match = cd.match(/filename="([^"]+)"/);
      const fileName = match
        ? match[1]
        : exportFormat === 'zip'
          ? 'thuylo-gis-web.zip'
          : 'thuylo-gis.html';
      triggerDownload(blob, fileName);
      setCodePassword('');
      onClose();
      onNotify?.(
        exportFormat === 'zip'
          ? `Đã tải ${fileName} (gói web tĩnh hoàn chỉnh)`
          : `Đã tải ${fileName} (1 file HTML gộp trọn bộ)`
      );
    } catch {
      setCodeError(
        exportFormat === 'zip'
          ? 'Lỗi kết nối khi tải gói web (.zip).'
          : 'Lỗi kết nối khi tải file HTML.'
      );
    } finally {
      setCodeBusy(false);
    }
  };

  const htmlSizeText = formatSizeMb(staticDownloads?.htmlBytes);
  const zipSizeText = formatSizeMb(staticDownloads?.zipBytes);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Tải mã nguồn Web"
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-[1px]"
      onClick={() => !codeBusy && onClose()}
    >
      <div
        className="w-full max-w-sm rounded-2xl bg-white p-4 text-slate-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-sky-300">
              {exportMode === 'static' ? (
                <FileCode2 className="h-4.5 w-4.5" />
              ) : (
                <Lock className="h-4.5 w-4.5" />
              )}
            </span>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {exportMode === 'server' && codeStatus && !codeStatus.configured && !codeStatus.claimed
                  ? 'Đặt mật khẩu lần đầu'
                  : 'Tải mã nguồn Web (Mới nhất)'}
              </h3>
              <p className="text-[10.5px] text-slate-500">
                {codeStatus?.lastModifiedLabel || lastModifiedLabel
                  ? `Bản cập nhật: ${codeStatus?.lastModifiedLabel || lastModifiedLabel}`
                  : 'Luôn đóng gói theo phiên bản mới nhất'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={codeBusy}
            onClick={onClose}
            aria-label="Đóng"
            className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {codeStatusLoading ? (
          <p className="py-6 text-center text-xs font-medium text-slate-500">
            Đang kiểm tra phiên bản mới nhất...
          </p>
        ) : exportMode === 'server' && codeStatus && !codeStatus.configured && !codeStatus.claimed ? (
          <form onSubmit={handleSetupCodePassword} className="mt-3 space-y-2.5">
            <p className="rounded-xl bg-amber-50 p-2.5 text-[11px] leading-snug text-amber-900 ring-1 ring-amber-200/80">
              Chưa gắn biến <span className="font-mono font-semibold">DOWNLOAD_CODE_PASSWORD</span> trong Secrets. Hãy đặt mật khẩu quản trị ngay bây giờ (mật khẩu chỉ được lưu dạng băm trên máy chủ).
            </p>
            <input
              type="password"
              autoComplete="new-password"
              value={codePassword}
              onChange={(e) => setCodePassword(e.target.value)}
              placeholder="Mật khẩu mới (≥ 6 ký tự)"
              className="h-10 w-full rounded-xl border border-slate-300 px-3 text-sm font-medium text-slate-900 focus:border-sky-600 focus:outline-none"
            />
            <input
              type="password"
              autoComplete="new-password"
              value={codeConfirmPassword}
              onChange={(e) => setCodeConfirmPassword(e.target.value)}
              placeholder="Nhập lại mật khẩu"
              className="h-10 w-full rounded-xl border border-slate-300 px-3 text-sm font-medium text-slate-900 focus:border-sky-600 focus:outline-none"
            />
            {codeError && (
              <p className="text-[11px] font-semibold text-rose-600">{codeError}</p>
            )}
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                disabled={codeBusy}
                onClick={onClose}
                className="h-10 rounded-xl bg-slate-100 text-xs font-semibold text-slate-800"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={codeBusy}
                className="h-10 rounded-xl bg-slate-900 text-xs font-bold text-white disabled:opacity-60"
              >
                {codeBusy ? 'Đang lưu...' : 'Lưu mật khẩu'}
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleDownloadCode} className="mt-3 space-y-2.5">
            {/* Chọn định dạng: 1 file (.html) hoặc Gói Web (.zip) */}
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                disabled={codeBusy}
                onClick={() => setExportFormat('html')}
                className={`flex flex-col items-start rounded-xl border p-2.5 text-left transition ${
                  exportFormat === 'html'
                    ? 'border-indigo-600 bg-indigo-50 ring-1 ring-indigo-600/30'
                    : 'border-slate-200 bg-slate-50/70 hover:bg-slate-100'
                }`}
              >
                <div className="flex w-full items-center justify-between gap-1">
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-900">
                    <FileCode2 className="h-3.5 w-3.5 text-indigo-600" />
                    1 file (.html)
                  </span>
                  <span className="rounded bg-indigo-600 px-1 py-0.5 text-[8.5px] font-bold text-white">
                    {htmlSizeText || 'Gọn nhẹ'}
                  </span>
                </div>
                <span className="mt-1 text-[10px] leading-snug text-slate-600">
                  Gộp đủ JS, CSS, PDF, phím tắt &amp; icon vào 1 tệp HTML mới nhất.
                </span>
              </button>

              <button
                type="button"
                disabled={codeBusy}
                onClick={() => setExportFormat('zip')}
                className={`flex flex-col items-start rounded-xl border p-2.5 text-left transition ${
                  exportFormat === 'zip'
                    ? 'border-sky-600 bg-sky-50 ring-1 ring-sky-600/30'
                    : 'border-slate-200 bg-slate-50/70 hover:bg-slate-100'
                }`}
              >
                <div className="flex w-full items-center justify-between gap-1">
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-900">
                    <Archive className="h-3.5 w-3.5 text-sky-600" />
                    Gói Web (.zip)
                  </span>
                  <span className="rounded bg-sky-600 px-1 py-0.5 text-[8.5px] font-bold text-white">
                    {zipSizeText || 'Đủ PWA'}
                  </span>
                </div>
                <span className="mt-1 text-[10px] leading-snug text-slate-600">
                  Trọn bộ hosting (Netlify / Cloudflare) đủ PDF &amp; PWA.
                </span>
              </button>
            </div>

            {exportMode === 'server' && (
              <input
                type="password"
                autoComplete="current-password"
                value={codePassword}
                onChange={(e) => setCodePassword(e.target.value)}
                placeholder="Nhập mật khẩu tải mã nguồn"
                className="h-10 w-full rounded-xl border border-slate-300 px-3 text-sm font-medium text-slate-900 focus:border-sky-600 focus:outline-none"
              />
            )}

            {exportMode === 'static' && (
              <p className="rounded-xl bg-emerald-50 px-2.5 py-2 text-[10.5px] leading-snug text-emerald-900 ring-1 ring-emerald-200/80">
                Bản đóng gói trực tiếp từ mã nguồn mới nhất trên GitHub Pages — sẵn sàng tải về ngay.
              </p>
            )}

            {codeError && (
              <p className="text-[11px] font-semibold text-rose-600">{codeError}</p>
            )}

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                disabled={codeBusy}
                onClick={onClose}
                className="h-10 rounded-xl bg-slate-100 text-xs font-semibold text-slate-800"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={codeBusy || exportMode === 'unavailable'}
                className={`flex h-10 items-center justify-center gap-1 rounded-xl text-xs font-bold text-white disabled:opacity-60 ${
                  exportFormat === 'html' ? 'bg-indigo-600' : 'bg-sky-600'
                }`}
              >
                <Download className="h-3.5 w-3.5" />
                {codeBusy
                  ? 'Đang tải...'
                  : exportFormat === 'zip'
                    ? 'Tải Web (.zip)'
                    : 'Tải 1 file (.html)'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
