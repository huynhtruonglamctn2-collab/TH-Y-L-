import { GeoPhoto, NodeMeta, SurveyProject } from '../types/survey';
import { loadNodeTypes } from './nodeTypes';

const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';
const FOLDER_MIME = 'application/vnd.google-apps.folder';

export const DRIVE_ROOT_FOLDER_NAME = 'ThuyLo_GIS_Backup';
export const DRIVE_PHOTOS_SUBFOLDER_NAME = 'Anh_Hien_Truong';
const PROJECT_JSON_NAME = 'project.json';

export class DriveAuthError extends Error {
  status: number;
  constructor(message: string, status = 401) {
    super(message);
    this.name = 'DriveAuthError';
    this.status = status;
  }
}

export interface DriveBackupSummary {
  folderId: string;
  projectId: string;
  name: string;
  photosFolderId?: string;
  projectFileId?: string;
  photoCount: number;
  pointCount?: number;
  updatedAt: number;
  webViewLink?: string;
}

interface DriveFileItem {
  id: string;
  name: string;
  mimeType?: string;
  modifiedTime?: string;
  webViewLink?: string;
  description?: string;
  appProperties?: Record<string, string>;
}

function escapeQueryValue(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

function sanitizeFileName(raw: string, fallback: string): string {
  const cleaned = raw
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  return cleaned || fallback;
}

async function driveFetch(
  url: string,
  accessToken: string,
  init: RequestInit = {}
): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${accessToken}`);
  const res = await fetch(url, { ...init, headers });
  if (!res.ok) {
    let detail = '';
    let reason = '';
    try {
      const errJson = await res.json();
      detail = errJson?.error?.message || '';
      reason = errJson?.error?.errors?.[0]?.reason || '';
    } catch {
      // ignore parse failure
    }

    if (res.status === 401) {
      throw new DriveAuthError(
        'Phiên kết nối Google Drive đã hết hạn. Vui lòng bấm Kết nối Google Drive lại.',
        401
      );
    }
    if (res.status === 403) {
      const lower = detail.toLowerCase();
      if (
        reason === 'insufficientPermissions' ||
        lower.includes('insufficient') ||
        lower.includes('scope')
      ) {
        throw new DriveAuthError(
          'Bạn chưa tích chọn quyền Google Drive trên màn hình đăng nhập. Hãy bấm Kết nối Google Drive và tích chọn cho phép Drive.',
          403
        );
      }
      if (lower.includes('has not been used') || lower.includes('disabled')) {
        throw new Error(
          'Google Drive API chưa bật trên dự án Cloud. Hãy bật Drive API rồi thử lại.'
        );
      }
      throw new Error(detail || 'Google Drive từ chối truy cập (HTTP 403).');
    }
    throw new Error(detail || `Lỗi Google Drive (HTTP ${res.status})`);
  }
  return res;
}

async function listDriveFiles(
  accessToken: string,
  q: string,
  fields = 'files(id,name,mimeType,modifiedTime,webViewLink,description,appProperties)',
  pageSize = 100
): Promise<DriveFileItem[]> {
  const params = new URLSearchParams({
    q,
    fields,
    pageSize: String(pageSize),
    spaces: 'drive',
    orderBy: 'modifiedTime desc',
  });
  const res = await driveFetch(`${DRIVE_API}/files?${params.toString()}`, accessToken);
  const data = (await res.json()) as { files?: DriveFileItem[] };
  return data.files || [];
}

async function createDriveFolder(
  accessToken: string,
  name: string,
  parentId?: string,
  appProperties?: Record<string, string>
): Promise<DriveFileItem> {
  const body: Record<string, unknown> = {
    name,
    mimeType: FOLDER_MIME,
  };
  if (parentId) body.parents = [parentId];
  if (appProperties) body.appProperties = appProperties;

  const res = await driveFetch(
    `${DRIVE_API}/files?fields=id,name,webViewLink,modifiedTime,appProperties`,
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }
  );
  return (await res.json()) as DriveFileItem;
}

// In-flight deduplication and short-lived cache per accessToken to prevent race-condition duplicate folders
let cachedTokenForFolders: string | null = null;
let rootFolderPromise: Promise<DriveFileItem> | null = null;
const projectFoldersPromises = new Map<
  string,
  Promise<{
    rootFolder: DriveFileItem;
    projectFolder: DriveFileItem;
    photosFolder: DriveFileItem;
  }>
>();

function resetFolderCacheIfTokenChanged(accessToken: string): void {
  if (cachedTokenForFolders !== accessToken) {
    cachedTokenForFolders = accessToken;
    rootFolderPromise = null;
    projectFoldersPromises.clear();
  }
}

export function clearDriveFolderCache(): void {
  cachedTokenForFolders = null;
  rootFolderPromise = null;
  projectFoldersPromises.clear();
}

export async function ensureRootBackupFolder(accessToken: string): Promise<DriveFileItem> {
  resetFolderCacheIfTokenChanged(accessToken);
  if (rootFolderPromise) {
    try {
      return await rootFolderPromise;
    } catch {
      rootFolderPromise = null;
    }
  }

  rootFolderPromise = (async () => {
    const foundByProp = await listDriveFiles(
      accessToken,
      `mimeType='${FOLDER_MIME}' and trashed=false and appProperties has { key='thuyloRole' and value='root' }`,
      'files(id,name,webViewLink,modifiedTime,appProperties)',
      5
    );
    if (foundByProp.length > 0) return foundByProp[0];

    const foundByName = await listDriveFiles(
      accessToken,
      `mimeType='${FOLDER_MIME}' and trashed=false and name='${escapeQueryValue(DRIVE_ROOT_FOLDER_NAME)}' and 'root' in parents`,
      'files(id,name,webViewLink,modifiedTime,appProperties)',
      5
    );
    if (foundByName.length > 0) return foundByName[0];

    return createDriveFolder(accessToken, DRIVE_ROOT_FOLDER_NAME, 'root', {
      thuyloRole: 'root',
    });
  })();

  try {
    return await rootFolderPromise;
  } catch (err) {
    rootFolderPromise = null;
    throw err;
  }
}

async function ensureProjectFolders(
  accessToken: string,
  project: SurveyProject
): Promise<{
  rootFolder: DriveFileItem;
  projectFolder: DriveFileItem;
  photosFolder: DriveFileItem;
}> {
  resetFolderCacheIfTokenChanged(accessToken);
  const safeProjName = sanitizeFileName(project.name, `Du_an_${project.id}`);
  const cacheKey = `${project.id}::${safeProjName}`;

  const existingPromise = projectFoldersPromises.get(cacheKey);
  if (existingPromise) {
    try {
      return await existingPromise;
    } catch {
      projectFoldersPromises.delete(cacheKey);
    }
  }

  const work = (async () => {
    const rootFolder = await ensureRootBackupFolder(accessToken);

    const existingProjFolders = await listDriveFiles(
      accessToken,
      `mimeType='${FOLDER_MIME}' and trashed=false and '${escapeQueryValue(rootFolder.id)}' in parents and appProperties has { key='thuyloProjectId' and value='${escapeQueryValue(project.id)}' }`,
      'files(id,name,webViewLink,modifiedTime,appProperties)',
      5
    );

    let projectFolder: DriveFileItem;
    if (existingProjFolders.length > 0) {
      projectFolder = existingProjFolders[0];
      if (projectFolder.name !== safeProjName) {
        try {
          await driveFetch(
            `${DRIVE_API}/files/${encodeURIComponent(projectFolder.id)}?fields=id,name,webViewLink`,
            accessToken,
            {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ name: safeProjName }),
            }
          );
          projectFolder = { ...projectFolder, name: safeProjName };
        } catch {
          // Non-critical rename failure
        }
      }
    } else {
      projectFolder = await createDriveFolder(accessToken, safeProjName, rootFolder.id, {
        thuyloRole: 'project',
        thuyloProjectId: project.id,
      });
    }

    const existingPhotoFolders = await listDriveFiles(
      accessToken,
      `mimeType='${FOLDER_MIME}' and trashed=false and '${escapeQueryValue(projectFolder.id)}' in parents and (appProperties has { key='thuyloRole' and value='photos' } or name='${escapeQueryValue(DRIVE_PHOTOS_SUBFOLDER_NAME)}')`,
      'files(id,name,webViewLink,modifiedTime,appProperties)',
      5
    );

    let photosFolder: DriveFileItem;
    if (existingPhotoFolders.length > 0) {
      photosFolder = existingPhotoFolders[0];
    } else {
      photosFolder = await createDriveFolder(
        accessToken,
        DRIVE_PHOTOS_SUBFOLDER_NAME,
        projectFolder.id,
        {
          thuyloRole: 'photos',
          thuyloProjectId: project.id,
        }
      );
    }

    return { rootFolder, projectFolder, photosFolder };
  })();

  projectFoldersPromises.set(cacheKey, work);
  try {
    return await work;
  } catch (err) {
    projectFoldersPromises.delete(cacheKey);
    throw err;
  }
}

async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  const res = await fetch(dataUrl);
  return res.blob();
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Không thể đọc dữ liệu ảnh'));
    };
    reader.onerror = () => reject(reader.error || new Error('Lỗi đọc ảnh'));
    reader.readAsDataURL(blob);
  });
}

async function multipartUploadFile(
  accessToken: string,
  metadata: Record<string, unknown>,
  contentBlob: Blob,
  existingFileId?: string
): Promise<DriveFileItem> {
  const boundary = `thuylo_boundary_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const metaPart = new Blob(
    [
      `--${boundary}\r\n`,
      'Content-Type: application/json; charset=UTF-8\r\n\r\n',
      JSON.stringify(metadata),
      `\r\n--${boundary}\r\n`,
      `Content-Type: ${contentBlob.type || 'application/octet-stream'}\r\n\r\n`,
    ],
    { type: 'text/plain' }
  );
  const endPart = new Blob([`\r\n--${boundary}--`], { type: 'text/plain' });
  const multipartBody = new Blob([metaPart, contentBlob, endPart]);

  const endpoint = existingFileId
    ? `${DRIVE_UPLOAD_API}/files/${encodeURIComponent(existingFileId)}?uploadType=multipart&fields=id,name,webViewLink,modifiedTime,appProperties`
    : `${DRIVE_UPLOAD_API}/files?uploadType=multipart&fields=id,name,webViewLink,modifiedTime,appProperties`;

  const res = await driveFetch(endpoint, accessToken, {
    method: existingFileId ? 'PATCH' : 'POST',
    headers: {
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body: multipartBody,
  });
  return (await res.json()) as DriveFileItem;
}

function buildPhotoDescription(photo: GeoPhoto): string {
  const meta = {
    id: photo.id,
    projectId: photo.projectId,
    pointId: photo.pointId,
    pointName: photo.pointName,
    nodeLabel: photo.nodeLabel,
    note: photo.note,
    lat: photo.lat,
    lon: photo.lon,
    northing: photo.northing,
    easting: photo.easting,
    centralMeridian: photo.centralMeridian,
    zone: photo.zone,
    diameter: photo.diameter,
    material: photo.material,
    surface: photo.surface,
    createdAt: photo.createdAt,
  };
  return JSON.stringify(meta);
}

function buildPhotoFileName(photo: GeoPhoto): string {
  const d = new Date(photo.createdAt || Date.now());
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
  const ptSafe = sanitizeFileName(photo.pointName || 'Anh', 'Anh').replace(/\s+/g, '_');
  return `${ptSafe}_${stamp}.jpg`;
}

/**
 * Upload a single new field photo directly into Google Drive:
 * ThuyLo_GIS_Backup / <Tên dự án> / Anh_Hien_Truong / <Tên điểm>_<NgàyGiờ>.jpg
 * Pure create operation (never overwrites existing photos).
 */
export async function uploadSinglePhotoToDrive(
  accessToken: string,
  project: SurveyProject,
  photo: GeoPhoto
): Promise<{ fileId: string; folderLink?: string; skipped?: boolean }> {
  const { projectFolder, photosFolder } = await ensureProjectFolders(accessToken, project);

  const existing = await listDriveFiles(
    accessToken,
    `trashed=false and '${escapeQueryValue(photosFolder.id)}' in parents and appProperties has { key='thuyloPhotoId' and value='${escapeQueryValue(photo.id)}' }`,
    'files(id,name)',
    2
  );
  if (existing.length > 0) {
    return { fileId: existing[0].id, folderLink: projectFolder.webViewLink, skipped: true };
  }

  const blob = await dataUrlToBlob(photo.dataUrl);
  const created = await multipartUploadFile(
    accessToken,
    {
      name: buildPhotoFileName(photo),
      parents: [photosFolder.id],
      description: buildPhotoDescription(photo),
      appProperties: {
        thuyloRole: 'photo',
        thuyloProjectId: project.id,
        thuyloPhotoId: photo.id,
      },
    },
    blob
  );

  // If this folder was just created by auto-photo upload, save initial project.json so it is immediately restorable
  try {
    const existingJson = await listDriveFiles(
      accessToken,
      `trashed=false and '${escapeQueryValue(projectFolder.id)}' in parents and name='${PROJECT_JSON_NAME}'`,
      'files(id)',
      2
    );
    if (existingJson.length === 0) {
      const embeddedTypes = loadNodeTypes();
      const jsonBlob = new Blob(
        [
          JSON.stringify(
            {
              schemaVersion: 2,
              exportedAt: Date.now(),
              project: { ...project, customNodeTypes: embeddedTypes },
              nodeTypes: embeddedTypes,
            },
            null,
            2
          ),
        ],
        { type: 'application/json' }
      );
      await multipartUploadFile(
        accessToken,
        {
          name: PROJECT_JSON_NAME,
          parents: [projectFolder.id],
          appProperties: {
            thuyloRole: 'project_json',
            thuyloProjectId: project.id,
            thuyloPointCount: String(project.points.length),
          },
        },
        jsonBlob
      );
    }

    const allPhotoFiles = await listDriveFiles(
      accessToken,
      `trashed=false and '${escapeQueryValue(photosFolder.id)}' in parents and mimeType contains 'image/'`,
      'files(id)',
      200
    );
    await driveFetch(
      `${DRIVE_API}/files/${encodeURIComponent(projectFolder.id)}?fields=id`,
      accessToken,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          description: JSON.stringify({
            projectId: project.id,
            pointCount: project.points.length,
            photoCount: allPhotoFiles.length,
            updatedAt: Date.now(),
          }),
        }),
      }
    );
  } catch {
    // Non-critical folder metadata update
  }

  return { fileId: created.id, folderLink: projectFolder.webViewLink };
}

