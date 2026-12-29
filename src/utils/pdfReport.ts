import { jsPDF } from 'jspdf';
import { drawNodeShapeCanvas } from '../components/NodeShapeIcon';
import { getProvinceById } from '../data/vnProvinces';
import {
  GeoPhoto,
  getPipeDiameterAci,
  getPipeDiameterColor,
  PIPE_DIAMETER_META_LIST,
  PipeBendVertex,
  SurfaceMeta,
  SurveyPoint,
  SurveyProject,
} from '../types/survey';
import { sanitizeFileName, triggerDownload } from './exporters';
import {
  computeElevationProfile,
  computeNetworkQuantitySummary,
  computePipeLinkLength,
  computeRouteStats,
  formatDistance,
  getPipeLinkVertices,
  planarDistance,
} from './geometry';
import { getNodeMeta, loadNodeTypes } from './nodeTypes';
import { ResolvedPipeLink, resolveProjectPipeLinks } from './pipeMedia';
import { resolveSurfaceLabel } from './surfaces';
import { formatCoordVN, formatMeridianLabel, getEffectiveCentralMeridian } from './vn2000';

// A4 at 150 DPI for crisp Vietnamese text via Canvas -> PDF
const PAGE_W = 1240;
const PAGE_H = 1754;
const MARGIN = 60;
const CONTENT_W = PAGE_W - MARGIN * 2;
const FONT_SANS = '"Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
const FONT_MONO = '"JetBrains Mono", ui-monospace, monospace';

const BRANCH_PALETTE = ['#F97316', '#8B5CF6', '#10B981', '#EC4899', '#D97706', '#06B6D4'];

export type PdfMapStyle = 'osm' | 'osm-light' | 'grid';

export interface PdfReportOptions {
  routeColor?: string;
  mapStyle?: PdfMapStyle;
  showLabels?: boolean;
  showPipesOnMap?: boolean;
  connectUnlinkedMain?: boolean;
  customMainEndpoints?: { startId: string; endId: string } | null;
  branchNameOverrides?: Record<string, string>;
  customSurfaces?: SurfaceMeta[];
  onProgress?: (message: string) => void;
}

export interface ClassifyReportOptions {
  customMainEndpoints?: { startId: string; endId: string } | null;
  branchNameOverrides?: Record<string, string>;
}

export interface ClassifiedBranchRoute {
  id: string;
  signature: string;
  name: string;
  color: string;
  points: SurveyPoint[];
  totalLength: number;
}

export interface ReportPipeRow {
  id: string;
  groupLabel: string;
  fromName: string;
  toName: string;
  lengthMeters: number;
  bendCount: number;
  diameter: string;
  material: string;
  surface: string;
  burialDepth?: number;
  waypoints?: PipeBendVertex[];
  fromPoint: SurveyPoint;
  toPoint: SurveyPoint;
  color?: string;
}

export interface ClassifiedReportNetwork {
  mainPoints: SurveyPoint[];
  mainLength: number;
  branches: ClassifiedBranchRoute[];
  standalonePoints: SurveyPoint[];
  pipes: ReportPipeRow[];
  resolvedLinks: ResolvedPipeLink[];
  allPoints: SurveyPoint[];
}

export interface BuiltPdfReport {
  pages: HTMLCanvasElement[];
  previewUrls: string[];
  mapTileStatus: 'osm' | 'osm-fallback' | 'grid' | 'offline-fallback';
  network: ClassifiedReportNetwork;
}

/**
 * Phân tách rõ ràng dữ liệu khảo sát cho báo cáo:
 * - Tuyến chính (nối liền các cọc bằng line)
 * - Các tuyến nhánh (mỗi nhánh riêng biệt)
 * - Các cọc độc lập (không nối line)
 * - Danh mục đường ống riêng biệt
 */
