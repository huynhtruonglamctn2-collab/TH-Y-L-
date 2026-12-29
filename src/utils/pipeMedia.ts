import { PipeMediaItem, PipeMediaKind, SurveyPipeLink, SurveyPoint, SurveyProject } from '../types/survey';

export function buildSegmentPipeKey(routeId: 'main' | string, toPointId: string): string {
  return `seg:${routeId}:${toPointId}`;
}

export function buildLinkPipeKey(linkId: string): string {
  return `link:${linkId}`;
}

export function buildAllPointsMap(project: SurveyProject | null): Map<string, SurveyPoint> {
  const map = new Map<string, SurveyPoint>();
  if (!project) return map;
  for (const pt of project.points) map.set(pt.id, pt);
  for (const br of project.branches || []) {
    for (const pt of br.points) map.set(pt.id, pt);
  }
  for (const pt of project.standalonePoints || []) map.set(pt.id, pt);
  return map;
}

export interface ResolvedPipeLink {
  link: SurveyPipeLink;
  fromPoint: SurveyPoint;
  toPoint: SurveyPoint;
}

export function resolveProjectPipeLinks(project: SurveyProject | null): ResolvedPipeLink[] {
  if (!project || !project.pipeLinks || project.pipeLinks.length === 0) return [];
  const byId = buildAllPointsMap(project);
  const resolved: ResolvedPipeLink[] = [];
  for (const link of project.pipeLinks) {
    const fromPoint = byId.get(link.fromPointId);
    const toPoint = byId.get(link.toPointId);
    if (fromPoint && toPoint && fromPoint.id !== toPoint.id) {
      resolved.push({ link, fromPoint, toPoint });
    }
  }
  return resolved;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatVideoDuration(sec?: number): string {
  if (typeof sec !== 'number' || !Number.isFinite(sec) || sec <= 0) return '';
  const total = Math.round(sec);
  const mins = Math.floor(total / 60);
  const rem = total % 60;
  return `${mins}:${String(rem).padStart(2, '0')}`;
}

export function resolveMediaObjectUrl(item: PipeMediaItem): { url: string; revoke: boolean } | null {
  if (item.blob instanceof Blob) {
    return { url: URL.createObjectURL(item.blob), revoke: true };
  }
  if (item.dataUrl) {
    return { url: item.dataUrl, revoke: false };
  }
  return null;
}

/** Resize an uploaded/captured image cleanly for iOS & Android memory safety */
async function compressPipeImageFile(file: File): Promise<{ blob: Blob; thumbnailUrl: string }> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = (e) => reject(e);
      el.src = url;
    });

    const srcW = img.naturalWidth || img.width || 1280;
    const srcH = img.naturalHeight || img.height || 960;
    const maxDim = 1440;
    const maxSide = Math.max(srcW, srcH);
    const scale = maxSide > maxDim ? maxDim / maxSide : 1;
    const w = Math.max(1, Math.round(srcW * scale));
    const h = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { blob: file, thumbnailUrl: '' };
    }
    ctx.drawImage(img, 0, 0, w, h);

    // Small poster thumbnail (max 320px)
    const thumbScale = Math.min(1, 320 / Math.max(w, h));
    const tw = Math.max(1, Math.round(w * thumbScale));
    const th = Math.max(1, Math.round(h * thumbScale));
    const thumbCanvas = document.createElement('canvas');
    thumbCanvas.width = tw;
    thumbCanvas.height = th;
    const tCtx = thumbCanvas.getContext('2d');
    tCtx?.drawImage(canvas, 0, 0, tw, th);
    const thumbnailUrl = thumbCanvas.toDataURL('image/jpeg', 0.72);

    const blob = await new Promise<Blob>((resolve) => {
      canvas.toBlob(
        (b) => resolve(b || file),
        'image/jpeg',
        0.86
      );
    });
    return { blob, thumbnailUrl };
  } catch {
    return { blob: file, thumbnailUrl: '' };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Extract video duration and first-frame thumbnail safely (with timeout for iOS Safari) */
async function extractVideoMetadata(
  file: File
): Promise<{ thumbnailUrl?: string; durationSec?: number }> {
  const url = URL.createObjectURL(file);
  return new Promise((resolve) => {
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;
    video.setAttribute('playsinline', 'true');
    video.setAttribute('webkit-playsinline', 'true');

    let finished = false;
    const done = (result: { thumbnailUrl?: string; durationSec?: number }) => {
      if (finished) return;
      finished = true;
      window.clearTimeout(timer);
      video.pause();
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(url);
      resolve(result);
    };

    const timer = window.setTimeout(() => {
      done({
        durationSec:
          Number.isFinite(video.duration) && video.duration > 0 ? video.duration : undefined,
      });
    }, 3500);

    video.onloadedmetadata = () => {
      const durationSec =
        Number.isFinite(video.duration) && video.duration > 0 ? video.duration : undefined;
      try {
        video.currentTime = Math.min(0.25, (durationSec || 1) * 0.1);
      } catch {
        done({ durationSec });
      }
    };

    video.onseeked = () => {
      const durationSec =
        Number.isFinite(video.duration) && video.duration > 0 ? video.duration : undefined;
      try {
        const vw = video.videoWidth || 320;
        const vh = video.videoHeight || 180;
        const scale = Math.min(1, 320 / Math.max(vw, vh));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(vw * scale));
        canvas.height = Math.max(1, Math.round(vh * scale));
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const thumbnailUrl = canvas.toDataURL('image/jpeg', 0.72);
          done({ thumbnailUrl, durationSec });
          return;
        }
      } catch {
        // ignore canvas taint / decode issues
      }
      done({ durationSec });
    };

    video.onerror = () => done({});
    video.src = url;
  });
}