/**
 * Rename and update the watermarked JPEG content of an already-uploaded field photo
 * inside ThuyLo_GIS_Backup / <Tên dự án> / Anh_Hien_Truong/ when its stake is renamed.
 */
export async function updateRenamedPhotoOnDrive(
  accessToken: string,
  project: SurveyProject,
  photo: GeoPhoto
): Promise<{ updated: boolean; fileId?: string }> {
  const { photosFolder } = await ensureProjectFolders(accessToken, project);
  const existing = await listDriveFiles(
    accessToken,
    `trashed=false and '${escapeQueryValue(photosFolder.id)}' in parents and appProperties has { key='thuyloPhotoId' and value='${escapeQueryValue(photo.id)}' }`,
    'files(id,name)',
    2
  );
  if (existing.length === 0) {
    return { updated: false };
  }

  const blob = await dataUrlToBlob(photo.dataUrl);
  const updatedFile = await multipartUploadFile(
    accessToken,
    {
      name: buildPhotoFileName(photo),
      description: buildPhotoDescription(photo),
      appProperties: {
        thuyloRole: 'photo',
        thuyloProjectId: project.id,
        thuyloPhotoId: photo.id,
      },
    },
    blob,
    existing[0].id
  );
  return { updated: true, fileId: updatedFile.id };
}

