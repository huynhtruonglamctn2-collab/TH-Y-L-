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
  const [codeStatus, setCodeStatus] = useState<{
    configured: boolean;
    claimed: boolean;
    lastModifiedLabel?: string;
  } | null>(null);
  const [lastModifiedLabel, setLastModifiedLabel] = useState<string>(BAKED_LAST_MODIFIED_LABEL);
  const [codeStatusLoading, setCodeStatusLoading] = useState(false);
  const [codePassword, setCodePassword] = useState('');
  const [codeConfirmPassword, setCodeConfirmPassword] = useState('');
  const [exportFormat, setExportFormat] = useState<'zip' | 'html'>('zip');
  const [codeError, setCodeError] = useState('');
  const [codeBusy, setCodeBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setCodePassword('');
    setCodeConfirmPassword('');
    setCodeError('');
    setCodeStatusLoading(true);

    fetch('/api/code-export/status', { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) throw new Error('status');
        return (await res.json()) as {
          configured: boolean;
          claimed: boolean;
          lastModifiedLabel?: string;
          lastModifiedIso?: string;
        };
      })
      .then((data) => {
        if (!active) return;
        const label =
          data.lastModifiedLabel ||
          (data.lastModifiedIso ? formatVietnamDateTime(data.lastModifiedIso) : BAKED_LAST_MODIFIED_LABEL);
        if (label) {
          setLastModifiedLabel(label);
          onStatusLoaded?.(label);
        }
        setCodeStatus({
          configured: Boolean(data.configured),
          claimed: Boolean(data.claimed),
          lastModifiedLabel: label,
        });
      })
      .catch(() => {
        if (!active) return;
        setCodeStatus(null);
        setCodeError('Không kết nối được máy chủ xuất mã nguồn.');
      })
      .finally(() => {
        if (active) setCodeStatusLoading(false);
      });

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

  const handleDownloadCode = async (e: React.FormEvent) => {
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

  return (
    <div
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
              <Lock className="h-4.5 w-4.5" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {codeStatus && !codeStatus.configured && !codeStatus.claimed
                  ? 'Đặt mật khẩu lần đầu'
                  : 'Tải mã nguồn Web'}
              </h3>
              <p className="text-[10.5px] text-slate-500">
                {codeStatus?.lastModifiedLabel || lastModifiedLabel
                  ? `Chỉnh sửa cuối: ${codeStatus?.lastModifiedLabel || lastModifiedLabel}`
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
            Đang kiểm tra trạng thái...
          </p>
        ) : codeStatus && !codeStatus.configured && !codeStatus.claimed ? (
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
            {/* Chọn định dạng: Cách 1 (Gói Web .zip) hoặc Cách 2 (1 file .html duy nhất) */}
            <div className="grid grid-cols-2 gap-1.5">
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
                    Đủ PWA
                  </span>
                </div>
                <span className="mt-1 text-[10px] leading-snug text-slate-600">
                  Trọn bộ hosting (Netlify / Cloudflare) đủ PDF &amp; PWA.
                </span>
              </button>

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
                    Gọn nhẹ
                  </span>
                </div>
                <span className="mt-1 text-[10px] leading-snug text-slate-600">
                  Gộp hết JS, CSS, PDF &amp; icon vào 1 tệp HTML duy nhất.
                </span>
              </button>
            </div>

            <input
              type="password"
              autoComplete="current-password"
              value={codePassword}
              onChange={(e) => setCodePassword(e.target.value)}
              placeholder="Nhập mật khẩu tải mã nguồn"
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
                className={`flex h-10 items-center justify-center gap-1 rounded-xl text-xs font-bold text-white disabled:opacity-60 ${
                  exportFormat === 'html' ? 'bg-indigo-600' : 'bg-sky-600'
                }`}
              >
                <Download className="h-3.5 w-3.5" />
                {codeBusy
                  ? 'Đang đóng gói...'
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