export function classifyProjectForReport(
  project: SurveyProject,
  connectUnlinkedMain = true,
  options?: ClassifyReportOptions
): ClassifiedReportNetwork {
  const customMainEndpoints = options?.customMainEndpoints || null;
  const branchNameOverrides = options?.branchNameOverrides || {};
  const legacyBranches = project.branches || [];
  const legacyStandalone = project.standalonePoints || [];
  const resolvedLinks = resolveProjectPipeLinks(project);

  const hasExplicitLegacy =
    !project.unifiedGraph || legacyBranches.length > 0 || legacyStandalone.length > 0;

  // Helper: build pipe rows from resolved links + legacy consecutive segments
  const buildPipeRowsFromLinks = (
    links: ResolvedPipeLink[],
    mainIdSet: Set<string>,
    branchLabelByEdge: Map<string, string>
  ): ReportPipeRow[] =>
    links.map(({ link, fromPoint, toPoint }) => {
      const edgeKey = [fromPoint.id, toPoint.id].sort().join('|');
      const inferredGroup =
        branchLabelByEdge.get(edgeKey) ||
        link.name?.trim() ||
        (mainIdSet.has(fromPoint.id) && mainIdSet.has(toPoint.id) ? 'Tuyến chính' : 'Ống nối');
      return {
        id: link.id,
        groupLabel: inferredGroup,
        fromName: fromPoint.name,
        toName: toPoint.name,
        lengthMeters: computePipeLinkLength(fromPoint, toPoint, link.waypoints),
        bendCount: link.waypoints?.length || 0,
        diameter: link.diameter || '',
        material: link.material || '',
        surface: link.surface || '',
        burialDepth: link.burialDepth,
        waypoints: link.waypoints,
        fromPoint,
        toPoint,
        color: link.color,
      };
    });

  if (hasExplicitLegacy) {
    const mainPoints = [...project.points];
    const mainStats = computeRouteStats(mainPoints);
    const branches: ClassifiedBranchRoute[] = legacyBranches.map((br, idx) => {
      const signature = `legacy_${br.id}`;
      const override = branchNameOverrides[signature]?.trim();
      return {
        id: br.id,
        signature,
        name: override || br.name || `Nhánh ${idx + 1}`,
        color: br.color || BRANCH_PALETTE[idx % BRANCH_PALETTE.length],
        points: [...br.points],
        totalLength: computeRouteStats(br.points).totalLength,
      };
    });
    const standalonePoints = [...legacyStandalone];
    const mainIdSet = new Set(mainPoints.map((p) => p.id));

    const pipes: ReportPipeRow[] = [];
    // Legacy consecutive main segments
    for (let i = 1; i < mainPoints.length; i++) {
      const prev = mainPoints[i - 1];
      const curr = mainPoints[i];
      pipes.push({
        id: `seg_main_${curr.id}`,
        groupLabel: 'Tuyến chính',
        fromName: prev.name,
        toName: curr.name,
        lengthMeters: planarDistance(prev, curr),
        bendCount: 0,
        diameter: curr.diameter || '',
        material: curr.material || '',
        surface: curr.surface || '',
        burialDepth: curr.burialDepth,
        fromPoint: prev,
        toPoint: curr,
      });
    }
    // Legacy branch segments
    branches.forEach((br) => {
      for (let i = 1; i < br.points.length; i++) {
        const prev = br.points[i - 1];
        const curr = br.points[i];
        pipes.push({
          id: `seg_${br.id}_${curr.id}`,
          groupLabel: br.name,
          fromName: prev.name,
          toName: curr.name,
          lengthMeters: planarDistance(prev, curr),
          bendCount: 0,
          diameter: curr.diameter || '',
          material: curr.material || '',
          surface: curr.surface || '',
          burialDepth: curr.burialDepth,
          fromPoint: prev,
          toPoint: curr,
          color: br.color,
        });
      }
    });
    // Additional explicit pipeLinks
    if (resolvedLinks.length > 0) {
      pipes.push(...buildPipeRowsFromLinks(resolvedLinks, mainIdSet, new Map()));
    }

    const seen = new Set<string>();
    const allPoints: SurveyPoint[] = [];
    for (const pt of [
      ...mainPoints,
      ...branches.flatMap((b) => b.points),
      ...standalonePoints,
    ]) {
      if (!seen.has(pt.id)) {
        seen.add(pt.id);
        allPoints.push(pt);
      }
    }

    return {
      mainPoints,
      mainLength: mainStats.totalLength,
      branches,
      standalonePoints,
      pipes,
      resolvedLinks,
      allPoints,
    };
  }

  // === Unified Graph Classification ===
  const allProjectPoints = [...project.points];

  // Subcase A: Unified project with NO drawn pipeLinks yet
  if (resolvedLinks.length === 0) {
    if (connectUnlinkedMain) {
      const mainStats = computeRouteStats(allProjectPoints);
      return {
        mainPoints: allProjectPoints,
        mainLength: mainStats.totalLength,
        branches: [],
        standalonePoints: [],
        pipes: [],
        resolvedLinks: [],
        allPoints: allProjectPoints,
      };
    }
    return {
      mainPoints: [],
      mainLength: 0,
      branches: [],
      standalonePoints: allProjectPoints,
      pipes: [],
      resolvedLinks: [],
      allPoints: allProjectPoints,
    };
  }

  // Subcase B: Unified project WITH pipeLinks -> separate Main Spine, Branch Chains, and Standalone unlinked nodes
  const pointById = new Map<string, SurveyPoint>();
  const pointOrderIndex = new Map<string, number>();
  allProjectPoints.forEach((pt, idx) => {
    pointById.set(pt.id, pt);
    pointOrderIndex.set(pt.id, idx);
  });

  const linkedPointIds = new Set<string>();
  for (const rl of resolvedLinks) {
    linkedPointIds.add(rl.fromPoint.id);
    linkedPointIds.add(rl.toPoint.id);
  }

  const standalonePoints = allProjectPoints.filter((pt) => !linkedPointIds.has(pt.id));

  // Separate explicitly named branch links vs unnamed/main links
  const namedBranchGroups = new Map<string, ResolvedPipeLink[]>();
  const mainPoolLinks: ResolvedPipeLink[] = [];

  for (const rl of resolvedLinks) {
    const nm = rl.link.name?.trim();
    if (nm && nm.toLowerCase() !== 'tuyến chính' && nm.toLowerCase() !== 'chính') {
      const arr = namedBranchGroups.get(nm) || [];
      arr.push(rl);
      namedBranchGroups.set(nm, arr);
    } else {
      mainPoolLinks.push(rl);
    }
  }

  // Helper: build adjacency map for a list of links
  type AdjEdge = { neighborId: string; rl: ResolvedPipeLink };
  const buildAdj = (links: ResolvedPipeLink[]): Map<string, AdjEdge[]> => {
    const adj = new Map<string, AdjEdge[]>();
    const addAdj = (u: string, v: string, rl: ResolvedPipeLink) => {
      const list = adj.get(u) || [];
      list.push({ neighborId: v, rl });
      adj.set(u, list);
    };
    for (const rl of links) {
      addAdj(rl.fromPoint.id, rl.toPoint.id, rl);
      addAdj(rl.toPoint.id, rl.fromPoint.id, rl);
    }
    return adj;
  };

  // Helper: find best longest simple path in a pool of unused links (for Tuyến chính or disconnected island)
  const findBestSpine = (
    adj: Map<string, AdjEdge[]>,
    usedLinkIds: Set<string>,
    blockedStopNodes?: Set<string>
  ): { nodeIds: string[]; links: ResolvedPipeLink[] } | null => {
    const activeNodes = Array.from(adj.keys())
      .filter((nid) => (adj.get(nid) || []).some((e) => !usedLinkIds.has(e.rl.link.id)))
      .sort((a, b) => (pointOrderIndex.get(a) ?? 99999) - (pointOrderIndex.get(b) ?? 99999));
    if (activeNodes.length === 0) return null;

    const endpoints = activeNodes.filter(
      (nid) => (adj.get(nid) || []).filter((e) => !usedLinkIds.has(e.rl.link.id)).length === 1
    );
    const starts = endpoints.length > 0 ? endpoints : [activeNodes[0]];

    let bestPath: { nodeIds: string[]; links: ResolvedPipeLink[]; length: number; minOrder: number } | null =
      null;

    // BFS from each endpoint to find farthest reachable node without crossing blockedStopNodes
    for (const startId of starts.slice(0, 40)) {
      const visited = new Set<string>([startId]);
      const parent = new Map<string, { prevId: string; rl: ResolvedPipeLink }>();
      const depth = new Map<string, number>([[startId, 0]]);
      const dist = new Map<string, number>([[startId, 0]]);
      const queue: string[] = [startId];

      let farNode = startId;
      let farDepth = 0;
      let farDist = 0;

      while (queue.length > 0) {
        const curr = queue.shift()!;
        const d = depth.get(curr) || 0;
        const len = dist.get(curr) || 0;

        if (
          d > farDepth ||
          (d === farDepth && len > farDist + 0.01) ||
          (d === farDepth &&
            Math.abs(len - farDist) <= 0.01 &&
            (pointOrderIndex.get(curr) ?? 99999) < (pointOrderIndex.get(farNode) ?? 99999))
        ) {
          farNode = curr;
          farDepth = d;
          farDist = len;
        }

        // Do not traverse past a blocked junction (unless it's the start node)
        if (curr !== startId && blockedStopNodes?.has(curr)) continue;

        const edges = (adj.get(curr) || [])
          .filter((e) => !usedLinkIds.has(e.rl.link.id) && !visited.has(e.neighborId))
          .sort(
            (a, b) =>
              (pointOrderIndex.get(a.neighborId) ?? 99999) -
              (pointOrderIndex.get(b.neighborId) ?? 99999)
          );

        for (const edge of edges) {
          visited.add(edge.neighborId);
          parent.set(edge.neighborId, { prevId: curr, rl: edge.rl });
          depth.set(edge.neighborId, d + 1);
          const stepLen = computePipeLinkLength(
            edge.rl.fromPoint,
            edge.rl.toPoint,
            edge.rl.link.waypoints
          );
          dist.set(edge.neighborId, len + stepLen);
          queue.push(edge.neighborId);
        }
      }

      if (farDepth === 0) continue;

      // Reconstruct path startId -> ... -> farNode
      const nodeIds: string[] = [];
      const pathLinks: ResolvedPipeLink[] = [];
      let trace: string | undefined = farNode;
      while (trace) {
        nodeIds.push(trace);
        const pInfo = parent.get(trace);
        if (!pInfo) break;
        pathLinks.push(pInfo.rl);
        trace = pInfo.prevId;
      }
      nodeIds.reverse();
      pathLinks.reverse();

      const minOrder = Math.min(...nodeIds.map((id) => pointOrderIndex.get(id) ?? 99999));
      const isBetter =
        !bestPath ||
        nodeIds.length > bestPath.nodeIds.length ||
        (nodeIds.length === bestPath.nodeIds.length && minOrder < bestPath.minOrder) ||
        (nodeIds.length === bestPath.nodeIds.length &&
          minOrder === bestPath.minOrder &&
          farDist > bestPath.length);

      if (isBetter) {
        bestPath = { nodeIds, links: pathLinks, length: farDist, minOrder };
      }
    }

    if (!bestPath) return null;

    // Orient path so lower-order endpoint comes first
    const firstOrd = pointOrderIndex.get(bestPath.nodeIds[0]) ?? 0;
    const lastOrd = pointOrderIndex.get(bestPath.nodeIds[bestPath.nodeIds.length - 1]) ?? 0;
    if (firstOrd > lastOrd) {
      bestPath.nodeIds.reverse();
      bestPath.links.reverse();
    }

    return { nodeIds: bestPath.nodeIds, links: bestPath.links };
  };

  // Helper: trace a single branch outward from an anchor node along one specific unused edge,
  // stopping if it hits any already-claimed node (never crossing through a shared junction!)
  const traceAnchoredBranch = (
    adj: Map<string, AdjEdge[]>,
    usedLinkIds: Set<string>,
    claimedNodeIds: Set<string>,
    anchorId: string,
    firstEdge: AdjEdge
  ): { points: SurveyPoint[]; links: ResolvedPipeLink[]; anchorName?: string } => {
    const nodeIds: string[] = [anchorId, firstEdge.neighborId];
    const chainLinks: ResolvedPipeLink[] = [firstEdge.rl];
    usedLinkIds.add(firstEdge.rl.link.id);

    const visitedInBranch = new Set<string>([anchorId, firstEdge.neighborId]);
    let curr = firstEdge.neighborId;

    // Helper: estimate longest continuation depth from a candidate edge without entering claimedNodeIds
    const measureContinuationDepth = (startNode: string, startLinkId: string): number => {
      if (claimedNodeIds.has(startNode)) return 1;
      const seen = new Set<string>([curr, startNode]);
      const q: { id: string; d: number }[] = [{ id: startNode, d: 1 }];
      let maxD = 1;
      while (q.length > 0) {
        const item = q.shift()!;
        if (item.d > maxD) maxD = item.d;
        if (item.d >= 60) break;
        for (const e of adj.get(item.id) || []) {
          if (usedLinkIds.has(e.rl.link.id) || e.rl.link.id === startLinkId) continue;
          if (seen.has(e.neighborId) || visitedInBranch.has(e.neighborId)) continue;
          seen.add(e.neighborId);
          if (claimedNodeIds.has(e.neighborId)) {
            if (item.d + 1 > maxD) maxD = item.d + 1;
            continue;
          }
          q.push({ id: e.neighborId, d: item.d + 1 });
        }
      }
      return maxD;
    };

    while (true) {
      // Stop immediately if this branch reaches an already-claimed junction/main node (loop closure)
      if (claimedNodeIds.has(curr)) break;

      claimedNodeIds.add(curr);

      const candidates = (adj.get(curr) || []).filter(
        (e) => !usedLinkIds.has(e.rl.link.id) && !visitedInBranch.has(e.neighborId)
      );
      if (candidates.length === 0) break;

      // Pick the single longest continuation; any other forks at `curr` stay unused and become separate sub-branches!
      candidates.sort((a, b) => {
        const da = measureContinuationDepth(a.neighborId, a.rl.link.id);
        const db = measureContinuationDepth(b.neighborId, b.rl.link.id);
        if (db !== da) return db - da;
        return (
          (pointOrderIndex.get(a.neighborId) ?? 99999) -
          (pointOrderIndex.get(b.neighborId) ?? 99999)
        );
      });

      const chosen = candidates[0];
      usedLinkIds.add(chosen.rl.link.id);
      visitedInBranch.add(chosen.neighborId);
      nodeIds.push(chosen.neighborId);
      chainLinks.push(chosen.rl);
      curr = chosen.neighborId;
    }

    const pts = nodeIds
      .map((id) => pointById.get(id))
      .filter((p): p is SurveyPoint => Boolean(p));
    return {
      points: pts,
      links: chainLinks,
      anchorName: pointById.get(anchorId)?.name,
    };
  };

  // Helper: decompose remaining unused edges into distinct junction-split branches
  const decomposePoolIntoBranches = (
    adj: Map<string, AdjEdge[]>,
    usedLinkIds: Set<string>,
    claimedNodeIds: Set<string>
  ): { points: SurveyPoint[]; links: ResolvedPipeLink[]; anchorName?: string }[] => {
    const out: { points: SurveyPoint[]; links: ResolvedPipeLink[]; anchorName?: string }[] = [];

    while (true) {
      // Priority 1: every unused edge leaving an already-claimed node (e.g. Tuyến chính junction C2)
      // becomes its OWN separate branch!
      const anchorCandidates = Array.from(claimedNodeIds)
        .filter((nid) => (adj.get(nid) || []).some((e) => !usedLinkIds.has(e.rl.link.id)))
        .sort((a, b) => (pointOrderIndex.get(a) ?? 99999) - (pointOrderIndex.get(b) ?? 99999));

      if (anchorCandidates.length > 0) {
        const anchorId = anchorCandidates[0];
        const unusedEdges = (adj.get(anchorId) || [])
          .filter((e) => !usedLinkIds.has(e.rl.link.id))
          .sort(
            (a, b) =>
              (pointOrderIndex.get(a.neighborId) ?? 99999) -
              (pointOrderIndex.get(b.neighborId) ?? 99999)
          );
        for (const edge of unusedEdges) {
          if (usedLinkIds.has(edge.rl.link.id)) continue;
          const br = traceAnchoredBranch(adj, usedLinkIds, claimedNodeIds, anchorId, edge);
          if (br.points.length >= 2) out.push(br);
        }
        continue;
      }

      // Priority 2: disconnected island not touching any claimed node yet
      const island = findBestSpine(adj, usedLinkIds, claimedNodeIds);
      if (!island) break;
      island.links.forEach((rl) => usedLinkIds.add(rl.link.id));
      island.nodeIds.forEach((id) => claimedNodeIds.add(id));
      const pts = island.nodeIds
        .map((id) => pointById.get(id))
        .filter((p): p is SurveyPoint => Boolean(p));
      if (pts.length >= 2) {
        out.push({ points: pts, links: island.links });
      }
    }

    return out;
  };

  // Helper: find shortest simple path between two explicitly chosen main-route endpoints
  const findPathBetweenNodes = (
    adj: Map<string, AdjEdge[]>,
    startId: string,
    endId: string
  ): { nodeIds: string[]; links: ResolvedPipeLink[] } | null => {
    if (!startId || !endId || startId === endId) return null;
    if (!adj.has(startId) || !adj.has(endId)) return null;
    const visited = new Set<string>([startId]);
    const parent = new Map<string, { prevId: string; rl: ResolvedPipeLink }>();
    const queue: string[] = [startId];
    let found = false;

    while (queue.length > 0) {
      const curr = queue.shift()!;
      if (curr === endId) {
        found = true;
        break;
      }
      const edges = (adj.get(curr) || []).slice().sort(
        (a, b) =>
          (pointOrderIndex.get(a.neighborId) ?? 99999) -
          (pointOrderIndex.get(b.neighborId) ?? 99999)
      );
      for (const edge of edges) {
        if (visited.has(edge.neighborId)) continue;
        visited.add(edge.neighborId);
        parent.set(edge.neighborId, { prevId: curr, rl: edge.rl });
        queue.push(edge.neighborId);
      }
    }

    if (!found) return null;
    const nodeIds: string[] = [];
    const pathLinks: ResolvedPipeLink[] = [];
    let trace: string | undefined = endId;
    while (trace) {
      nodeIds.push(trace);
      const pInfo = parent.get(trace);
      if (!pInfo) break;
      pathLinks.push(pInfo.rl);
      trace = pInfo.prevId;
    }
    nodeIds.reverse();
    pathLinks.reverse();
    return nodeIds.length >= 2 ? { nodeIds, links: pathLinks } : null;
  };

  let mainPoints: SurveyPoint[] = [];
  const branches: ClassifiedBranchRoute[] = [];
  const branchLabelByEdge = new Map<string, string>();
  const claimedNodeIds = new Set<string>();
  let branchIdx = 0;

  const makeBranchSignature = (pts: SurveyPoint[]): string => {
    if (pts.length === 0) return `br_${branchIdx}`;
    return `br_${pts[0].id}__${pts[pts.length - 1].id}`;
  };

  // Optional override: user explicitly chose Start -> End nodes for Tuyến chính
  const allLinksAdj = buildAdj(resolvedLinks);
  const explicitMainSpine =
    customMainEndpoints &&
    customMainEndpoints.startId &&
    customMainEndpoints.endId &&
    customMainEndpoints.startId !== customMainEndpoints.endId
      ? findPathBetweenNodes(allLinksAdj, customMainEndpoints.startId, customMainEndpoints.endId)
      : null;

  if (explicitMainSpine) {
    const usedAllLinks = new Set<string>();
    explicitMainSpine.links.forEach((rl) => usedAllLinks.add(rl.link.id));
    explicitMainSpine.nodeIds.forEach((id) => claimedNodeIds.add(id));
    mainPoints = explicitMainSpine.nodeIds
      .map((id) => pointById.get(id))
      .filter((p): p is SurveyPoint => Boolean(p));

    const splitBranches = decomposePoolIntoBranches(allLinksAdj, usedAllLinks, claimedNodeIds);
    for (const ch of splitBranches) {
      const bNum = branchIdx + 1;
      const signature = makeBranchSignature(ch.points);
      const firstNamed = ch.links.find((rl) => {
        const nm = rl.link.name?.trim();
        return nm && nm.toLowerCase() !== 'tuyến chính' && nm.toLowerCase() !== 'chính';
      })?.link.name?.trim();
      const defaultName =
        firstNamed || (ch.anchorName ? `Nhánh ${bNum} (từ ${ch.anchorName})` : `Nhánh ${bNum}`);
      const bName = branchNameOverrides[signature]?.trim() || defaultName;
      const color = BRANCH_PALETTE[branchIdx % BRANCH_PALETTE.length];
      branchIdx += 1;
      branches.push({
        id: `auto_br_${branchIdx}`,
        signature,
        name: bName,
        color,
        points: ch.points,
        totalLength: computeRouteStats(ch.points).totalLength,
      });
      ch.links.forEach((rl) => {
        branchLabelByEdge.set([rl.fromPoint.id, rl.toPoint.id].sort().join('|'), bName);
      });
    }
  } else {
    // 1. Extract Main Spine (Tuyến chính) + separate junction-split branches from mainPoolLinks
    if (mainPoolLinks.length > 0) {
      const mainAdj = buildAdj(mainPoolLinks);
      const usedMainPool = new Set<string>();
      const mainSpine = findBestSpine(mainAdj, usedMainPool);
      if (mainSpine) {
        mainSpine.links.forEach((rl) => usedMainPool.add(rl.link.id));
        mainSpine.nodeIds.forEach((id) => claimedNodeIds.add(id));
        mainPoints = mainSpine.nodeIds
          .map((id) => pointById.get(id))
          .filter((p): p is SurveyPoint => Boolean(p));
      }

      const autoBranches = decomposePoolIntoBranches(mainAdj, usedMainPool, claimedNodeIds);
      for (const ch of autoBranches) {
        const bNum = branchIdx + 1;
        const signature = makeBranchSignature(ch.points);
        const defaultName = ch.anchorName ? `Nhánh ${bNum} (từ ${ch.anchorName})` : `Nhánh ${bNum}`;
        const bName = branchNameOverrides[signature]?.trim() || defaultName;
        const color = BRANCH_PALETTE[branchIdx % BRANCH_PALETTE.length];
        branchIdx += 1;
        branches.push({
          id: `auto_br_${branchIdx}`,
          signature,
          name: bName,
          color,
          points: ch.points,
          totalLength: computeRouteStats(ch.points).totalLength,
        });
        ch.links.forEach((rl) => {
          branchLabelByEdge.set([rl.fromPoint.id, rl.toPoint.id].sort().join('|'), bName);
        });
      }
    }

    // 2. Add explicitly named branch groups (also junction-split so two branches meeting at C2 never merge)
    for (const [bName, links] of namedBranchGroups.entries()) {
      const brAdj = buildAdj(links);
      const usedNamed = new Set<string>();
      const groupClaimed = new Set<string>(claimedNodeIds);
      const chains = decomposePoolIntoBranches(brAdj, usedNamed, groupClaimed);
      groupClaimed.forEach((id) => claimedNodeIds.add(id));

      chains.forEach((ch, subIdx) => {
        const signature = makeBranchSignature(ch.points);
        const defaultName =
          chains.length > 1
            ? ch.anchorName
              ? `${bName} #${subIdx + 1} (từ ${ch.anchorName})`
              : `${bName} (${subIdx + 1})`
            : bName;
        const finalName = branchNameOverrides[signature]?.trim() || defaultName;
        const color =
          chains.length === 1 && ch.links[0]?.link.color
            ? ch.links[0].link.color
            : BRANCH_PALETTE[branchIdx % BRANCH_PALETTE.length];
        branchIdx += 1;
        branches.push({
          id: `named_br_${branchIdx}`,
          signature,
          name: finalName,
          color,
          points: ch.points,
          totalLength: computeRouteStats(ch.points).totalLength,
        });
        ch.links.forEach((rl) => {
          branchLabelByEdge.set([rl.fromPoint.id, rl.toPoint.id].sort().join('|'), finalName);
        });
      });
    }
  }

  // If all links were named and mainPoints is empty, promote first branch to mainPoints
  if (mainPoints.length === 0 && branches.length > 0) {
    const first = branches.shift()!;
    mainPoints = first.points;
  }

  const mainIdSet = new Set(mainPoints.map((p) => p.id));
  const pipes = buildPipeRowsFromLinks(resolvedLinks, mainIdSet, branchLabelByEdge);

  return {
    mainPoints,
    mainLength: computeRouteStats(mainPoints).totalLength,
    branches,
    standalonePoints,
    pipes,
    resolvedLinks,
    allPoints: allProjectPoints,
  };
}