/**
 * Full backup of active project + all unsynced field photos into Google Drive folder:
 * ThuyLo_GIS_Backup / <Tên dự án> / (project.json + Anh_Hien_Truong/*.jpg)
 */
export async function backupProjectAndPhotosToDrive(
  accessToken: string,
  project: SurveyProject,
  photos: GeoPhoto[],
  onProgress?: (msg: string) => void,
  forceUpdatePhotoIds?: Set<string>
): Promise<{
  summary: DriveBackupSummary;
  uploadedPhotoCount: number;
  skippedPhotoCount: number;
}> {
  onProgress?.('Đang tạo thư mục sao lưu trên Google Drive...');
  const { projectFolder, photosFolder } = await ensureProjectFolders(accessToken, project);

  // 1. Check existing project.json inside project folder
  onProgress?.('Đang lưu dữ liệu tuyến khảo sát...');
  const existingJson = await listDriveFiles(
    accessToken,
    `trashed=false and '${escapeQueryValue(projectFolder.id)}' in parents and name='${PROJECT_JSON_NAME}'`,
    'files(id,name)',
    2
  );

  const embeddedTypes = loadNodeTypes();
  const projectPayload = {
    schemaVersion: 2,
    exportedAt: Date.now(),
    project: { ...project, customNodeTypes: embeddedTypes },
    nodeTypes: embeddedTypes,
  };
  const jsonBlob = new Blob([JSON.stringify(projectPayload, null, 2)], {
    type: 'application/json',
  });
  const jsonMeta: Record<string, unknown> = {
    name: PROJECT_JSON_NAME,
    appProperties: {
      thuyloRole: 'project_json',
      thuyloProjectId: project.id,
      thuyloPointCount: String(project.points.length),
    },
  };
  if (existingJson.length === 0) {
    jsonMeta.parents = [projectFolder.id];
  }
  const savedJsonFile = await multipartUploadFile(
    accessToken,
    jsonMeta,
    jsonBlob,
    existingJson[0]?.id
  );

  // 2. List already-uploaded photos in Anh_Hien_Truong/ so we never duplicate
  const existingPhotoFiles = await listDriveFiles(
    accessToken,
    `trashed=false and '${escapeQueryValue(photosFolder.id)}' in parents`,
    'files(id,name,appProperties)',
    200
  );
  const existingByPhotoId = new Map(
    existingPhotoFiles
      .filter((f) => Boolean(f.appProperties?.thuyloPhotoId))
      .map((f) => [f.appProperties!.thuyloPhotoId!, f])
  );

  let uploadedPhotoCount = 0;
  let skippedPhotoCount = 0;
  let addedNewPhotoCount = 0;
  for (let i = 0; i < photos.length; i++) {
    const ph = photos[i];
    const desiredName = buildPhotoFileName(ph);
    const existingFile = existingByPhotoId.get(ph.id);
    if (existingFile) {
      if (existingFile.name !== desiredName || forceUpdatePhotoIds?.has(ph.id)) {
        onProgress?.(`Đang cập nhật tên ảnh ${i + 1}/${photos.length} (${ph.pointName})...`);
        const blob = await dataUrlToBlob(ph.dataUrl);
        await multipartUploadFile(
          accessToken,
          {
            name: desiredName,
            description: buildPhotoDescription(ph),
            appProperties: {
              thuyloRole: 'photo',
              thuyloProjectId: project.id,
              thuyloPhotoId: ph.id,
            },
          },
          blob,
          existingFile.id
        );
        uploadedPhotoCount++;
      } else {
        skippedPhotoCount++;
      }
      continue;
    }
    onProgress?.(`Đang tải ảnh ${i + 1}/${photos.length} (${ph.pointName})...`);
    const blob = await dataUrlToBlob(ph.dataUrl);
    await multipartUploadFile(
      accessToken,
      {
        name: desiredName,
        parents: [photosFolder.id],
        description: buildPhotoDescription(ph),
        appProperties: {
          thuyloRole: 'photo',
          thuyloProjectId: project.id,
          thuyloPhotoId: ph.id,
        },
      },
      blob
    );
    uploadedPhotoCount++;
    addedNewPhotoCount++;
  }

  const totalPhotoCount = existingPhotoFiles.length + addedNewPhotoCount;

  // Store summary hint on folder description for instant listing
  try {
    await driveFetch(
      `${DRIVE_API}/files/${encodeURIComponent(projectFolder.id)}?fields=id`,
      accessToken,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          description: JSON.stringify({
            projectId: project.id,
            pointCount: project.points.length,
            photoCount: totalPhotoCount,
            updatedAt: Date.now(),
          }),
        }),
      }
    );
  } catch {
    // non-fatal metadata hint
  }

  return {
    summary: {
      folderId: projectFolder.id,
      projectId: project.id,
      name: project.name,
      photosFolderId: photosFolder.id,
      projectFileId: savedJsonFile.id,
      photoCount: totalPhotoCount,
      pointCount: project.points.length,
      updatedAt: Date.now(),
      webViewLink: projectFolder.webViewLink,
    },
    uploadedPhotoCount,
    skippedPhotoCount,
  };
}

