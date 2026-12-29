import { Camera, Download, Film, FolderOpen, Image as ImageIcon, Loader2, Play, Trash2, Video, X } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { PipeMediaItem } from '../types/survey';
import { triggerDownload } from '../utils/exporters';
import { formatFileSize, formatVideoDuration, resolveMediaObjectUrl } from '../utils/pipeMedia';

interface PipeMediaLightboxProps {
  item: PipeMediaItem | null;
  onClose: () => void;
  onDelete?: (mediaId: string) => Promise<void> | void;
}

export const PipeMediaLightbox: React.FC<PipeMediaLightboxProps> = ({
  item,
  onClose,
  onDelete,
}) => {
  const [mediaUrl, setMediaUrl] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (!item) {
      setMediaUrl(null);
      return;
    }
    const resolved = resolveMediaObjectUrl(item);
    if (!resolved) {
      setMediaUrl(null);
      return;
    }
    setMediaUrl(resolved.url);
    return () => {
      if (resolved.revoke) {
        URL.revokeObjectURL(resolved.url);
      }
    };
  }, [item]);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.setAttribute('playsinline', 'true');
      videoRef.current.setAttribute('webkit-playsinline', 'true');
    }
  }, [mediaUrl, item?.id]);

  if (!item) return null;

  const handleDownload = async () => {
    try {
      if (item.blob instanceof Blob) {
        triggerDownload(item.blob, item.fileName);
        return;
      }
      if (item.dataUrl) {
        const res = await fetch(item.dataUrl);
        const blob = await res.blob();
        triggerDownload(blob, item.fileName);
      }
    } catch {
      // ignore download errors
    }
  };

  const handleDelete = async () => {
    if (!onDelete || deleting) return;
    setDeleting(true);
    try {
      await onDelete(item.id);
      onClose();
    } finally {
      setDeleting(false);
    }
  };

  const dateLabel = new Date(item.createdAt).toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <div
      className="fixed inset-0 z-[80] flex flex-col bg-slate-950/95 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex items-center justify-between gap-2 border-b border-white/10 px-4 pt-safe py-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            {item.kind === 'video' ? (
              <Video className="h-3.5 w-3.5 shrink-0 text-teal-400" />
            ) : (
              <ImageIcon className="h-3.5 w-3.5 shrink-0 text-sky-400" />
            )}
            <p className="truncate text-xs font-bold text-white">{item.pipeLabel}</p>
          </div>
          <p className="truncate font-mono text-[10px] text-slate-400">
            {dateLabel} · {formatFileSize(item.sizeBytes)}
            {item.kind === 'video' && item.durationSec ? ` · ${formatVideoDuration(item.durationSec)}` : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/10 text-white active:bg-white/20"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div
        className="flex flex-1 items-center justify-center overflow-hidden p-3"
        onClick={(e) => e.stopPropagation()}
      >
        {!mediaUrl ? (
          <div className="text-xs text-slate-400">Không đọc được tệp phương tiện.</div>
        ) : item.kind === 'video' ? (
          <video
            ref={videoRef}
            src={mediaUrl}
            controls
            playsInline
            preload="metadata"
            className="max-h-[72dvh] max-w-full rounded-xl bg-black shadow-2xl"
          />
        ) : (
          <img
            src={mediaUrl}
            alt={item.pipeLabel}
            className="max-h-[72dvh] max-w-full rounded-xl object-contain shadow-2xl"
          />
        )}
      </div>

      <div
        className="border-t border-white/10 bg-slate-950/90 px-4 pb-safe py-3"
        onClick={(e) => e.stopPropagation()}
      >
        {item.note && (
          <p className="mb-2 text-xs text-slate-200">{item.note}</p>
        )}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleDownload}
            className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-white/12 text-xs font-semibold text-white active:bg-white/20"
          >
            <Download className="h-4 w-4" />
            Tải xuống
          </button>
          {onDelete && (
            <button
              type="button"
              disabled={deleting}
              onClick={handleDelete}
              className="flex h-10 items-center justify-center gap-1.5 rounded-xl bg-rose-600/90 px-4 text-xs font-semibold text-white active:bg-rose-700 disabled:opacity-60"
            >
              <Trash2 className="h-4 w-4" />
              {deleting ? 'Đang xóa...' : 'Xóa'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

interface PipeMediaThumbProps {
  item: PipeMediaItem;
  onOpen: (item: PipeMediaItem) => void;
  onDelete: (mediaId: string) => Promise<void>;
}

const PipeMediaThumb: React.FC<PipeMediaThumbProps> = ({ item, onOpen, onDelete }) => {
  const [fallbackUrl, setFallbackUrl] = useState<string | null>(null);

  useEffect(() => {
    if (item.thumbnailUrl || item.kind === 'video') {
      setFallbackUrl(null);
      return;
    }
    const resolved = resolveMediaObjectUrl(item);
    if (!resolved) return;
    setFallbackUrl(resolved.url);
    return () => {
      if (resolved.revoke) URL.revokeObjectURL(resolved.url);
    };
  }, [item]);

  const previewSrc = item.thumbnailUrl || fallbackUrl;

  return (
    <div className="group relative aspect-square overflow-hidden rounded-xl border border-slate-200 bg-slate-900">
      <button
        type="button"
        onClick={() => onOpen(item)}
        className="relative flex h-full w-full items-center justify-center focus:outline-none"
      >
        {previewSrc ? (
          <img
            src={previewSrc}
            alt={item.fileName}
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex flex-col items-center justify-center gap-1 text-slate-300">
            <Film className="h-6 w-6 text-teal-400" />
            <span className="font-mono text-[9px] uppercase">Video</span>
          </div>
        )}

        {item.kind === 'video' && (
          <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-slate-950/25">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-950/75 text-white ring-1 ring-white/40">
              <Play className="ml-0.5 h-3.5 w-3.5 fill-current" />
            </span>
          </span>
        )}

        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-slate-950/80 via-slate-950/35 to-transparent px-1.5 pb-1 pt-3">
          <span className="font-mono text-[8.5px] font-semibold text-white/95">
            {formatFileSize(item.sizeBytes)}
          </span>
          {item.kind === 'video' && item.durationSec ? (
            <span className="rounded bg-slate-950/70 px-1 py-0.5 font-mono text-[8.5px] font-bold text-teal-300">
              {formatVideoDuration(item.durationSec)}
            </span>
          ) : null}
        </div>
      </button>

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          void onDelete(item.id);
        }}
        aria-label="Xóa tệp"
        title="Xóa tệp"
        className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-slate-950/70 text-white shadow-xs active:bg-rose-600"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
};

interface PipeMediaSectionProps {
  items: PipeMediaItem[];
  onAddFiles: (files: FileList) => Promise<void>;
  onDelete: (mediaId: string) => Promise<void>;
}

export const PipeMediaSection: React.FC<PipeMediaSectionProps> = ({
  items,
  onAddFiles,
  onDelete,
}) => {
  const [uploading, setUploading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [viewerItem, setViewerItem] = useState<PipeMediaItem | null>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setErrorMsg(null);
    setUploading(true);
    try {
      await onAddFiles(files);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể lưu tệp phương tiện.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const photoCount = items.filter((i) => i.kind === 'image').length;
  const videoCount = items.filter((i) => i.kind === 'video').length;

  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50/75 p-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-bold text-slate-700">
          Hình ảnh & Video của ống
        </span>
        <span className="font-mono text-[10px] font-semibold text-slate-500">
          {items.length === 0
            ? 'Chưa có tệp'
            : `${photoCount} ảnh · ${videoCount} video`}
        </span>
      </div>

      <div className="mt-2 grid grid-cols-3 gap-1.5">
        <label
          className={`flex h-9 cursor-pointer items-center justify-center gap-1 rounded-xl border border-sky-200 bg-white px-2 text-[11px] font-semibold text-sky-800 shadow-2xs active:bg-sky-50 ${
            uploading ? 'pointer-events-none opacity-60' : ''
          }`}
        >
          <Camera className="h-3.5 w-3.5 shrink-0 text-sky-600" />
          <span>Chụp ảnh</span>
          <input
            type="file"
            accept="image/*"
            capture="environment"
            className="sr-only"
            disabled={uploading}
            onChange={handleFileChange}
          />
        </label>

        <label
          className={`flex h-9 cursor-pointer items-center justify-center gap-1 rounded-xl border border-teal-200 bg-white px-2 text-[11px] font-semibold text-teal-800 shadow-2xs active:bg-teal-50 ${
            uploading ? 'pointer-events-none opacity-60' : ''
          }`}
        >
          <Video className="h-3.5 w-3.5 shrink-0 text-teal-600" />
          <span>Quay video</span>
          <input
            type="file"
            accept="video/*"
            capture="environment"
            className="sr-only"
            disabled={uploading}
            onChange={handleFileChange}
          />
        </label>

        <label
          className={`flex h-9 cursor-pointer items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-700 shadow-2xs active:bg-slate-100 ${
            uploading ? 'pointer-events-none opacity-60' : ''
          }`}
        >
          <FolderOpen className="h-3.5 w-3.5 shrink-0 text-slate-500" />
          <span>Thư viện</span>
          <input
            type="file"
            accept="image/*,video/*"
            multiple
            className="sr-only"
            disabled={uploading}
            onChange={handleFileChange}
          />
        </label>
      </div>

      {uploading && (
        <div className="mt-2 flex items-center gap-1.5 rounded-lg bg-sky-50 px-2.5 py-1.5 text-[11px] font-medium text-sky-800">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-600" />
          Đang xử lý và lưu ảnh/video...
        </div>
      )}

      {errorMsg && (
        <p className="mt-2 rounded-lg bg-rose-50 px-2.5 py-1.5 text-[10.5px] font-semibold text-rose-700">
          {errorMsg}
        </p>
      )}

      {items.length > 0 && (
        <div className="mt-2.5 grid grid-cols-3 gap-2">
          {items.map((item) => (
            <PipeMediaThumb
              key={item.id}
              item={item}
              onOpen={setViewerItem}
              onDelete={onDelete}
            />
          ))}
        </div>
      )}

      <PipeMediaLightbox
        item={viewerItem}
        onClose={() => setViewerItem(null)}
        onDelete={onDelete}
      />
    </div>
  );
};