// === Web Mercator & OSM Tile Rendering Helpers ===

function latLonToWorldPx(lat: number, lon: number, zoom: number): { x: number; y: number } {
  const n = Math.pow(2, zoom) * 256;
  const x = ((lon + 180) / 360) * n;
  const clampedLat = Math.max(-85.05112878, Math.min(85.05112878, lat));
  const rad = (clampedLat * Math.PI) / 180;
  const y = ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n;
  return { x, y };
}

function loadCorsTileImage(url: string, timeoutMs = 5500): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    let done = false;
    const finish = (result: HTMLImageElement | null) => {
      if (done) return;
      done = true;
      window.clearTimeout(timer);
      resolve(result);
    };
    const timer = window.setTimeout(() => finish(null), timeoutMs);
    img.onload = () => finish(img);
    img.onerror = () => finish(null);
    img.src = url;
  });
}

async function fetchOsmTileWithFallback(
  z: number,
  tx: number,
  ty: number,
  style: Exclude<PdfMapStyle, 'grid'>
): Promise<{ img: HTMLImageElement | null; usedFallback: boolean }> {
  const primaryUrl =
    style === 'osm-light'
      ? `https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/${z}/${ty}/${tx}`
      : `https://tile.openstreetmap.org/${z}/${tx}/${ty}.png`;
  const fallbackUrl =
    style === 'osm-light'
      ? `https://tile.openstreetmap.org/${z}/${tx}/${ty}.png`
      : `https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/${z}/${ty}/${tx}`;

  const primary = await loadCorsTileImage(primaryUrl, 5000);
  if (primary) return { img: primary, usedFallback: false };
  const fallback = await loadCorsTileImage(fallbackUrl, 5000);
  if (fallback) return { img: fallback, usedFallback: true };
  return { img: null, usedFallback: true };
}

function pickNiceScaleMeters(maxMeters: number): number {
  const steps = [5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000, 10000];
  let chosen = steps[0];
  for (const s of steps) {
    if (s <= maxMeters) chosen = s;
  }
  return chosen;
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function createPageCanvas(): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = PAGE_W;
  canvas.height = PAGE_H;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, PAGE_W, PAGE_H);
  return { canvas, ctx };
}

function drawFooter(
  ctx: CanvasRenderingContext2D,
  pageNum: number,
  totalPages: number,
  projectName: string
) {
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(MARGIN, PAGE_H - 50);
  ctx.lineTo(PAGE_W - MARGIN, PAGE_H - 50);
  ctx.stroke();

  ctx.fillStyle = '#64748B';
  ctx.font = `15px ${FONT_SANS}`;
  ctx.textAlign = 'left';
  ctx.fillText(`ThủyLộ GIS · ${projectName}`, MARGIN, PAGE_H - 24);
  ctx.textAlign = 'right';
  ctx.fillText(`Trang ${pageNum} / ${totalPages}`, PAGE_W - MARGIN, PAGE_H - 24);
}