/** List all project backup folders stored inside Google Drive / ThuyLo_GIS_Backup */
export async function listDriveBackups(accessToken: string): Promise<{
  rootFolderLink?: string;
  backups: DriveBackupSummary[];
}> {
  const rootSearch = await listDriveFiles(
    accessToken,
    `mimeType='${FOLDER_MIME}' and trashed=false and appProperties has { key='thuyloRole' and value='root' }`,
    'files(id,name,webViewLink)',
    5
  );
  if (rootSearch.length === 0) {
    return { backups: [] };
  }
  const rootFolder = rootSearch[0];

  const folders = await listDriveFiles(
    accessToken,
    `mimeType='${FOLDER_MIME}' and trashed=false and '${escapeQueryValue(rootFolder.id)}' in parents`,
    'files(id,name,modifiedTime,webViewLink,description,appProperties)',
    50
  );

  const backups: DriveBackupSummary[] = folders.map((f) => {
    let parsed: { pointCount?: number; photoCount?: number; updatedAt?: number; projectId?: string } = {};
    if (f.description) {
      try {
        parsed = JSON.parse(f.description);
      } catch {
        // ignore plain description
      }
    }
    const modifiedMs = f.modifiedTime ? new Date(f.modifiedTime).getTime() : 0;
    return {
      folderId: f.id,
      projectId: f.appProperties?.thuyloProjectId || parsed.projectId || f.id,
      name: f.name,
      photoCount: typeof parsed.photoCount === 'number' ? parsed.photoCount : 0,
      pointCount: typeof parsed.pointCount === 'number' ? parsed.pointCount : undefined,
      updatedAt: parsed.updatedAt || modifiedMs || Date.now(),
      webViewLink: f.webViewLink,
    };
  });

  backups.sort((a, b) => b.updatedAt - a.updatedAt);
  return { rootFolderLink: rootFolder.webViewLink, backups };
}

