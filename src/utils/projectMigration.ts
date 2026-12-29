import {
  GeoPhoto,
  PipeMediaItem,
  SurveyPipeLink,
  SurveyPoint,
  SurveyProject,
} from '../types/survey';
import { planarDistance } from './geometry';
import { buildLinkPipeKey, buildSegmentPipeKey } from './pipeMedia';

export interface UnifiedMigrationResult {
  project: SurveyProject;
  migrated: boolean;
  remappedMedia: PipeMediaItem[];
  remappedPhotos: GeoPhoto[];
  pipeMedia: PipeMediaItem[];
  photos: GeoPhoto[];
}

/**
 * Chuyển đổi thầm lặng các dự án đời cũ (Tuyến chính + Nhánh + Điểm rời)
 * sang mô hình Nút – Ống thống nhất (`unifiedGraph: true`), bảo toàn 100% nút,
 * đoạn ống, thuộc tính, ảnh nút và ảnh/video đính kèm ống.
 */
export function migrateProjectToUnifiedGraph(
  project: SurveyProject,
  pipeMedia: PipeMediaItem[] = [],
  photos: GeoPhoto[] = []
): UnifiedMigrationResult {
  const hasBranches = Boolean(project.branches && project.branches.length > 0);
  const hasStandalone = Boolean(project.standalonePoints && project.standalonePoints.length > 0);

  if (project.unifiedGraph && !hasBranches && !hasStandalone) {
    return {
      project,
      migrated: false,
      remappedMedia: [],
      remappedPhotos: [],
      pipeMedia,
      photos,
    };
  }

  const now = Date.now();
  const unifiedPoints: SurveyPoint[] = [];
  const seenPointIds = new Set<string>();
  const pointIdRemap = new Map<string, string>(); // duplicate branch anchor -> parent point id
  const mediaKeyRemap = new Map<string, string>(); // old seg:... -> link:...

  // 1. Giữ nguyên toàn bộ nút tuyến chính hiện có
  for (const pt of project.points || []) {
    if (!seenPointIds.has(pt.id)) {
      seenPointIds.add(pt.id);
      unifiedPoints.push({ ...pt });
    }
  }

  const pointById = new Map<string, SurveyPoint>();
  for (const pt of unifiedPoints) pointById.set(pt.id, pt);

  const pipeLinks: SurveyPipeLink[] = [...(project.pipeLinks || [])];
  const existingPairKeys = new Set<string>();
  for (const lk of pipeLinks) {
    const pairKey = [lk.fromPointId, lk.toPointId].sort().join('|');
    existingPairKeys.add(pairKey);
  }

  const addConvertedLink = (
    fromId: string,
    toId: string,
    specSource: SurveyPoint,
    oldPipeKey: string,
    name?: string,
    color?: string
  ) => {
    if (!fromId || !toId || fromId === toId) return;
    const pairKey = [fromId, toId].sort().join('|');
    if (existingPairKeys.has(pairKey)) {
      const existing = pipeLinks.find(
        (lk) =>
          (lk.fromPointId === fromId && lk.toPointId === toId) ||
          (lk.fromPointId === toId && lk.toPointId === fromId)
      );
      if (existing) {
        mediaKeyRemap.set(oldPipeKey, buildLinkPipeKey(existing.id));
      }
      return;
    }
    const linkId = `plink_mig_${fromId}_${toId}`.replace(/[^a-zA-Z0-9_-]/g, '_');
    const newLink: SurveyPipeLink = {
      id: linkId,
      fromPointId: fromId,
      toPointId: toId,
      name,
      diameter: specSource.diameter,
      material: specSource.material,
      surface: specSource.surface,
      burialDepth: specSource.burialDepth,
      color,
      createdAt: specSource.timestamp || now,
      updatedAt: now,
    };
    pipeLinks.push(newLink);
    existingPairKeys.add(pairKey);
    mediaKeyRemap.set(oldPipeKey, buildLinkPipeKey(newLink.id));
  };

  // 2. Nếu dự án chưa ở dạng unifiedGraph, chuyển các đoạn nối liên tiếp trên tuyến chính thành SurveyPipeLink
  if (!project.unifiedGraph && project.points.length >= 2) {
    for (let i = 1; i < project.points.length; i++) {
      const prev = project.points[i - 1];
      const curr = project.points[i];
      addConvertedLink(
        prev.id,
        curr.id,
        curr,
        buildSegmentPipeKey('main', curr.id)
      );
    }
  }

  // 3. Gộp các tuyến nhánh vào tập nút chung và tạo SurveyPipeLink tương ứng
  for (const br of project.branches || []) {
    const branchNodeIds: string[] = [];
    for (let i = 0; i < br.points.length; i++) {
      const bpt = br.points[i];
      // Nếu điểm đầu nhánh trùng tọa độ (< 0.5m) với nút cha trên tuyến chính, nối thẳng vào nút cha để không đè marker
      if (i === 0 && br.parentPointId) {
        const parentPt = pointById.get(br.parentPointId);
        if (parentPt && planarDistance(parentPt, bpt) < 0.5) {
          pointIdRemap.set(bpt.id, parentPt.id);
          branchNodeIds.push(parentPt.id);
          continue;
        }
      }
      if (!seenPointIds.has(bpt.id)) {
        seenPointIds.add(bpt.id);
        const cloned = { ...bpt };
        unifiedPoints.push(cloned);
        pointById.set(cloned.id, cloned);
      }
      branchNodeIds.push(bpt.id);
    }

    // Nếu nhánh có parentPointId nhưng điểm đầu cách > 0.5m, nối parentPointId -> điểm đầu nhánh
    if (br.parentPointId && pointById.has(br.parentPointId) && branchNodeIds.length > 0 && branchNodeIds[0] !== br.parentPointId) {
      addConvertedLink(
        br.parentPointId,
        branchNodeIds[0],
        br.points[0],
        buildSegmentPipeKey(br.id, br.points[0].id),
        br.name,
        br.color
      );
    }

    for (let i = 1; i < br.points.length; i++) {
      const fromId = branchNodeIds[i - 1];
      const toId = branchNodeIds[i];
      const curr = br.points[i];
      addConvertedLink(
        fromId,
        toId,
        curr,
        buildSegmentPipeKey(br.id, curr.id),
        br.name,
        br.color
      );
    }
  }

  // 4. Gộp các điểm rời vào tập nút chung
  for (const spt of project.standalonePoints || []) {
    if (!seenPointIds.has(spt.id)) {
      seenPointIds.add(spt.id);
      const cloned = { ...spt };
      unifiedPoints.push(cloned);
      pointById.set(cloned.id, cloned);
    }
  }

  // 5. Cập nhật lại endpoint của pipeLinks nếu có anchor nhánh được gộp vào nút cha
  const normalizedLinks: SurveyPipeLink[] = pipeLinks
    .map((lk) => ({
      ...lk,
      fromPointId: pointIdRemap.get(lk.fromPointId) || lk.fromPointId,
      toPointId: pointIdRemap.get(lk.toPointId) || lk.toPointId,
    }))
    .filter((lk) => lk.fromPointId !== lk.toPointId);

  const reorderedPoints = unifiedPoints.map((pt, idx) => ({
    ...pt,
    order: idx + 1,
  }));

  const migratedProject: SurveyProject = {
    ...project,
    points: reorderedPoints,
    branches: [],
    standalonePoints: [],
    pipeLinks: normalizedLinks,
    unifiedGraph: true,
  };

  const remappedMedia: PipeMediaItem[] = [];
  const updatedMedia: PipeMediaItem[] = pipeMedia.map((item) => {
    if (item.projectId !== project.id) return item;
    const mappedKey = mediaKeyRemap.get(item.pipeKey);
    if (mappedKey && mappedKey !== item.pipeKey) {
      const updated = { ...item, pipeKey: mappedKey };
      remappedMedia.push(updated);
      return updated;
    }
    return item;
  });

  const remappedPhotos: GeoPhoto[] = [];
  const updatedPhotos: GeoPhoto[] = photos.map((ph) => {
    if (ph.projectId !== project.id) return ph;
    const mappedPointId = pointIdRemap.get(ph.pointId);
    if (mappedPointId && mappedPointId !== ph.pointId) {
      const targetPt = pointById.get(mappedPointId);
      const updated: GeoPhoto = {
        ...ph,
        pointId: mappedPointId,
        pointName: targetPt ? targetPt.name : ph.pointName,
      };
      remappedPhotos.push(updated);
      return updated;
    }
    return ph;
  });

  return {
    project: migratedProject,
    migrated: true,
    remappedMedia,
    remappedPhotos,
    pipeMedia: updatedMedia,
    photos: updatedPhotos,
  };
}