function loadImage(dataUrl: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

async function drawOsmRouteMap(
  ctx: CanvasRenderingContext2D,
  network: ClassifiedReportNetwork,
  x: number,
  y: number,
  w: number,
  h: number,
  options: {
    routeColor: string;
    mapStyle: PdfMapStyle;
    showLabels: boolean;
    showPipesOnMap: boolean;
  }
): Promise<'osm' | 'osm-fallback' | 'grid' | 'offline-fallback'> {
  const { routeColor, mapStyle, showLabels, showPipesOnMap } = options;

  // Clip map canvas region
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();

  // Light clean base fill
  ctx.fillStyle = mapStyle === 'grid' ? '#F8FAFC' : '#E2E8F0';
  ctx.fillRect(x, y, w, h);

  const validCoords: { lat: number; lon: number }[] = [];
  for (const pt of network.allPoints) {
    if (Number.isFinite(pt.lat) && Number.isFinite(pt.lon) && (pt.lat !== 0 || pt.lon !== 0)) {
      validCoords.push({ lat: pt.lat, lon: pt.lon });
    }
  }
  if (showPipesOnMap) {
    for (const p of network.pipes) {
      for (const wp of p.waypoints || []) {
        if (Number.isFinite(wp.lat) && Number.isFinite(wp.lon)) {
          validCoords.push({ lat: wp.lat, lon: wp.lon });
        }
      }
    }
  }

  if (validCoords.length === 0) {
    ctx.fillStyle = '#64748B';
    ctx.font = `20px ${FONT_SANS}`;
    ctx.textAlign = 'center';
    ctx.fillText('Chưa có điểm khảo sát có tọa độ để hiển thị bản đồ', x + w / 2, y + h / 2);
    ctx.restore();
    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x, y, w, h);
    return 'grid';
  }

  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLon = Infinity;
  let maxLon = -Infinity;
  for (const c of validCoords) {
    if (c.lat < minLat) minLat = c.lat;
    if (c.lat > maxLat) maxLat = c.lat;
    if (c.lon < minLon) minLon = c.lon;
    if (c.lon > maxLon) maxLon = c.lon;
  }

  // Choose optimal Web Mercator zoom so entire network fits comfortably with padding
  const padX = 74;
  const padY = 66;
  let zoom = 17;
  if (validCoords.length > 1 && (maxLat - minLat > 1e-6 || maxLon - minLon > 1e-6)) {
    for (let z = 18; z >= 10; z--) {
      const tl = latLonToWorldPx(maxLat, minLon, z);
      const br = latLonToWorldPx(minLat, maxLon, z);
      const spanW = Math.abs(br.x - tl.x);
      const spanH = Math.abs(br.y - tl.y);
      if (spanW <= w - padX * 2 && spanH <= h - padY * 2) {
        zoom = z;
        break;
      }
      zoom = z;
    }
  }

  const tlW = latLonToWorldPx(maxLat, minLon, zoom);
  const brW = latLonToWorldPx(minLat, maxLon, zoom);
  const centerWX = (tlW.x + brW.x) / 2;
  const centerWY = (tlW.y + brW.y) / 2;
  const originX = centerWX - w / 2;
  const originY = centerWY - h / 2;

  const project = (lat: number, lon: number) => {
    const wp = latLonToWorldPx(lat, lon, zoom);
    return {
      px: x + (wp.x - originX),
      py: y + (wp.y - originY),
    };
  };

  let tileStatus: 'osm' | 'osm-fallback' | 'grid' | 'offline-fallback' = 'grid';

  if (mapStyle !== 'grid') {
    const maxTileIndex = Math.pow(2, zoom) - 1;
    const txMin = Math.max(0, Math.floor(originX / 256));
    const txMax = Math.min(maxTileIndex, Math.floor((originX + w) / 256));
    const tyMin = Math.max(0, Math.floor(originY / 256));
    const tyMax = Math.min(maxTileIndex, Math.floor((originY + h) / 256));

    const tileTasks: { tx: number; ty: number }[] = [];
    for (let tx = txMin; tx <= txMax; tx++) {
      for (let ty = tyMin; ty <= tyMax; ty++) {
        tileTasks.push({ tx, ty });
      }
    }

    const loadedTiles = await Promise.all(
      tileTasks.map(async ({ tx, ty }) => {
        const res = await fetchOsmTileWithFallback(zoom, tx, ty, mapStyle);
        return { tx, ty, ...res };
      })
    );

    let loadedCount = 0;
    let fallbackCount = 0;
    for (const tile of loadedTiles) {
      if (tile.img) {
        loadedCount += 1;
        if (tile.usedFallback) fallbackCount += 1;
        const drawX = Math.floor(x + tile.tx * 256 - originX);
        const drawY = Math.floor(y + tile.ty * 256 - originY);
        ctx.drawImage(tile.img, drawX, drawY, 257, 257);
      }
    }

    if (loadedCount === 0) {
      tileStatus = 'offline-fallback';
      ctx.fillStyle = '#F8FAFC';
      ctx.fillRect(x, y, w, h);
    } else if (fallbackCount > 0) {
      tileStatus = 'osm-fallback';
      // Light subtle wash so survey lines & markers stand out clearly over street colors
      ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
      ctx.fillRect(x, y, w, h);
    } else {
      tileStatus = 'osm';
      ctx.fillStyle = mapStyle === 'osm' ? 'rgba(255, 255, 255, 0.14)' : 'rgba(255, 255, 255, 0.04)';
      ctx.fillRect(x, y, w, h);
    }
  }

  // Technical coordinate grid overlay (light on grid/offline, very subtle on OSM)
  ctx.strokeStyle =
    tileStatus === 'grid' || tileStatus === 'offline-fallback'
      ? 'rgba(100, 116, 139, 0.22)'
      : 'rgba(15, 23, 42, 0.10)';
  ctx.lineWidth = 1;
  for (let i = 1; i < 6; i++) {
    const gx = x + (w * i) / 6;
    ctx.beginPath();
    ctx.moveTo(gx, y);
    ctx.lineTo(gx, y + h);
    ctx.stroke();
  }
  for (let j = 1; j < 4; j++) {
    const gy = y + (h * j) / 4;
    ctx.beginPath();
    ctx.moveTo(x, gy);
    ctx.lineTo(x + w, gy);
    ctx.stroke();
  }

  // Helper to stroke a polyline with crisp white halo over OSM map
  const strokePolyline = (
    coords: { lat: number; lon: number }[],
    color: string,
    lineWidth: number,
    dash?: number[]
  ) => {
    if (coords.length < 2) return;
    const pts = coords.map((c) => project(c.lat, c.lon));

    // White halo
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.lineWidth = lineWidth + 4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(pts[0].px, pts[0].py);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].px, pts[i].py);
    ctx.stroke();

    // Primary stroke
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.setLineDash(dash || []);
    ctx.beginPath();
    ctx.moveTo(pts[0].px, pts[0].py);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].px, pts[i].py);
    ctx.stroke();
    ctx.restore();
  };

  // 1. Optional separate pipe overlay (curved/bent pipes shown underneath or alongside route lines)
  if (showPipesOnMap && network.resolvedLinks.length > 0) {
    for (const { link, fromPoint, toPoint } of network.resolvedLinks) {
      const verts = getPipeLinkVertices(fromPoint, toPoint, link.waypoints);
      const pipeColor = getPipeDiameterColor(link.diameter) || link.color || '#0D9488';
      strokePolyline(verts, pipeColor, 3.8, [10, 6]);
      // Subtle bend dots
      for (const wp of link.waypoints || []) {
        const p = project(wp.lat, wp.lon);
        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = pipeColor;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(p.px, p.py, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
  }

  // 2. Branch routes (connected sequentially by line, distinct colors)
  for (const br of network.branches) {
    strokePolyline(br.points, br.color, 4.5);
  }

  // 3. Main route (connected sequentially by solid primary line)
  if (network.mainPoints.length >= 2) {
    strokePolyline(network.mainPoints, routeColor, 5.2);
  }

  // 4. Draw all node markers with clear visual distinction
  const pdfNodeTypes = loadNodeTypes();
  interface LabelCandidate {
    name: string;
    cx: number;
    cy: number;
    radius: number;
    priority: number;
    accentColor: string;
  }
  const labelCandidates: LabelCandidate[] = [];

  const drawSurveyNode = (
    pt: SurveyPoint,
    role: 'main' | 'branch' | 'standalone',
    priority: number,
    overrideColor?: string
  ) => {
    const { px: cx, py: cy } = project(pt.lat, pt.lon);
    const meta = getNodeMeta(pt.nodeType, pdfNodeTypes);
    const isSpecial = pt.nodeType !== 'normal';
    const radius = isSpecial ? 9.5 : role === 'standalone' ? 8 : 7;

    let fill = meta.color;
    let shape = meta.shape;
    if (role === 'standalone' && !isSpecial) {
      fill = '#7C3AED';
      shape = meta.shape === 'circle' ? 'diamond' : meta.shape;
    } else if (role === 'branch' && !isSpecial && overrideColor) {
      fill = overrideColor;
    }

    // Subtle dark outer halo for contrast on white OSM streets
    ctx.save();
    ctx.shadowColor = 'rgba(15, 23, 42, 0.35)';
    ctx.shadowBlur = 4;
    drawNodeShapeCanvas(ctx, shape, cx, cy, radius, fill, '#FFFFFF', 2.6);
    ctx.restore();

    labelCandidates.push({
      name: pt.name,
      cx,
      cy,
      radius,
      priority: isSpecial ? priority + 20 : priority,
      accentColor: role === 'standalone' ? '#6D28D9' : role === 'branch' ? overrideColor || '#C2410C' : '#0F172A',
    });
  };

  // Branch nodes
  network.branches.forEach((br) => {
    br.points.forEach((pt, idx) => {
      const isEnd = idx === 0 || idx === br.points.length - 1;
      drawSurveyNode(pt, 'branch', isEnd ? 80 : 35, br.color);
    });
  });

  // Main route nodes
  network.mainPoints.forEach((pt, idx) => {
    const isEnd = idx === 0 || idx === network.mainPoints.length - 1;
    drawSurveyNode(pt, 'main', isEnd ? 100 : 50);
  });

  // Standalone nodes
  network.standalonePoints.forEach((pt) => {
    drawSurveyNode(pt, 'standalone', 90);
  });

  // 5. Smart collision-avoidant node labels (white crisp badge with dark text)
  if (showLabels && labelCandidates.length > 0) {
    // Deduplicate same-coordinate node labels (e.g. branch anchor matching main node)
    const deduped = new Map<string, LabelCandidate>();
    for (const c of labelCandidates) {
      const key = `${Math.round(c.cx)}_${Math.round(c.cy)}`;
      const prev = deduped.get(key);
      if (!prev || c.priority > prev.priority) deduped.set(key, c);
    }

    const sorted = Array.from(deduped.values()).sort((a, b) => b.priority - a.priority);
    const placedBoxes: { x1: number; y1: number; x2: number; y2: number }[] = [];

    // Reserve corners for North arrow / scale bar / attribution
    placedBoxes.push(
      { x1: x, y1: y, x2: x + 190, y2: y + 48 },
      { x1: x, y1: y + h - 54, x2: x + 230, y2: y + h },
      { x1: x + w - 210, y1: y + h - 38, x2: x + w, y2: y + h }
    );

    const overlaps = (b: { x1: number; y1: number; x2: number; y2: number }) => {
      if (b.x1 < x + 6 || b.x2 > x + w - 6 || b.y1 < y + 6 || b.y2 > y + h - 6) return true;
      for (const p of placedBoxes) {
        if (!(b.x2 < p.x1 - 3 || b.x1 > p.x2 + 3 || b.y2 < p.y1 - 3 || b.y1 > p.y2 + 3)) {
          return true;
        }
      }
      return false;
    };

    ctx.font = `bold 13px ${FONT_MONO}`;
    for (const cand of sorted) {
      const textW = ctx.measureText(cand.name).width;
      const boxW = textW + 10;
      const boxH = 20;
      const r = cand.radius;

      const positions = [
        { bx: cand.cx - boxW / 2, by: cand.cy - r - boxH - 4 }, // top
        { bx: cand.cx - boxW / 2, by: cand.cy + r + 5 }, // bottom
        { bx: cand.cx + r + 6, by: cand.cy - boxH / 2 }, // right
        { bx: cand.cx - r - boxW - 6, by: cand.cy - boxH / 2 }, // left
        { bx: cand.cx + r + 4, by: cand.cy - r - boxH - 2 }, // top-right
        { bx: cand.cx - r - boxW - 4, by: cand.cy + r + 3 }, // bottom-left
      ];

      let chosen: { bx: number; by: number } | null = null;
      for (const pos of positions) {
        const box = { x1: pos.bx, y1: pos.by, x2: pos.bx + boxW, y2: pos.by + boxH };
        if (!overlaps(box)) {
          chosen = pos;
          placedBoxes.push(box);
          break;
        }
      }

      if (!chosen) continue;

      roundRectPath(ctx, chosen.bx, chosen.by, boxW, boxH, 5);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.22)';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = cand.accentColor;
      ctx.font = `bold 13px ${FONT_MONO}`;
      ctx.textAlign = 'center';
      ctx.fillText(cand.name, chosen.bx + boxW / 2, chosen.by + 14.5);
    }
  }

  // 6. Cartographic Overlays: North Arrow, Graphic Scale Bar, OSM Attribution
  // North arrow badge (top-left)
  roundRectPath(ctx, x + 12, y + 12, 162, 30, 7);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.fill();
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = '#0284C7';
  ctx.font = `bold 14px ${FONT_MONO}`;
  ctx.textAlign = 'left';
  ctx.fillText('▲ B · VN-2000', x + 22, y + 32);

  // Graphic Scale bar (bottom-left)
  const centerLat = (minLat + maxLat) / 2;
  const metersPerPx = (156543.03392 * Math.cos((centerLat * Math.PI) / 180)) / Math.pow(2, zoom);
  const scaleMeters = pickNiceScaleMeters(metersPerPx * 150);
  const scalePx = Math.max(40, Math.round(scaleMeters / metersPerPx));
  const scaleLabel = scaleMeters >= 1000 ? `${scaleMeters / 1000} km` : `${scaleMeters} m`;

  roundRectPath(ctx, x + 12, y + h - 44, scalePx + 28, 32, 7);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.fill();
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(x + 26, y + h - 22);
  ctx.lineTo(x + 26, y + h - 18);
  ctx.lineTo(x + 26 + scalePx, y + h - 18);
  ctx.lineTo(x + 26 + scalePx, y + h - 22);
  ctx.stroke();

  ctx.fillStyle = '#0F172A';
  ctx.font = `bold 12px ${FONT_MONO}`;
  ctx.textAlign = 'center';
  ctx.fillText(scaleLabel, x + 26 + scalePx / 2, y + h - 26);

  // Attribution badge (bottom-right)
  const attrText =
    tileStatus === 'grid'
      ? 'Lưới tọa độ kỹ thuật'
      : tileStatus === 'offline-fallback'
        ? 'Nền kỹ thuật (Ngoại tuyến)'
        : '© OpenStreetMap contributors';
  ctx.font = `11.5px ${FONT_SANS}`;
  const attrW = ctx.measureText(attrText).width + 18;
  roundRectPath(ctx, x + w - attrW - 10, y + h - 30, attrW, 22, 5);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
  ctx.fill();
  ctx.fillStyle = '#334155';
  ctx.textAlign = 'right';
  ctx.fillText(attrText, x + w - 19, y + h - 15);

  ctx.restore();

  // Outer frame border
  ctx.strokeStyle = '#94A3B8';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x, y, w, h);

  return tileStatus;
}

