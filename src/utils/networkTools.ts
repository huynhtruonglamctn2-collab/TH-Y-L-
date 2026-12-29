import { GeoPhoto, NodeMeta, SurveyPoint, SurveyProject } from '../types/survey';
import { computePipeLinkLength, planarDistance } from './geometry';
import { getNodeMeta, loadNodeTypes } from './nodeTypes';
import { classifyProjectForReport } from './pdfReport';
import { resolveProjectPipeLinks } from './pipeMedia';

export type QaSeverity = 'error' | 'warn' | 'info';

export type QaCategory =
  | 'pipe_missing_spec'
  | 'duplicate_node'
  | 'abnormal_pipe_length'
  | 'unlinked_node'
  | 'missing_photo';

export interface NetworkQaIssue {
  id: string;
  severity: QaSeverity;
  category: QaCategory;
  title: string;
  detail: string;
  pointId?: string;
  linkId?: string;
  lat?: number;
  lon?: number;
}

export interface NetworkQaReport {
  issues: NetworkQaIssue[];
  errorCount: number;
  warnCount: number;
  infoCount: number;
  checkedNodes: number;
  checkedPipes: number;
}

/**
 * Quét kiểm tra nhanh lỗi hồ sơ khảo sát (QA/QC) trước khi xuất DXF / Excel / PDF.
 */
export function auditProjectNetwork(
  project: SurveyProject,
  photos: GeoPhoto[],
  nodeTypes?: NodeMeta[]
): NetworkQaReport {
  const activeNodeTypes = nodeTypes || loadNodeTypes();
  const issues: NetworkQaIssue[] = [];
  const allPoints: SurveyPoint[] = [
    ...project.points,
    ...(project.branches || []).flatMap((b) => b.points),
    ...(project.standalonePoints || []),
  ];
  const resolvedLinks = resolveProjectPipeLinks(project);
  const photoPointIds = new Set(photos.map((ph) => ph.pointId));

  // 1. Kiểm tra ống thiếu quy cách (đường kính / vật liệu / lớp phủ) & chiều dài bất thường
  for (const { link, fromPoint, toPoint } of resolvedLinks) {
    const missing: string[] = [];
    if (!link.diameter) missing.push('Đường kính');
    if (!link.material) missing.push('Vật liệu');
    if (!link.surface) missing.push('Lớp phủ');

    const len = computePipeLinkLength(fromPoint, toPoint, link.waypoints);
    const midLat = (fromPoint.lat + toPoint.lat) / 2;
    const midLon = (fromPoint.lon + toPoint.lon) / 2;

    if (missing.length > 0) {
      issues.push({
        id: `spec_${link.id}`,
        severity: !link.diameter ? 'error' : 'warn',
        category: 'pipe_missing_spec',
        title: `Ống ${fromPoint.name} → ${toPoint.name} thiếu thông số`,
        detail: `Chưa nhập: ${missing.join(', ')} (Dài ${len.toFixed(1)} m)`,
        linkId: link.id,
        lat: midLat,
        lon: midLon,
      });
    }

    if (len < 0.5) {
      issues.push({
        id: `short_${link.id}`,
        severity: 'error',
        category: 'abnormal_pipe_length',
        title: `Ống ${fromPoint.name} → ${toPoint.name} quá ngắn (${len.toFixed(2)} m)`,
        detail: 'Hai nút đầu-cuối gần như trùng nhau (< 0.5m), nên kiểm tra xóa nút thừa.',
        linkId: link.id,
        lat: midLat,
        lon: midLon,
      });
    } else if (len > 500) {
      issues.push({
        id: `long_${link.id}`,
        severity: 'warn',
        category: 'abnormal_pipe_length',
        title: `Ống ${fromPoint.name} → ${toPoint.name} dài bất thường (${len.toFixed(0)} m)`,
        detail: 'Đoạn ống dài trên 500m — kiểm tra xem có bị nối nhầm nút hay thiếu cọc trung gian.',
        linkId: link.id,
        lat: midLat,
        lon: midLon,
      });
    }
  }

  // 2. Kiểm tra 2 nút chấm trùng hoặc quá sát nhau (< 0.5m)
  const seenPairs = new Set<string>();
  for (let i = 0; i < allPoints.length; i++) {
    for (let j = i + 1; j < allPoints.length; j++) {
      const a = allPoints[i];
      const b = allPoints[j];
      const dist = planarDistance(a, b);
      if (dist < 0.5) {
        const pairKey = [a.id, b.id].sort().join('|');
        if (seenPairs.has(pairKey)) continue;
        seenPairs.add(pairKey);
        issues.push({
          id: `dup_${pairKey}`,
          severity: 'error',
          category: 'duplicate_node',
          title: `Nút ${a.name} và ${b.name} trùng sát nhau (${dist.toFixed(2)} m)`,
          detail: 'Khoảng cách < 0.5m có thể do chấm đúp ngoài hiện trường.',
          pointId: b.id,
          lat: b.lat,
          lon: b.lon,
        });
      }
    }
  }

  // 3. Kiểm tra nút chưa được nối ống trong chế độ Nút-Ống thống nhất (khi đã bắt đầu vẽ ống)
  if (project.unifiedGraph && resolvedLinks.length > 0) {
    const linkedIds = new Set<string>();
    for (const rl of resolvedLinks) {
      linkedIds.add(rl.fromPoint.id);
      linkedIds.add(rl.toPoint.id);
    }
    for (const pt of project.points) {
      if (!linkedIds.has(pt.id)) {
        const meta = getNodeMeta(pt.nodeType, activeNodeTypes);
        issues.push({
          id: `unlinked_${pt.id}`,
          severity: 'warn',
          category: 'unlinked_node',
          title: `Nút ${pt.name} (${meta.shortLabel}) chưa nối ống`,
          detail: 'Nút đang ở trạng thái cọc độc lập — kiểm tra xem có quên nối vào mạng ống không.',
          pointId: pt.id,
          lat: pt.lat,
          lon: pt.lon,
        });
      }
    }
  }

  // 4. Kiểm tra nút chưa có ảnh hiện trường (ưu tiên cảnh báo phụ kiện đặc biệt: van, tê, đồng hồ...)
  for (const pt of allPoints) {
    if (photoPointIds.has(pt.id)) continue;
    const isSpecial = pt.nodeType !== 'normal';
    const meta = getNodeMeta(pt.nodeType, activeNodeTypes);
    issues.push({
      id: `nophoto_${pt.id}`,
      severity: isSpecial ? 'warn' : 'info',
      category: 'missing_photo',
      title: `Nút ${pt.name} (${meta.shortLabel}) chưa có ảnh hiện trường`,
      detail: isSpecial
        ? 'Phụ kiện / công trình quan trọng nên chụp kèm ảnh dấu tọa độ.'
        : 'Chưa gắn ảnh khảo sát tại vị trí cọc này.',
      pointId: pt.id,
      lat: pt.lat,
      lon: pt.lon,
    });
  }

  // Sort: error -> warn -> info
  const weight: Record<QaSeverity, number> = { error: 0, warn: 1, info: 2 };
  issues.sort((a, b) => weight[a.severity] - weight[b.severity]);

  return {
    issues,
    errorCount: issues.filter((i) => i.severity === 'error').length,
    warnCount: issues.filter((i) => i.severity === 'warn').length,
    infoCount: issues.filter((i) => i.severity === 'info').length,
    checkedNodes: allPoints.length,
    checkedPipes: resolvedLinks.length,
  };
}

