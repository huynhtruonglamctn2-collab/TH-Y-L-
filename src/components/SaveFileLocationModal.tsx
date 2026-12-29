import { Download, FolderOpen, Share2, X } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import {
  SaveLocationPromptRequest,
  registerSaveLocationPromptHandler,
  saveBlobDirect,
  saveBlobWithNativePicker,
  shareBlobWithOS,
} from '../utils/fileSave';

interface SaveFileLocationModalProps {
  onNotify?: (msg: string, tone?: 'info' | 'warn') => void;
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} B`;
}

export const SaveFileLocationModal: React.FC<SaveFileLocationModalProps> = ({ onNotify }) => {
  const [req, setReq] = useState<SaveLocationPromptRequest | null>(null);
  const [filenameDraft, setFilenameDraft] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    registerSaveLocationPromptHandler((incoming) => {
      setReq(incoming);
      setFilenameDraft(incoming.filename);
      setBusy(false);
    });
    return () => {
      registerSaveLocationPromptHandler(null);
    };
  }, []);

  if (!req) return null;

  const dotIdx = req.filename.lastIndexOf('.');
  const origExt = dotIdx >= 0 ? req.filename.slice(dotIdx) : '';

  const resolveFinalName = (): string => {
    const trimmed = filenameDraft.trim() || req.filename;
    if (origExt && !trimmed.toLowerCase().endsWith(origExt.toLowerCase())) {
      return `${trimmed}${origExt}`;
    }
    return trimmed;
  };

  const handleChooseLocation = async () => {
    if (busy) return;
    const finalName = resolveFinalName();
    setBusy(true);
    try {
      if (req.mode === 'picker') {
        const res = await saveBlobWithNativePicker(req.blob, finalName);
        if (res === 'saved') {
          onNotify?.(`Đã lưu tệp "${finalName}" vào thư mục đã chọn.`);
          setReq(null);
          return;
        }
        if (res === 'cancelled') {
          setBusy(false);
          return;
        }
      } else if (req.mode === 'share') {
        const res = await shareBlobWithOS(req.blob, finalName);
        if (res === 'shared') {
          onNotify?.(`Đã mở bảng chọn nơi lưu cho "${finalName}".`);
          setReq(null);
          return;
        }
        if (res === 'cancelled') {
          setBusy(false);
          return;
        }
      }
      saveBlobDirect(req.blob, finalName);
      onNotify?.(`Đã tải tệp "${finalName}".`);
      setReq(null);
    } finally {
      setBusy(false);
    }
  };

  const handleDirectDownload = () => {
    const finalName = resolveFinalName();
    saveBlobDirect(req.blob, finalName);
    onNotify?.(`Đã tải "${finalName}" về thư mục Tải xuống.`);
    setReq(null);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Chọn vị trí lưu tệp"
      className="fixed inset-0 z-[90] flex items-end justify-center bg-slate-950/65 backdrop-blur-[1px] sm:items-center sm:p-4"
      onClick={() => !busy && setReq(null)}
    >
      <div
        className="w-full max-w-sm rounded-t-3xl bg-white p-4 text-slate-900 shadow-2xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-100 text-sky-700">
              {req.mode === 'share' ? (
                <Share2 className="h-4.5 w-4.5" />
              ) : (
                <FolderOpen className="h-4.5 w-4.5" />
              )}
            </span>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-900">Chọn vị trí lưu tệp</h3>
              <p className="font-mono text-[10.5px] text-slate-500">
                Dung lượng: {formatBytes(req.blob.size)}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => setReq(null)}
            aria-label="Đóng"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-3">
          <label className="mb-1 block text-[11px] font-semibold text-slate-600">
            Tên tệp tải về
          </label>
          <input
            type="text"
            value={filenameDraft}
            onChange={(e) => setFilenameDraft(e.target.value)}
            className="h-10 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 font-mono text-xs text-slate-900 focus:border-sky-600 focus:bg-white focus:outline-none"
          />
        </div>

        <p className="mt-2 text-[11px] leading-snug text-slate-500">
          {req.mode === 'share'
            ? 'Bấm nút bên dưới để chọn lưu vào Tệp (Files), thư mục riêng, Google Drive hoặc gửi Zalo.'
            : req.mode === 'picker'
              ? 'Bấm nút bên dưới để mở hộp thoại chọn đúng thư mục lưu trên máy tính.'
              : 'Bạn có thể đổi tên tệp trước khi tải về. Mẹo: trên Chrome/Edge hoặc điện thoại iOS/Android, ứng dụng tự mở hộp thoại chọn thư mục lưu.'}
        </p>

        <div className="mt-3.5 space-y-2 pb-[env(safe-area-inset-bottom)]">
          {req.mode !== 'rename' ? (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleChooseLocation()}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-sky-600 text-xs font-bold text-white shadow-sm transition hover:bg-sky-700 active:scale-[0.98] disabled:opacity-60"
              >
                {req.mode === 'share' ? (
                  <>
                    <Share2 className="h-4 w-4" />
                    Chọn nơi lưu / Chia sẻ tệp...
                  </>
                ) : (
                  <>
                    <FolderOpen className="h-4 w-4" />
                    Chọn thư mục lưu...
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={handleDirectDownload}
                className="flex h-9 w-full items-center justify-center gap-1.5 rounded-xl bg-slate-100 text-xs font-semibold text-slate-700 transition hover:bg-slate-200 active:scale-[0.98]"
              >
                <Download className="h-3.5 w-3.5" />
                Tải nhanh về thư mục Tải xuống
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={handleDirectDownload}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-sky-600 text-xs font-bold text-white shadow-sm transition hover:bg-sky-700 active:scale-[0.98] disabled:opacity-60"
            >
              <Download className="h-4 w-4" />
              Lưu tệp ngay
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