function drawMapLegendBar(
  ctx: CanvasRenderingContext2D,
  network: ClassifiedReportNetwork,
  x: number,
  y: number,
  w: number,
  routeColor: string,
  showPipesOnMap: boolean
) {
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(x, y, w, 38);
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1;
  ctx.strokeRect(x, y, w, 38);

  let cx = x + 14;
  const cy = y + 19;
  const maxX = x + w - 12;
  ctx.font = `600 12.5px ${FONT_SANS}`;
  ctx.textAlign = 'left';

  const drawLineItem = (color: string, label: string, dash?: number[]) => {
    const textW = ctx.measureText(label).width;
    if (cx + 28 + textW > maxX) return false;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = dash ? 3 : 4;
    if (dash) ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + 22, cy);
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = '#0F172A';
    ctx.fillText(label, cx + 28, cy + 4.5);
    cx += 28 + textW + 18;
    return true;
  };

  // Tuyến chính
  drawLineItem(routeColor, `Tuyến chính (${network.mainPoints.length})`);

  // Từng tuyến nhánh với màu riêng biệt (hiển thị tối đa 4 nhánh trên thanh chú giải)
  const maxShownBranches = 4;
  const shownBranches = network.branches.slice(0, maxShownBranches);
  shownBranches.forEach((br) => {
    drawLineItem(br.color, br.name);
  });
  if (network.branches.length > maxShownBranches) {
    const extraLabel = `+${network.branches.length - maxShownBranches} nhánh`;
    if (cx + ctx.measureText(extraLabel).width < maxX) {
      ctx.fillStyle = '#475569';
      ctx.fillText(extraLabel, cx, cy + 4.5);
      cx += ctx.measureText(extraLabel).width + 16;
    }
  }

  // Cọc độc lập
  if (network.standalonePoints.length > 0) {
    const stText = `Cọc độc lập (${network.standalonePoints.length})`;
    const textW = ctx.measureText(stText).width;
    if (cx + 20 + textW <= maxX) {
      drawNodeShapeCanvas(ctx, 'diamond', cx + 7, cy, 6, '#7C3AED', '#FFFFFF', 1.8);
      ctx.fillStyle = '#0F172A';
      ctx.fillText(stText, cx + 19, cy + 4.5);
      cx += 19 + textW + 18;
    }
  }

  // Đường ống nối (if shown on map)
  if (showPipesOnMap && network.resolvedLinks.length > 0) {
    drawLineItem('#0D9488', `Ống (${network.resolvedLinks.length})`, [6, 4]);
  }
}

interface UsedDiameterLegendEntry {
  diameter: string;
  color: string;
  aci: number | null;
  lengthMeters: number;
  count: number;
}

function collectUsedDiametersForLegend(pipes: ReportPipeRow[]): UsedDiameterLegendEntry[] {
  const byDiam = new Map<string, { lengthMeters: number; count: number }>();
  for (const p of pipes) {
    const d = p.diameter?.trim();
    if (!d) continue;
    const prev = byDiam.get(d) || { lengthMeters: 0, count: 0 };
    prev.lengthMeters += p.lengthMeters;
    prev.count += 1;
    byDiam.set(d, prev);
  }
  const metaOrder = new Map<string, number>();
  PIPE_DIAMETER_META_LIST.forEach((m, idx) => metaOrder.set(m.diameter, idx));

  return Array.from(byDiam.entries())
    .sort(([a], [b]) => {
      const ia = metaOrder.get(a) ?? 9999;
      const ib = metaOrder.get(b) ?? 9999;
      if (ia !== ib) return ia - ib;
      return a.localeCompare(b);
    })
    .map(([diameter, stats]) => ({
      diameter,
      color: getPipeDiameterColor(diameter) || '#0D9488',
      aci: getPipeDiameterAci(diameter) ?? null,
      lengthMeters: stats.lengthMeters,
      count: stats.count,
    }));
}

function drawDiameterAciLegendBox(
  ctx: CanvasRenderingContext2D,
  entries: UsedDiameterLegendEntry[],
  x: number,
  y: number,
  w: number,
  compactSingleRow = false
): number {
  if (entries.length === 0) return 0;

  ctx.save();
  ctx.font = `600 12px ${FONT_MONO}`;

  // Pre-layout items into rows
  const padX = 12;
  const labelTitle = compactSingleRow ? 'Màu đường kính (ACI):' : 'Chú giải màu đường kính ống (AutoCAD ACI):';
  const titleW = ctx.measureText(labelTitle).width + 12;
  const rows: { entry: UsedDiameterLegendEntry; text: string; itemW: number }[][] = [[]];
  let curX = padX + (compactSingleRow ? titleW : 0);

  for (const entry of entries) {
    const text = compactSingleRow
      ? `${entry.diameter}${entry.aci !== null ? ` (ACI ${entry.aci})` : ''}`
      : `${entry.diameter}${entry.aci !== null ? ` · ACI ${entry.aci}` : ''} (${entry.lengthMeters.toFixed(0)}m)`;
    const itemW = 20 + ctx.measureText(text).width + 16;
    if (curX + itemW > w - padX && rows[rows.length - 1].length > 0) {
      if (compactSingleRow) break;
      rows.push([]);
      curX = padX;
    }
    rows[rows.length - 1].push({ entry, text, itemW });
    curX += itemW;
  }

  const boxH = compactSingleRow ? 32 : 28 + rows.length * 26 + 8;
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(x, y, w, boxH);
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1;
  ctx.strokeRect(x, y, w, boxH);

  ctx.textAlign = 'left';
  if (compactSingleRow) {
    const cy = y + 16;
    ctx.fillStyle = '#475569';
    ctx.font = `bold 11.5px ${FONT_SANS}`;
    ctx.fillText(labelTitle, x + padX, cy + 4);
    let ix = x + padX + titleW;
    ctx.font = `600 12px ${FONT_MONO}`;
    for (const item of rows[0]) {
      ctx.fillStyle = item.entry.color;
      ctx.fillRect(ix, cy - 5, 14, 10);
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.25)';
      ctx.lineWidth = 0.8;
      ctx.strokeRect(ix, cy - 5, 14, 10);
      ctx.fillStyle = '#0F172A';
      ctx.fillText(item.text, ix + 19, cy + 4);
      ix += item.itemW;
    }
  } else {
    ctx.fillStyle = '#334155';
    ctx.font = `bold 13px ${FONT_SANS}`;
    ctx.fillText(labelTitle, x + padX, y + 20);
    ctx.font = `600 12px ${FONT_MONO}`;
    rows.forEach((rowItems, rIdx) => {
      const cy = y + 40 + rIdx * 26;
      let ix = x + padX;
      for (const item of rowItems) {
        ctx.fillStyle = item.entry.color;
        ctx.fillRect(ix, cy - 6, 14, 11);
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.25)';
        ctx.lineWidth = 0.8;
        ctx.strokeRect(ix, cy - 6, 14, 11);
        ctx.fillStyle = '#0F172A';
        ctx.fillText(item.text, ix + 19, cy + 4);
        ix += item.itemW;
      }
    });
  }

  ctx.restore();
  return boxH;
}