const MAX_VIDEO_BYTES = 85 * 1024 * 1024; // 85 MB safe limit for IndexedDB on mobile

export async function createPipeMediaItemFromFile(params: {
  file: File;
  projectId: string;
  pipeKey: string;
  pipeLabel: string;
  note?: string;
}): Promise<PipeMediaItem> {
  const { file, projectId, pipeKey, pipeLabel, note = '' } = params;
  const mime = (file.type || '').toLowerCase();
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  const isVideo =
    mime.startsWith('video/') ||
    ['mp4', 'mov', 'm4v', 'webm', '3gp', 'mkv'].includes(ext);
  const kind: PipeMediaKind = isVideo ? 'video' : 'image';

  if (isVideo && file.size > MAX_VIDEO_BYTES) {
    throw new Error('Video quá lớn (tối đa 85 MB). Hãy quay ngắn hơn hoặc chọn video nhẹ hơn.');
  }

  const now = Date.now();
  const id = `pmedia_${now}_${Math.random().toString(36).slice(2, 6)}`;

  if (kind === 'image') {
    const { blob, thumbnailUrl } = await compressPipeImageFile(file);
    const cleanName = file.name
      ? file.name.replace(/\.[^.]+$/, '') + '.jpg'
      : `ong_${now}.jpg`;
    return {
      id,
      projectId,
      pipeKey,
      pipeLabel,
      kind: 'image',
      mimeType: blob.type || 'image/jpeg',
      fileName: cleanName,
      blob,
      thumbnailUrl: thumbnailUrl || undefined,
      sizeBytes: blob.size,
      note: note.trim(),
      createdAt: now,
    };
  }

  const { thumbnailUrl, durationSec } = await extractVideoMetadata(file);
  return {
    id,
    projectId,
    pipeKey,
    pipeLabel,
    kind: 'video',
    mimeType: file.type || 'video/mp4',
    fileName: file.name || `video_ong_${now}.mp4`,
    blob: file,
    thumbnailUrl,
    durationSec,
    sizeBytes: file.size,
    note: note.trim(),
    createdAt: now,
  };
}
