import JSZip from 'jszip';
import { GeoPhoto, NodeMeta, PipeMediaItem, SurveyProject } from '../types/survey';
import {
  buildDxfString,
  buildEpanetInpString,
  buildExcelArrayBuffer,
  buildKmzBlob,
  buildPhotoFileMap,
  ExportOptions,
  sanitizeFileName,
  triggerDownload,
} from './exporters';
import { loadNodeTypes } from './nodeTypes';

export const PACKAGE_FORMAT = 'thuylo-gis-package';
export const PACKAGE_VERSION = 1;

export interface PhotoManifestItem extends Omit<GeoPhoto, 'dataUrl'> {
  fileName: string;
}

export interface PipeMediaManifestItem extends Omit<PipeMediaItem, 'blob' | 'dataUrl'> {
  archiveFileName: string;
}

export interface ProjectPackageManifest {
  format: typeof PACKAGE_FORMAT;
  version: number;
  exportedAt: number;
  project: SurveyProject;
  photos: PhotoManifestItem[];
  pipeMedia?: PipeMediaManifestItem[];
  nodeTypes?: NodeMeta[];
}

export interface ImportedPackageData {
  project: SurveyProject;
  photos: GeoPhoto[];
  pipeMedia?: PipeMediaItem[];
  exportedAt: number;
  nodeTypes?: NodeMeta[];
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array | null {
  const parts = dataUrl.split(',');
  if (parts.length < 2) return null;
  try {
    const bin = atob(parts[1]);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

function uint8ArrayToDataUrl(bytes: Uint8Array, mime = 'image/jpeg'): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return `data:${mime};base64,${btoa(binary)}`;
}

/**
 * Đóng gói trọn bộ hồ sơ dự án thành 1 tệp .zip:
 *   - project.json            (Dữ liệu gốc để nhập lại / ghi đè không mất bất kỳ thông tin nào)
 *   - ANH_HIEN_TRUONG/*.jpg   (Toàn bộ ảnh watermark đặt tên theo thứ tự cọc)
 *   - *_VN2000.dxf            (Bản vẽ AutoCAD 3 layer)
 *   - *_VN2000.xlsx           (Bảng điểm kèm cột tên file ảnh + bóc tách khối lượng)
 *   - *_GoogleEarth.kmz       (Bản đồ KMZ có nhúng sẵn ảnh bên trong)
 */
export async function exportProjectPackageZip(
  project: SurveyProject,
  photos: GeoPhoto[],
  dxfOptions: ExportOptions = {},
  nodeTypes?: NodeMeta[],
  pipeMedia: PipeMediaItem[] = []
): Promise<void> {
  const zip = new JSZip();
  const safeName = sanitizeFileName(project.name);
  const { byPhotoId } = buildPhotoFileMap(project, photos);
  const embeddedNodeTypes = nodeTypes && nodeTypes.length > 0 ? nodeTypes : loadNodeTypes();

  const photoManifest: PhotoManifestItem[] = [];
  const photosFolder = zip.folder('ANH_HIEN_TRUONG');

  for (const ph of photos) {
    const fileName = byPhotoId.get(ph.id) || `${ph.id}.jpg`;
    const bytes = dataUrlToUint8Array(ph.dataUrl);
    if (bytes && photosFolder) {
      photosFolder.file(fileName, bytes);
    }
    const { dataUrl: _unused, ...meta } = ph;
    void _unused;
    photoManifest.push({
      ...meta,
      fileName,
    });
  }

  const pipeMediaManifest: PipeMediaManifestItem[] = [];
  if (pipeMedia.length > 0) {
    const mediaFolder = zip.folder('MEDIA_ONG');
    for (let idx = 0; idx < pipeMedia.length; idx++) {
      const m = pipeMedia[idx];
      const ext =
        m.fileName.split('.').pop()?.replace(/[^a-zA-Z0-9]/g, '').toLowerCase() ||
        (m.kind === 'video' ? 'mp4' : 'jpg');
      const archiveFileName = `${String(idx + 1).padStart(2, '0')}_${sanitizeFileName(m.pipeLabel).slice(0, 28)}_${m.id.slice(-5)}.${ext}`;
      if (mediaFolder) {
        if (m.blob instanceof Blob) {
          mediaFolder.file(archiveFileName, m.blob);
        } else if (m.dataUrl) {
          const bytes = dataUrlToUint8Array(m.dataUrl);
          if (bytes) mediaFolder.file(archiveFileName, bytes);
        }
      }
      const { blob: _b, dataUrl: _d, ...rest } = m;
      void _b;
      void _d;
      pipeMediaManifest.push({
        ...rest,
        archiveFileName,
      });
    }
  }

  const projectWithTypes: SurveyProject = {
    ...project,
    customNodeTypes: embeddedNodeTypes,
  };

  const manifest: ProjectPackageManifest = {
    format: PACKAGE_FORMAT,
    version: PACKAGE_VERSION,
    exportedAt: Date.now(),
    project: projectWithTypes,
    photos: photoManifest,
    pipeMedia: pipeMediaManifest,
    nodeTypes: embeddedNodeTypes,
  };

  zip.file('project.json', JSON.stringify(manifest, null, 2));

  // Đính kèm sẵn các file kỹ thuật chuẩn để sử dụng ngay sau khi giải nén
  const hasAnyPoints =
    project.points.length > 0 ||
    (project.branches || []).some((b) => b.points.length > 0) ||
    (project.standalonePoints || []).length > 0;
  if (hasAnyPoints) {
    zip.file(`${safeName}_VN2000.dxf`, buildDxfString(project, dxfOptions));
    zip.file(`${safeName}_EPANET_VN2000.inp`, buildEpanetInpString(project));
    zip.file(`${safeName}_VN2000.xlsx`, buildExcelArrayBuffer(project, photos));
    const kmzBlob = await buildKmzBlob(project, photos);
    zip.file(`${safeName}_GoogleEarth.kmz`, kmzBlob);
  }

  const outBlob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  triggerDownload(outBlob, `${safeName}_HoSo.zip`);
}

/** Đọc lại gói dự án (.zip) để khôi phục, ghi đè hoặc gộp ảnh */
export async function parseProjectPackageZip(file: File): Promise<ImportedPackageData> {
  const zip = await JSZip.loadAsync(file);
  const manifestFile = zip.file('project.json');
  if (!manifestFile) {
    throw new Error('Tệp ZIP không chứa project.json (không phải gói dự án ThủyLộ GIS).');
  }

  const rawText = await manifestFile.async('string');
  const parsed = JSON.parse(rawText) as Partial<ProjectPackageManifest>;

  if (parsed.format !== PACKAGE_FORMAT || !parsed.project || !Array.isArray(parsed.project.points)) {
    throw new Error('Cấu trúc project.json không hợp lệ.');
  }

  const photos: GeoPhoto[] = [];
  const manifestPhotos = Array.isArray(parsed.photos) ? parsed.photos : [];

  for (const meta of manifestPhotos) {
    const imgEntry =
      zip.file(`ANH_HIEN_TRUONG/${meta.fileName}`) ||
      zip.file(`photos/${meta.fileName}`) ||
      zip.file(`images/${meta.fileName}`);
    if (!imgEntry) continue;
    const bytes = await imgEntry.async('uint8array');
    const dataUrl = uint8ArrayToDataUrl(bytes, 'image/jpeg');
    const { fileName: _fn, ...rest } = meta;
    void _fn;
    photos.push({
      ...rest,
      projectId: parsed.project.id,
      dataUrl,
    });
  }

  const pipeMedia: PipeMediaItem[] = [];
  const manifestPipeMedia = Array.isArray(parsed.pipeMedia) ? parsed.pipeMedia : [];
  for (const meta of manifestPipeMedia) {
    const entry = zip.file(`MEDIA_ONG/${meta.archiveFileName}`);
    if (!entry) continue;
    const rawBlob = await entry.async('blob');
    const typedBlob = new Blob([rawBlob], {
      type: meta.mimeType || (meta.kind === 'video' ? 'video/mp4' : 'image/jpeg'),
    });
    const { archiveFileName: _af, ...rest } = meta;
    void _af;
    pipeMedia.push({
      ...rest,
      projectId: parsed.project.id,
      blob: typedBlob,
      sizeBytes: typedBlob.size || rest.sizeBytes,
    });
  }

  const extractedNodeTypes = Array.isArray(parsed.nodeTypes)
    ? parsed.nodeTypes
    : Array.isArray(parsed.project.customNodeTypes)
      ? parsed.project.customNodeTypes
      : undefined;

  return {
    project: parsed.project,
    photos,
    pipeMedia,
    exportedAt: parsed.exportedAt || Date.now(),
    nodeTypes: extractedNodeTypes,
  };
}