/** Restore a full project AND all its watermarked photos from a Google Drive backup folder */
export async function restoreProjectAndPhotosFromDrive(
  accessToken: string,
  backup: DriveBackupSummary,
  onProgress?: (msg: string) => void
): Promise<{ project: SurveyProject; photos: GeoPhoto[]; nodeTypes?: NodeMeta[] }> {
  onProgress?.('Đang tải dữ liệu tuyến từ Google Drive...');

  // 1. Load project.json
  const jsonFiles = await listDriveFiles(
    accessToken,
    `trashed=false and '${escapeQueryValue(backup.folderId)}' in parents and name='${PROJECT_JSON_NAME}'`,
    'files(id,name)',
    2
  );
  if (jsonFiles.length === 0) {
    throw new Error('Không tìm thấy file project.json trong thư mục sao lưu này.');
  }

  const jsonRes = await driveFetch(
    `${DRIVE_API}/files/${encodeURIComponent(jsonFiles[0].id)}?alt=media`,
    accessToken
  );
  const parsed = (await jsonRes.json()) as
    | { project?: SurveyProject; nodeTypes?: NodeMeta[] }
    | SurveyProject;
  const project: SurveyProject =
    'project' in parsed && parsed.project ? parsed.project : (parsed as SurveyProject);
  if (!project || !project.id || !Array.isArray(project.points)) {
    throw new Error('File project.json trên Google Drive không đúng định dạng.');
  }
  const restoredNodeTypes: NodeMeta[] | undefined =
    'nodeTypes' in parsed && Array.isArray(parsed.nodeTypes)
      ? parsed.nodeTypes
      : Array.isArray(project.customNodeTypes)
        ? project.customNodeTypes
        : undefined;

  // 2. Find Anh_Hien_Truong/ subfolder and download every JPG photo
  const photoFolders = await listDriveFiles(
    accessToken,
    `mimeType='${FOLDER_MIME}' and trashed=false and '${escapeQueryValue(backup.folderId)}' in parents and (appProperties has { key='thuyloRole' and value='photos' } or name='${DRIVE_PHOTOS_SUBFOLDER_NAME}')`,
    'files(id,name)',
    2
  );

  const photos: GeoPhoto[] = [];
  if (photoFolders.length > 0) {
    const photoFiles = await listDriveFiles(
      accessToken,
      `trashed=false and '${escapeQueryValue(photoFolders[0].id)}' in parents and mimeType contains 'image/'`,
      'files(id,name,description,modifiedTime,appProperties)',
      100
    );

    for (let i = 0; i < photoFiles.length; i++) {
      const pf = photoFiles[i];
      onProgress?.(`Đang tải ảnh ${i + 1}/${photoFiles.length}...`);
      const imgRes = await driveFetch(
        `${DRIVE_API}/files/${encodeURIComponent(pf.id)}?alt=media`,
        accessToken
      );
      const blob = await imgRes.blob();
      const dataUrl = await blobToDataUrl(blob);

      let meta: Partial<GeoPhoto> = {};
      if (pf.description) {
        try {
          meta = JSON.parse(pf.description) as Partial<GeoPhoto>;
        } catch {
          // fallback defaults
        }
      }

      const fallbackTime = pf.modifiedTime ? new Date(pf.modifiedTime).getTime() : Date.now();
      photos.push({
        id: meta.id || pf.appProperties?.thuyloPhotoId || `drive_${pf.id}`,
        projectId: project.id,
        pointId: meta.pointId || 'crosshair',
        pointName: meta.pointName || pf.name.replace(/\.[^.]+$/, ''),
        nodeLabel: meta.nodeLabel || 'Ảnh từ Google Drive',
        dataUrl,
        note: meta.note || '',
        lat: typeof meta.lat === 'number' ? meta.lat : 0,
        lon: typeof meta.lon === 'number' ? meta.lon : 0,
        northing: typeof meta.northing === 'number' ? meta.northing : 0,
        easting: typeof meta.easting === 'number' ? meta.easting : 0,
        centralMeridian: typeof meta.centralMeridian === 'number' ? meta.centralMeridian : 108.5,
        zone: meta.zone === 6 ? 6 : 3,
        diameter: meta.diameter || '',
        material: meta.material || '',
        surface: meta.surface || '',
        createdAt: typeof meta.createdAt === 'number' ? meta.createdAt : fallbackTime,
      });
    }
  }

  photos.sort((a, b) => b.createdAt - a.createdAt);
  return { project, photos, nodeTypes: restoredNodeTypes };
}

/** Delete a project backup folder (and all files/photos inside it) from Google Drive */
export async function deleteDriveBackupFolder(
  accessToken: string,
  folderId: string
): Promise<void> {
  await driveFetch(`${DRIVE_API}/files/${encodeURIComponent(folderId)}`, accessToken, {
    method: 'DELETE',
  });
}

export function formatDriveErrorMessage(error: unknown): string {
  if (error instanceof DriveAuthError) {
    return error.message;
  }
  const raw = error instanceof Error ? error.message : String(error);
  if (raw.includes('Failed to fetch') || raw.includes('NetworkError')) {
    return 'Không kết nối được Google Drive. Kiểm tra lại mạng rồi thử lại.';
  }
  return raw.length > 150 ? 'Thao tác Google Drive thất bại. Vui lòng thử lại.' : raw;
}