function drawElevationChart(
  ctx: CanvasRenderingContext2D,
  mainPoints: SurveyPoint[],
  x: number,
  y: number,
  w: number,
  h: number
) {
  const profile = computeElevationProfile(mainPoints);
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(x, y, w, h);

  if (!profile) {
    ctx.fillStyle = '#94A3B8';
    ctx.font = `19px ${FONT_SANS}`;
    ctx.textAlign = 'center';
    ctx.fillText('Chưa đủ dữ liệu cao độ (cần ≥ 2 cọc trên tuyến chính) để vẽ trắc dọc', x + w / 2, y + h / 2);
    return;
  }

  const pL = 78;
  const pR = 32;
  const pT = 40;
  const pB = 46;
  const plotW = w - pL - pR;
  const plotH = h - pT - pB;

  const maxD = Math.max(1, profile.samples[profile.samples.length - 1].distance);
  const elSpan = Math.max(1, profile.maxElevation - profile.minElevation);
  const yMin = profile.minElevation - elSpan * 0.16;
  const yMax = profile.maxElevation + elSpan * 0.24;
  const ySpan = Math.max(0.5, yMax - yMin);
  const sx = (d: number) => x + pL + (d / maxD) * plotW;
  const sy = (e: number) => y + pT + (1 - (e - yMin) / ySpan) * plotH;

  ctx.strokeStyle = 'rgba(148,163,184,0.22)';
  ctx.lineWidth = 1;
  ctx.font = `13.5px ${FONT_MONO}`;
  ctx.fillStyle = '#CBD5E1';
  ctx.textAlign = 'right';
  for (const t of [0, 0.5, 1]) {
    const lvl = yMin + t * ySpan;
    const yy = sy(lvl);
    ctx.beginPath();
    ctx.moveTo(x + pL, yy);
    ctx.lineTo(x + w - pR, yy);
    ctx.stroke();
    ctx.fillText(`${lvl.toFixed(1)}m`, x + pL - 8, yy + 5);
  }

  // Elevation area gradient
  ctx.beginPath();
  profile.samples.forEach((s, idx) => {
    if (idx === 0) ctx.moveTo(sx(s.distance), sy(s.elevation));
    else ctx.lineTo(sx(s.distance), sy(s.elevation));
  });
  ctx.lineTo(sx(profile.samples[profile.samples.length - 1].distance), y + h - pB);
  ctx.lineTo(sx(profile.samples[0].distance), y + h - pB);
  ctx.closePath();
  const grad = ctx.createLinearGradient(0, y + pT, 0, y + h - pB);
  grad.addColorStop(0, 'rgba(56, 189, 248, 0.25)');
  grad.addColorStop(1, 'rgba(56, 189, 248, 0.02)');
  ctx.fillStyle = grad;
  ctx.fill();

  // Elevation line
  ctx.beginPath();
  profile.samples.forEach((s, idx) => {
    if (idx === 0) ctx.moveTo(sx(s.distance), sy(s.elevation));
    else ctx.lineTo(sx(s.distance), sy(s.elevation));
  });
  ctx.strokeStyle = '#38BDF8';
  ctx.lineWidth = 3.5;
  ctx.stroke();

  // Dots + anti-overlap labels
  const placedLabels: { x1: number; x2: number; y: number }[] = [];
  const orderedIndices = profile.samples
    .map((s, idx) => ({
      idx,
      prio:
        idx === 0 || idx === profile.samples.length - 1
          ? 100
          : s.role === 'peak' || s.role === 'valley'
            ? 85
            : 40,
    }))
    .sort((a, b) => b.prio - a.prio);

  profile.samples.forEach((s) => {
    const cx = sx(s.distance);
    const cy = sy(s.elevation);
    ctx.fillStyle = s.role === 'peak' ? '#06B6D4' : s.role === 'valley' ? '#F59E0B' : '#0284C7';
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  });

  ctx.font = `bold 12.5px ${FONT_MONO}`;
  ctx.textAlign = 'center';
  for (const { idx } of orderedIndices) {
    const s = profile.samples[idx];
    const cx = sx(s.distance);
    const cy = sy(s.elevation);
    const label =
      s.role === 'peak'
        ? `${s.point.name} (VXK)`
        : s.role === 'valley'
          ? `${s.point.name} (VXC)`
          : s.point.name;
    const tw = ctx.measureText(label).width + 10;
    const ly = s.role === 'valley' ? Math.min(y + h - pB - 4, cy + 20) : Math.max(y + 18, cy - 12);
    const lx1 = cx - tw / 2;
    const lx2 = cx + tw / 2;
    const collides = placedLabels.some(
      (b) => Math.abs(b.y - ly) < 16 && !(lx2 < b.x1 || lx1 > b.x2)
    );
    if (collides) continue;
    placedLabels.push({ x1: lx1, x2: lx2, y: ly });
    ctx.fillStyle = s.role === 'peak' ? '#67E8F9' : s.role === 'valley' ? '#FCD34D' : '#E2E8F0';
    ctx.fillText(label, cx, ly);
  }

  ctx.fillStyle = '#CBD5E1';
  ctx.font = `13.5px ${FONT_MONO}`;
  ctx.textAlign = 'left';
  ctx.fillText('0.0 m', x + pL, y + h - 14);
  ctx.textAlign = 'right';
  ctx.fillText(
    `${maxD.toFixed(1)} m  ·  Dốc max ${profile.maxSlopePercent.toFixed(1)}%`,
    x + w - pR,
    y + h - 14
  );
}

// === Reusable Paginated Table Builder ===

class PdfPageBuilder {
  pages: { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D }[] = [];
  cursorY = MARGIN;

  startNewPage() {
    const pg = createPageCanvas();
    this.pages.push(pg);
    this.cursorY = 74;
    return pg;
  }

  get current() {
    if (this.pages.length === 0) return this.startNewPage();
    return this.pages[this.pages.length - 1];
  }

  ensureSpace(neededHeight: number) {
    const maxY = PAGE_H - 74;
    if (this.cursorY + neededHeight > maxY) {
      this.startNewPage();
      return true;
    }
    return false;
  }

  drawSectionHeader(title: string, subtitle?: string, accentColor = '#0284C7') {
    const h = subtitle ? 58 : 38;
    this.ensureSpace(h + 90);
    const { ctx } = this.current;

    // Accent bar
    ctx.fillStyle = accentColor;
    ctx.fillRect(MARGIN, this.cursorY - 22, 6, subtitle ? 44 : 26);

    ctx.fillStyle = '#0F172A';
    ctx.font = `bold 21px ${FONT_SANS}`;
    ctx.textAlign = 'left';
    ctx.fillText(title, MARGIN + 16, this.cursorY);

    if (subtitle) {
      ctx.fillStyle = '#475569';
      ctx.font = `14.5px ${FONT_SANS}`;
      ctx.fillText(subtitle, MARGIN + 16, this.cursorY + 22);
      this.cursorY += 42;
    } else {
      this.cursorY += 18;
    }
  }

  drawSubHeader(title: string, badgeText: string, accentColor: string) {
    this.ensureSpace(120);
    const { ctx } = this.current;
    ctx.fillStyle = '#F1F5F9';
    ctx.fillRect(MARGIN, this.cursorY, CONTENT_W, 38);
    ctx.fillStyle = accentColor;
    ctx.fillRect(MARGIN, this.cursorY, 6, 38);

    ctx.fillStyle = '#0F172A';
    ctx.font = `bold 16.5px ${FONT_SANS}`;
    ctx.textAlign = 'left';
    ctx.fillText(title, MARGIN + 16, this.cursorY + 24);

    ctx.fillStyle = '#334155';
    ctx.font = `bold 14px ${FONT_MONO}`;
    ctx.textAlign = 'right';
    ctx.fillText(badgeText, MARGIN + CONTENT_W - 14, this.cursorY + 24);
    this.cursorY += 44;
  }

  drawTable<T>(
    columns: {
      label: string;
      xOffset: number;
      align?: 'left' | 'right';
      font?: 'sans' | 'mono' | 'mono-bold';
      color?: string;
      render: (row: T, index: number) => string;
    }[],
    rows: T[],
    emptyMessage: string
  ) {
    if (rows.length === 0) {
      this.ensureSpace(48);
      const { ctx } = this.current;
      ctx.fillStyle = '#F8FAFC';
      ctx.fillRect(MARGIN, this.cursorY, CONTENT_W, 42);
      ctx.strokeStyle = '#E2E8F0';
      ctx.strokeRect(MARGIN, this.cursorY, CONTENT_W, 42);
      ctx.fillStyle = '#64748B';
      ctx.font = `14.5px ${FONT_SANS}`;
      ctx.textAlign = 'left';
      ctx.fillText(emptyMessage, MARGIN + 16, this.cursorY + 26);
      this.cursorY += 56;
      return;
    }

    const headerH = 40;
    const rowH = 38;

    const drawHeaderRow = () => {
      const { ctx } = this.current;
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(MARGIN, this.cursorY, CONTENT_W, headerH);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `bold 13.5px ${FONT_SANS}`;
      for (const col of columns) {
        ctx.textAlign = col.align || 'left';
        ctx.fillText(col.label, MARGIN + col.xOffset, this.cursorY + 25);
      }
      this.cursorY += headerH;
    };

    this.ensureSpace(headerH + rowH);
    drawHeaderRow();

    rows.forEach((row, idx) => {
      if (this.ensureSpace(rowH)) {
        drawHeaderRow();
      }
      const { ctx } = this.current;
      ctx.fillStyle = idx % 2 === 0 ? '#FFFFFF' : '#F8FAFC';
      ctx.fillRect(MARGIN, this.cursorY, CONTENT_W, rowH);
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1;
      ctx.strokeRect(MARGIN, this.cursorY, CONTENT_W, rowH);

      for (const col of columns) {
        ctx.textAlign = col.align || 'left';
        ctx.fillStyle = col.color || '#0F172A';
        if (col.font === 'mono-bold') ctx.font = `bold 13.5px ${FONT_MONO}`;
        else if (col.font === 'mono') ctx.font = `13px ${FONT_MONO}`;
        else ctx.font = `13.5px ${FONT_SANS}`;
        ctx.fillText(col.render(row, idx), MARGIN + col.xOffset, this.cursorY + 24);
      }
      this.cursorY += rowH;
    });

    this.cursorY += 22;
  }
}

/**
 * Dựng toàn bộ các trang A4 của báo cáo PDF (hỗ trợ xem trước trước khi xuất file).
 */