export interface TopologyRenumberResult {
  points: SurveyPoint[];
  renamedByPointId: Map<string, string>;
  mainCount: number;
  branchCount: number;
  standaloneCount: number;
}

/**
 * Đánh lại tên cọc tự động theo đúng chiều Tuyến chính (C1, C2...),
 * từng Tuyến nhánh (N1.1, N1.2...; N2.1, N2.2...) và Cọc độc lập (DL1, DL2...).
 * Giữ nguyên tiền tố phụ kiện (VD: VC, DH...) nếu `keepSpecialPrefixes = true`.
 */
export function renumberProjectByTopology(
  project: SurveyProject,
  keepSpecialPrefixes = false,
  _nodeTypes?: NodeMeta[]
): TopologyRenumberResult {
  void _nodeTypes;
  const net = classifyProjectForReport(project, true);
  const nameById = new Map<string, string>();
  const orderById = new Map<string, number>();
  let globalOrder = 1;

  const visitPoint = (pt: SurveyPoint, nextDefaultName: () => string) => {
    if (nameById.has(pt.id)) return;
    if (keepSpecialPrefixes && pt.nodeType !== 'normal') {
      // Giữ nguyên tên các nút đặc biệt (Van, Đồng hồ, Đấu nối...) không làm nhảy số cọc thường
      nameById.set(pt.id, pt.name);
    } else {
      nameById.set(pt.id, nextDefaultName());
    }
    orderById.set(pt.id, globalOrder++);
  };

  // 1. Tuyến chính: C1, C2, C3...
  let mainSeq = 0;
  let mainVisited = 0;
  for (const pt of net.mainPoints) {
    if (nameById.has(pt.id)) continue;
    mainVisited += 1;
    visitPoint(pt, () => {
      mainSeq += 1;
      return `C${mainSeq}`;
    });
  }

  // 2. Các tuyến nhánh: N1.1, N1.2..., N2.1, N2.2...
  net.branches.forEach((br, bIdx) => {
    let brSeq = 0;
    for (const pt of br.points) {
      if (nameById.has(pt.id)) continue; // skip junction anchor already named on main/earlier branch
      visitPoint(pt, () => {
        brSeq += 1;
        return `N${bIdx + 1}.${brSeq}`;
      });
    }
  });

  // 3. Cọc độc lập: DL1, DL2...
  let dlSeq = 0;
  let standaloneVisited = 0;
  for (const pt of net.standalonePoints) {
    if (nameById.has(pt.id)) continue;
    standaloneVisited += 1;
    visitPoint(pt, () => {
      dlSeq += 1;
      return `DL${dlSeq}`;
    });
  }

  // Fallback for any remaining points not caught above
  for (const pt of project.points) {
    if (!nameById.has(pt.id)) {
      standaloneVisited += 1;
      visitPoint(pt, () => {
        dlSeq += 1;
        return `DL${dlSeq}`;
      });
    }
  }

  const updatedPoints = project.points
    .map((pt) => ({
      ...pt,
      name: nameById.get(pt.id) || pt.name,
      order: orderById.get(pt.id) ?? pt.order,
    }))
    .sort((a, b) => a.order - b.order);

  const renamedByPointId = new Map<string, string>();
  for (const pt of project.points) {
    const nextName = nameById.get(pt.id);
    if (nextName && nextName !== pt.name) {
      renamedByPointId.set(pt.id, nextName);
    }
  }

  return {
    points: updatedPoints,
    renamedByPointId,
    mainCount: mainVisited,
    branchCount: net.branches.length,
    standaloneCount: standaloneVisited,
  };
}
