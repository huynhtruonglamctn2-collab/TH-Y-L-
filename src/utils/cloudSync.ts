import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  ProjectionZone,
  SurveyBranch,
  SurveyPoint,
  SurveyProject,
} from '../types/survey';
import { computeNetworkQuantitySummary } from './geometry';

// Blueprint constraints synchronized verbatim with firebase-blueprint.json & firestore.rules
export const CLOUD_CONSTRAINTS = {
  ID_MAX_LEN: 128,
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  NAME_MAX_LEN: 160,
  INVESTOR_MAX_LEN: 160,
  NOTES_MAX_LEN: 1000,
  PROVINCE_MAX_LEN: 64,
  MAX_POINTS: 500,
  MAX_BRANCHES: 20,
  MAX_DOCS_PER_QUERY: 50,
  MAX_PAYLOAD_BYTES: 900_000,
} as const;

export interface CloudProjectRecord {
  ownerId: string;
  projectId: string;
  name: string;
  investor?: string;
  notes: string;
  provinceId: string;
  zone: ProjectionZone;
  points: SurveyPoint[];
  branches: SurveyBranch[];
  standalonePoints?: SurveyPoint[];
  pointCount: number;
  branchCount: number;
  totalLengthMeters: number;
  isSample?: boolean;
  clientUpdatedAt: number;
}

function sanitizeId(raw: string, fallbackPrefix: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, CLOUD_CONSTRAINTS.ID_MAX_LEN);
  if (cleaned.length > 0 && CLOUD_CONSTRAINTS.ID_PATTERN.test(cleaned)) {
    return cleaned;
  }
  return `${fallbackPrefix}_${Date.now()}`;
}

function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

function clampString(val: string | undefined, maxLen: number): string {
  return (val ?? '').trim().slice(0, maxLen);
}