export async function buildProjectPdfReport(
  project: SurveyProject,
  photos: GeoPhoto[],
  options: PdfReportOptions = {}
): Promise<BuiltPdfReport> {
  const {
    routeColor = '#0284C7',
    mapStyle = 'osm',
    showLabels = true,
    showPipesOnMap = false,
    connectUnlinkedMain = true,
    customMainEndpoints = null,
    branchNameOverrides = {},
    customSurfaces = [],
    onProgress,
  } = options;

  const province = getProvinceById(project.provinceId);
  const effMeridian = getEffectiveCentralMeridian(province.centralMeridian, project.zone);
  const network = classifyProjectForReport(project, connectUnlinkedMain, {
    customMainEndpoints,
    branchNameOverrides,
  });
  const usedDiameters = collectUsedDiametersForLegend(network.pipes);
  const netQty = computeNetworkQuantitySummary(
    project.points,
    project.branches || [],
    project.pipeLinks || [],
    project.standalonePoints || [],
    Boolean(project.unifiedGraph)
  );
  const totalBranchLen = network.branches.reduce((s, b) => s + b.totalLength, 0);
  const totalPipeLen = network.pipes.reduce((s, p) => s + p.lengthMeters, 0);
  const totalRouteLen = network.mainLength + totalBranchLen;

  const builder = new PdfPageBuilder();

  // =========================================================================
  // PAGE 1: Banner + KPIs + 1. Mặt bằng OSM + 2. Trắc dọc cao độ (Tuyến chính)
  // =========================================================================
  onProgress?.('Đang tải nền bản đồ đường phố OSM...');
  const p1 = builder.startNewPage();
  const c1 = p1.ctx;

  // Title banner
  c1.fillStyle = '#0F172A';
  c1.fillRect(MARGIN, 52, CONTENT_W, 124);
  c1.fillStyle = '#38BDF8';
  c1.font = `bold 18px ${FONT_MONO}`;
  c1.textAlign = 'left';
  c1.fillText('BÁO CÁO KHẢO SÁT MẶT BẰNG & HƯỚNG TUYẾN CẤP NƯỚC', MARGIN + 26, 92);
  c1.fillStyle = '#FFFFFF';
  c1.font = `bold 30px ${FONT_SANS}`;
  c1.fillText(project.name.slice(0, 52), MARGIN + 26, 134);
  c1.fillStyle = '#CBD5E1';
  c1.font = `16px ${FONT_SANS}`;
  c1.fillText(
    `Hệ VN-2000: ${province.name} (${formatMeridianLabel(effMeridian)} / múi ${project.zone}°)  ·  Ngày xuất: ${new Date().toLocaleDateString('vi-VN')}`,
    MARGIN + 26,
    162
  );

  // KPI strip
  const mainIdSetForKpi = new Set(network.mainPoints.map((p) => p.id));
  const uniqueBranchPointIds = new Set<string>();
  network.branches.forEach((b) =>
    b.points.forEach((pt) => {
      if (!mainIdSetForKpi.has(pt.id)) uniqueBranchPointIds.add(pt.id);
    })
  );
  const kpis = [
    {
      label: 'Tuyến chính / Nhánh',
      val: `${formatDistance(network.mainLength)} / ${network.branches.length} nhánh`,
    },
    {
      label: 'Số cọc (Chính·Nhánh·ĐL)',
      val: `${network.mainPoints.length} · ${uniqueBranchPointIds.size} · ${network.standalonePoints.length}`,
    },
    {
      label: 'Đường ống đã lập',
      val: network.pipes.length > 0 ? `${formatDistance(totalPipeLen)} (${network.pipes.length})` : 'Chưa vẽ ống',
    },
    {
      label: 'Ảnh hiện trường',
      val: `${photos.length} ảnh`,
    },
  ];
  const kw = (CONTENT_W - 36) / 4;
  kpis.forEach((k, idx) => {
    const kx = MARGIN + idx * (kw + 12);
    c1.fillStyle = '#F1F5F9';
    c1.fillRect(kx, 194, kw, 80);
    c1.strokeStyle = '#E2E8F0';
    c1.strokeRect(kx, 194, kw, 80);
    c1.fillStyle = '#475569';
    c1.font = `13.5px ${FONT_SANS}`;
    c1.textAlign = 'left';
    c1.fillText(k.label, kx + 14, 220);
    c1.fillStyle = '#0F172A';
    c1.font = `bold 20px ${FONT_MONO}`;
    c1.fillText(k.val, kx + 14, 256);
  });

  // 1. OSM Route Plan Map
  c1.fillStyle = '#0284C7';
  c1.fillRect(MARGIN, 294, 6, 26);
  c1.fillStyle = '#0F172A';
  c1.font = `bold 21px ${FONT_SANS}`;
  c1.textAlign = 'left';
  c1.fillText('1. Mặt bằng hướng tuyến trên nền bản đồ đường phố OSM', MARGIN + 16, 315);

  const mapTileStatus = await drawOsmRouteMap(c1, network, MARGIN, 330, CONTENT_W, 740, {
    routeColor,
    mapStyle,
    showLabels,
    showPipesOnMap,
  });

  // Legend bar directly under map
  drawMapLegendBar(c1, network, MARGIN, 1074, CONTENT_W, routeColor, showPipesOnMap);
  let extraLegendOffset = 0;
  if (showPipesOnMap && usedDiameters.length > 0) {
    extraLegendOffset = drawDiameterAciLegendBox(c1, usedDiameters, MARGIN, 1114, CONTENT_W, true) + 4;
  }

  // 2. Elevation Profile (Main Route)
  const elevHeaderY = 1136 + extraLegendOffset;
  c1.fillStyle = '#0284C7';
  c1.fillRect(MARGIN, elevHeaderY, 6, 26);
  c1.fillStyle = '#0F172A';
  c1.font = `bold 21px ${FONT_SANS}`;
  c1.textAlign = 'left';
  c1.fillText('2. Biểu đồ trắc dọc cao độ (Tuyến chính)', MARGIN + 16, elevHeaderY + 21);
  drawElevationChart(c1, network.mainPoints, MARGIN, elevHeaderY + 36, CONTENT_W, 470 - extraLegendOffset);

  // Quick summary note at bottom of Page 1
  c1.fillStyle = '#475569';
  c1.font = `14px ${FONT_SANS}`;
  c1.textAlign = 'left';
  c1.fillText(
    `Tổng chiều dài hướng tuyến: ${formatDistance(totalRouteLen)}  ·  Tuyến chính: ${network.mainPoints.length} cọc  ·  Tuyến nhánh: ${network.branches.length} nhánh  ·  Cọc độc lập: ${network.standalonePoints.length} cọc  ·  Đoạn ống: ${network.pipes.length}`,
    MARGIN,
    1674
  );

  // =========================================================================
  // PAGE 2+: Dedicated Sections for Tuyến chính, Tuyến nhánh, Cọc độc lập, Đường ống
  // =========================================================================
  onProgress?.('Đang dựng bảng tuyến chính, tuyến nhánh, cọc độc lập & đường ống...');
  builder.startNewPage();

  const pdfNodeTypes = loadNodeTypes();
  let sectionNum = 3;

  // --- SECTION 3: TUYẾN CHÍNH ---
  const mainStats = computeRouteStats(network.mainPoints);
  builder.drawSectionHeader(
    `${sectionNum}. Chi tiết Tuyến chính`,
    `${network.mainPoints.length} cọc nối liền  ·  Tổng chiều dài hướng tuyến chính: ${formatDistance(network.mainLength)}`,
    routeColor
  );
  sectionNum += 1;

  builder.drawTable(
    [
      { label: 'STT', xOffset: 10, font: 'mono', render: (_pt, i) => String(i + 1) },
      { label: 'Tên cọc', xOffset: 65, font: 'mono-bold', render: (pt) => pt.name },
      {
        label: 'Loại nút',
        xOffset: 175,
        render: (pt) => getNodeMeta(pt.nodeType, pdfNodeTypes).shortLabel,
      },
      {
        label: 'Lý trình',
        xOffset: 315,
        font: 'mono',
        render: (pt) => mainStats.perPoint.get(pt.id)?.stationLabel || 'Km0+000.0',
      },
      {
        label: 'Đoạn (m)',
        xOffset: 505,
        align: 'right',
        font: 'mono',
        color: '#0369A1',
        render: (pt) => {
          const seg = mainStats.perPoint.get(pt.id)?.segmentLength ?? 0;
          return seg > 0 ? seg.toFixed(1) : '—';
        },
      },
      {
        label: 'X (VN-2000 Bắc)',
        xOffset: 530,
        font: 'mono',
        render: (pt) => formatCoordVN(pt.northing, 2),
      },
      {
        label: 'Y (VN-2000 Đông)',
        xOffset: 710,
        font: 'mono',
        render: (pt) => formatCoordVN(pt.easting, 2),
      },
      {
        label: 'Cao độ',
        xOffset: 880,
        font: 'mono',
        render: (pt) => (typeof pt.elevation === 'number' ? `${pt.elevation.toFixed(1)}m` : '—'),
      },
      {
        label: 'Ghi chú',
        xOffset: 960,
        color: '#475569',
        render: (pt) => (pt.note ? pt.note.slice(0, 20) : '—'),
      },
    ],
    network.mainPoints,
    'Chưa có cọc nào thuộc tuyến chính.'
  );

  // --- SECTION 4: CÁC TUYẾN NHÁNH (Trình bày riêng từng nhánh) ---
  if (network.branches.length > 0) {
    builder.drawSectionHeader(
      `${sectionNum}. Chi tiết các Tuyến nhánh (${network.branches.length} nhánh)`,
      `Tổng chiều dài các tuyến nhánh: ${formatDistance(totalBranchLen)}`,
      '#F97316'
    );
    const branchSecNum = sectionNum;
    sectionNum += 1;

    network.branches.forEach((br, brIdx) => {
      const bStats = computeRouteStats(br.points);
      builder.drawSubHeader(
        `${branchSecNum}.${brIdx + 1}. ${br.name}`,
        `${br.points.length} cọc  ·  ${formatDistance(br.totalLength)}`,
        br.color
      );
      builder.drawTable(
        [
          { label: 'STT', xOffset: 10, font: 'mono', render: (_pt, i) => String(i + 1) },
          { label: 'Tên cọc', xOffset: 65, font: 'mono-bold', render: (pt) => pt.name },
          {
            label: 'Loại nút',
            xOffset: 175,
            render: (pt) => getNodeMeta(pt.nodeType, pdfNodeTypes).shortLabel,
          },
          {
            label: 'Lý trình',
            xOffset: 315,
            font: 'mono',
            render: (pt) => bStats.perPoint.get(pt.id)?.stationLabel || 'Km0+000.0',
          },
          {
            label: 'Đoạn (m)',
            xOffset: 505,
            align: 'right',
            font: 'mono',
            color: '#C2410C',
            render: (pt) => {
              const seg = bStats.perPoint.get(pt.id)?.segmentLength ?? 0;
              return seg > 0 ? seg.toFixed(1) : '—';
            },
          },
          {
            label: 'X (VN-2000 Bắc)',
            xOffset: 530,
            font: 'mono',
            render: (pt) => formatCoordVN(pt.northing, 2),
          },
          {
            label: 'Y (VN-2000 Đông)',
            xOffset: 710,
            font: 'mono',
            render: (pt) => formatCoordVN(pt.easting, 2),
          },
          {
            label: 'Cao độ',
            xOffset: 880,
            font: 'mono',
            render: (pt) => (typeof pt.elevation === 'number' ? `${pt.elevation.toFixed(1)}m` : '—'),
          },
          {
            label: 'Ghi chú',
            xOffset: 960,
            color: '#475569',
            render: (pt) => (pt.note ? pt.note.slice(0, 20) : '—'),
          },
        ],
        br.points,
        'Nhánh chưa có cọc.'
      );
    });
  }

  // --- SECTION 5: CÁC CỌC ĐỘC LẬP (Trình bày riêng) ---
  if (network.standalonePoints.length > 0) {
    builder.drawSectionHeader(
      `${sectionNum}. Danh sách các Cọc độc lập`,
      `${network.standalonePoints.length} cọc rời không nối tuyến`,
      '#7C3AED'
    );
    sectionNum += 1;

    builder.drawTable(
      [
        { label: 'STT', xOffset: 10, font: 'mono', render: (_pt, i) => String(i + 1) },
        { label: 'Tên cọc', xOffset: 70, font: 'mono-bold', color: '#5B21B6', render: (pt) => pt.name },
        {
          label: 'Loại đối tượng',
          xOffset: 200,
          render: (pt) => getNodeMeta(pt.nodeType, pdfNodeTypes).label,
        },
        {
          label: 'X (VN-2000 Bắc)',
          xOffset: 430,
          font: 'mono',
          render: (pt) => formatCoordVN(pt.northing, 2),
        },
        {
          label: 'Y (VN-2000 Đông)',
          xOffset: 625,
          font: 'mono',
          render: (pt) => formatCoordVN(pt.easting, 2),
        },
        {
          label: 'Cao độ',
          xOffset: 815,
          font: 'mono',
          render: (pt) => (typeof pt.elevation === 'number' ? `${pt.elevation.toFixed(1)}m` : '—'),
        },
        {
          label: 'Ghi chú',
          xOffset: 915,
          color: '#475569',
          render: (pt) => (pt.note ? pt.note.slice(0, 24) : '—'),
        },
      ],
      network.standalonePoints,
      'Không có cọc độc lập.'
    );
  }

  // --- SECTION 6: ĐƯỜNG ỐNG & TỔNG HỢP KHỐI LƯỢNG (Trình bày riêng biệt) ---
  builder.drawSectionHeader(
    `${sectionNum}. Danh mục Đường ống & Khối lượng ống`,
    network.pipes.length > 0
      ? `${network.pipes.length} đoạn ống  ·  Tổng chiều dài ống: ${formatDistance(totalPipeLen)}`
      : 'Chưa có đoạn ống nào được vẽ nối (mặt bằng đang nối trực tiếp các cọc trên tuyến)',
    '#0D9488'
  );
  const pipeSecNum = sectionNum;
  sectionNum += 1;

  // Compact used-diameter ACI color legend right inside the Pipe section
  if (usedDiameters.length > 0) {
    const estRows = Math.max(1, Math.ceil(usedDiameters.length / 5));
    const estH = 28 + estRows * 26 + 14;
    builder.ensureSpace(estH);
    const drawnH = drawDiameterAciLegendBox(
      builder.current.ctx,
      usedDiameters,
      MARGIN,
      builder.cursorY,
      CONTENT_W,
      false
    );
    builder.cursorY += drawnH + 14;
  }

  // 6.1 Summary by Pipe Spec & Surface
  if (netQty.byCombo.length > 0) {
    builder.drawSubHeader(
      `${pipeSecNum}.1. Tổng hợp khối lượng theo quy cách ống & lớp phủ hạ tầng`,
      `${formatDistance(netQty.totalLength)}`,
      '#0D9488'
    );
    builder.drawTable(
      [
        {
          label: 'Đường kính / Vật liệu',
          xOffset: 14,
          font: 'mono-bold',
          render: (row) => [row.diameter, row.material].filter(Boolean).join(' ') || 'Chưa chọn quy cách',
        },
        {
          label: 'Lớp phủ hạ tầng',
          xOffset: 380,
          render: (row) => resolveSurfaceLabel(row.surface, customSurfaces) || '—',
        },
        {
          label: 'Số đoạn',
          xOffset: 790,
          align: 'right',
          font: 'mono',
          render: (row) => String(row.segmentCount),
        },
        {
          label: 'Đào rãnh (m³)',
          xOffset: 955,
          align: 'right',
          font: 'mono',
          color: '#475569',
          render: (row) => row.excavationVolumeM3.toFixed(1),
        },
        {
          label: 'Chiều dài (m)',
          xOffset: CONTENT_W - 14,
          align: 'right',
          font: 'mono-bold',
          color: '#0F766E',
          render: (row) => row.lengthMeters.toFixed(1),
        },
      ],
      netQty.byCombo,
      'Chưa có khối lượng ống.'
    );
  }

  // 6.2 Detailed Pipe Schedule
  builder.drawSubHeader(
    `${pipeSecNum}.2. Bảng chi tiết từng đoạn ống`,
    `${network.pipes.length} đoạn ống`,
    '#0D9488'
  );
  builder.drawTable(
    [
      { label: 'STT', xOffset: 10, font: 'mono', render: (_p, i) => String(i + 1) },
      { label: 'Thuộc tuyến', xOffset: 58, render: (p) => p.groupLabel.slice(0, 14) },
      {
        label: 'Đoạn nối (Từ → Đến)',
        xOffset: 200,
        font: 'mono-bold',
        render: (p) => `${p.fromName} → ${p.toName}`.slice(0, 19),
      },
      {
        label: 'Dài (m)',
        xOffset: 475,
        align: 'right',
        font: 'mono-bold',
        color: '#0F766E',
        render: (p) => p.lengthMeters.toFixed(1),
      },
      {
        label: 'Uốn',
        xOffset: 530,
        align: 'right',
        font: 'mono',
        render: (p) => (p.bendCount > 0 ? `${p.bendCount}` : '—'),
      },
      {
        label: 'Đường kính',
        xOffset: 560,
        font: 'mono',
        render: (p) => p.diameter || '—',
      },
      {
        label: 'Vật liệu',
        xOffset: 675,
        render: (p) => p.material || '—',
      },
      {
        label: 'Lớp phủ',
        xOffset: 785,
        render: (p) => (resolveSurfaceLabel(p.surface, customSurfaces) || '—').slice(0, 20),
      },
      {
        label: 'Độ sâu',
        xOffset: CONTENT_W - 12,
        align: 'right',
        font: 'mono',
        render: (p) => (typeof p.burialDepth === 'number' ? `${p.burialDepth.toFixed(1)}m` : '—'),
      },
    ],
    network.pipes,
    'Chưa có đoạn ống nào được vẽ trong dự án này.'
  );

  // =========================================================================
  // PHOTO APPENDIX (4 watermarked photos per page)
  // =========================================================================
  if (photos.length > 0) {
    onProgress?.(`Đang ghép ${photos.length} ảnh hiện trường...`);
    const PHOTOS_PER_PAGE = 4;
    for (let start = 0; start < photos.length; start += PHOTOS_PER_PAGE) {
      const slice = photos.slice(start, start + PHOTOS_PER_PAGE);
      const pg = builder.startNewPage();
      const ctx = pg.ctx;

      ctx.fillStyle = '#0284C7';
      ctx.fillRect(MARGIN, 64, 6, 26);
      ctx.fillStyle = '#0F172A';
      ctx.font = `bold 21px ${FONT_SANS}`;
      ctx.textAlign = 'left';
      ctx.fillText(
        `${sectionNum}. Phụ lục ảnh hiện trường (${start + 1}–${start + slice.length} / ${photos.length} ảnh)`,
        MARGIN + 16,
        85
      );

      const cellW = (CONTENT_W - 26) / 2;
      const cellH = 720;

      for (let i = 0; i < slice.length; i++) {
        const ph = slice[i];
        const col = i % 2;
        const row = Math.floor(i / 2);
        const cx = MARGIN + col * (cellW + 26);
        const cy = 116 + row * (cellH + 26);

        ctx.fillStyle = '#F8FAFC';
        ctx.fillRect(cx, cy, cellW, cellH);
        ctx.strokeStyle = '#CBD5E1';
        ctx.lineWidth = 1;
        ctx.strokeRect(cx, cy, cellW, cellH);

        const img = await loadImage(ph.dataUrl);
        if (img) {
          const maxImgW = cellW - 20;
          const maxImgH = cellH - 108;
          const sc = Math.min(maxImgW / img.width, maxImgH / img.height);
          const iw = img.width * sc;
          const ih = img.height * sc;
          ctx.drawImage(img, cx + (cellW - iw) / 2, cy + 12 + (maxImgH - ih) / 2, iw, ih);
        }

        ctx.fillStyle = '#0F172A';
        ctx.font = `bold 17px ${FONT_SANS}`;
        ctx.textAlign = 'left';
        ctx.fillText(`${ph.pointName} · ${ph.nodeLabel}`, cx + 14, cy + cellH - 62);
        ctx.fillStyle = '#475569';
        ctx.font = `13.5px ${FONT_MONO}`;
        ctx.fillText(
          `X ${formatCoordVN(ph.northing, 2)} · Y ${formatCoordVN(ph.easting, 2)}`,
          cx + 14,
          cy + cellH - 36
        );
        if (ph.note) {
          ctx.font = `13.5px ${FONT_SANS}`;
          ctx.fillText(ph.note.slice(0, 48), cx + 14, cy + cellH - 14);
        }
      }
    }
  }

  // Stamp page numbers across all pages
  const totalPages = builder.pages.length;
  builder.pages.forEach((pg, idx) => {
    drawFooter(pg.ctx, idx + 1, totalPages, project.name);
  });

  onProgress?.('Đang hoàn thiện bản xem trước...');
  const canvases = builder.pages.map((p) => p.canvas);
  const previewUrls = canvases.map((canvas) => canvas.toDataURL('image/jpeg', 0.88));

  return {
    pages: canvases,
    previewUrls,
    mapTileStatus,
    network,
  };
}

/**
 * Tải xuống file PDF từ danh sách trang đã dựng sẵn (không cần vẽ lại).
 */
export function downloadPdfFromCanvases(
  pages: HTMLCanvasElement[],
  projectName: string,
  precomputedUrls?: string[]
): void {
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  pages.forEach((canvas, idx) => {
    if (idx > 0) pdf.addPage();
    const imgData = precomputedUrls?.[idx] || canvas.toDataURL('image/jpeg', 0.88);
    pdf.addImage(imgData, 'JPEG', 0, 0, 210, 297);
  });
  const blob = pdf.output('blob');
  triggerDownload(blob, `${sanitizeFileName(projectName)}_BaoCao.pdf`);
}

/** Xuất trực tiếp báo cáo PDF trọn gói tiếng Việt */
export async function exportProjectPdfReport(
  project: SurveyProject,
  photos: GeoPhoto[],
  routeColor = '#0284C7',
  customSurfaces: SurfaceMeta[] = []
): Promise<void> {
  const built = await buildProjectPdfReport(project, photos, {
    routeColor,
    mapStyle: 'osm',
    showLabels: true,
    showPipesOnMap: false,
    connectUnlinkedMain: true,
    customSurfaces,
  });
  downloadPdfFromCanvases(built.pages, project.name, built.previewUrls);
}