export async function listCloudProjects(uid: string): Promise<CloudProjectRecord[]> {
  if (!uid) return [];
  const path = 'projects';
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', uid),
      limit(CLOUD_CONSTRAINTS.MAX_DOCS_PER_QUERY)
    );
    const snap = await getDocs(q);
    const rows: CloudProjectRecord[] = [];
    snap.forEach((docSnap) => {
      const data = docSnap.data();
      rows.push({
        ownerId: String(data.ownerId || uid),
        projectId: String(data.projectId || docSnap.id),
        name: String(data.name || 'Chưa đặt tên'),
        investor: typeof data.investor === 'string' ? data.investor : undefined,
        notes: String(data.notes || ''),
        provinceId: String(data.provinceId || 'binh-thuan'),
        zone: data.zone === 6 ? 6 : 3,
        points: Array.isArray(data.points) ? (data.points as SurveyPoint[]) : [],
        branches: Array.isArray(data.branches) ? (data.branches as SurveyBranch[]) : [],
        standalonePoints: Array.isArray(data.standalonePoints)
          ? (data.standalonePoints as SurveyPoint[])
          : [],
        pointCount: Number(data.pointCount) || 0,
        branchCount: Number(data.branchCount) || 0,
        totalLengthMeters: Number(data.totalLengthMeters) || 0,
        isSample: typeof data.isSample === 'boolean' ? data.isSample : undefined,
        clientUpdatedAt: Number(data.clientUpdatedAt) || 0,
      });
    });
    rows.sort((a, b) => b.clientUpdatedAt - a.clientUpdatedAt);
    return rows;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function pushProjectToCloud(
  project: SurveyProject,
  uid: string
): Promise<CloudProjectRecord> {
  if (!uid) throw new Error('Chưa đăng nhập tài khoản Google.');
  const projectId = sanitizeId(project.id, 'proj');
  const safeOwnerId = sanitizeId(uid, 'user');
  const docPath = `projects/${projectId}`;

  const rawPoints = project.points || [];
  const rawBranches = project.branches || [];
  const rawStandalone = project.standalonePoints || [];

  if (rawPoints.length > CLOUD_CONSTRAINTS.MAX_POINTS) {
    throw new Error(`Tuyến chính vượt quá ${CLOUD_CONSTRAINTS.MAX_POINTS} điểm để đồng bộ đám mây.`);
  }
  if (rawBranches.length > CLOUD_CONSTRAINTS.MAX_BRANCHES) {
    throw new Error(`Số tuyến nhánh vượt quá ${CLOUD_CONSTRAINTS.MAX_BRANCHES} nhánh để đồng bộ đám mây.`);
  }
  if (rawStandalone.length > CLOUD_CONSTRAINTS.MAX_POINTS) {
    throw new Error(`Điểm độc lập vượt quá ${CLOUD_CONSTRAINTS.MAX_POINTS} điểm để đồng bộ đám mây.`);
  }

  const sanitizedPoints = stripUndefinedDeep(rawPoints);
  const sanitizedBranches = stripUndefinedDeep(rawBranches);
  const sanitizedStandalone = stripUndefinedDeep(rawStandalone);
  const summary = computeNetworkQuantitySummary(
    rawPoints,
    rawBranches,
    project.pipeLinks || [],
    rawStandalone,
    Boolean(project.unifiedGraph)
  );
  const totalLengthMeters = Math.min(10_000_000, Math.max(0, Math.round(summary.totalLength * 100) / 100));

  const basePayload: Record<string, unknown> = {
    ownerId: safeOwnerId,
    projectId,
    name: clampString(project.name, CLOUD_CONSTRAINTS.NAME_MAX_LEN) || 'Tuyến khảo sát',
    notes: clampString(project.notes, CLOUD_CONSTRAINTS.NOTES_MAX_LEN),
    provinceId: clampString(project.provinceId, CLOUD_CONSTRAINTS.PROVINCE_MAX_LEN) || 'binh-thuan',
    zone: project.zone === 6 ? 6 : 3,
    points: sanitizedPoints,
    branches: sanitizedBranches,
    standalonePoints: sanitizedStandalone,
    pointCount: sanitizedPoints.length,
    branchCount: sanitizedBranches.length,
    totalLengthMeters,
    clientUpdatedAt: Date.now(),
  };

  if (project.investor && project.investor.trim().length > 0) {
    basePayload.investor = clampString(project.investor, CLOUD_CONSTRAINTS.INVESTOR_MAX_LEN);
  }
  if (typeof project.isSample === 'boolean') {
    basePayload.isSample = project.isSample;
  }

  // Guard against Firestore 1MB document limit before making network write
  const approxBytes = new TextEncoder().encode(JSON.stringify(basePayload)).length;
  if (approxBytes > CLOUD_CONSTRAINTS.MAX_PAYLOAD_BYTES) {
    throw new Error('Dung lượng dữ liệu dự án quá lớn (vượt ~900 KB). Hãy dùng xuất gói .zip.');
  }

  try {
    const ref = doc(db, 'projects', projectId);
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await setDoc(
        ref,
        {
          ...basePayload,
          createdAt: existingSnap.data().createdAt,
          updatedAt: serverTimestamp(),
        },
        { merge: false }
      );
    } else {
      await setDoc(ref, {
        ...basePayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }

  return {
    ownerId: safeOwnerId,
    projectId,
    name: String(basePayload.name),
    investor: typeof basePayload.investor === 'string' ? basePayload.investor : undefined,
    notes: String(basePayload.notes),
    provinceId: String(basePayload.provinceId),
    zone: basePayload.zone === 6 ? 6 : 3,
    points: sanitizedPoints,
    branches: sanitizedBranches,
    standalonePoints: sanitizedStandalone,
    pointCount: sanitizedPoints.length,
    branchCount: sanitizedBranches.length,
    totalLengthMeters,
    isSample: typeof basePayload.isSample === 'boolean' ? basePayload.isSample : undefined,
    clientUpdatedAt: Number(basePayload.clientUpdatedAt),
  };
}

export async function deleteCloudProject(projectId: string): Promise<void> {
  const safeId = sanitizeId(projectId, 'proj');
  const docPath = `projects/${safeId}`;
  try {
    await deleteDoc(doc(db, 'projects', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export function convertCloudDocToLocalProject(
  record: CloudProjectRecord,
  existingLocal?: SurveyProject
): SurveyProject {
  const now = record.clientUpdatedAt || Date.now();
  return {
    id: record.projectId,
    name: record.name,
    investor: record.investor,
    notes: record.notes,
    provinceId: record.provinceId,
    zone: record.zone,
    points: record.points,
    branches: record.branches,
    standalonePoints: record.standalonePoints || [],
    referenceLayers: existingLocal?.referenceLayers,
    isSample: record.isSample,
    createdAt: existingLocal?.createdAt || now,
    updatedAt: now,
  };
}

export function formatCloudErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  if (raw.includes('Quota exceeded')) {
    return 'Đã chạm hạn mức miễn phí Firestore hôm nay. Hạn mức sẽ tự làm mới vào ngày mai.';
  }
  if (raw.includes('Missing or insufficient permissions') || raw.includes('PERMISSION_DENIED')) {
    return 'Không có quyền truy cập đám mây. Hãy đăng nhập lại bằng tài khoản Google đã xác thực email.';
  }
  if (raw.includes('popup-closed-by-user') || raw.includes('cancelled-popup-request')) {
    return 'Đã hủy đăng nhập Google.';
  }
  if (raw.includes('popup-blocked')) {
    return 'Safari/trình duyệt đang chặn cửa sổ đăng nhập. Vào Cài đặt → Safari → tắt "Chặn cửa sổ bật lên", hoặc chọn "Vào dùng không đăng nhập".';
  }
  if (raw.includes('operation-not-supported') || raw.includes('web-storage-unsupported')) {
    return 'Trình duyệt trên iOS đang ở chế độ Riêng tư hoặc chặn cookie. Hãy mở bằng Safari thường hoặc chọn "Vào dùng không đăng nhập".';
  }
  if (raw.includes('offline') || raw.includes('network-request-failed')) {
    return 'Không có kết nối mạng. Vui lòng thử lại khi có sóng.';
  }
  return raw.length > 140 ? 'Đồng bộ đám mây thất bại. Vui lòng thử lại.' : raw;
}
