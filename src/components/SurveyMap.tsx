import L from 'leaflet';
import {
  Crosshair,
  Eye,
  EyeOff,
  FolderOpen,
  Layers,
  LocateFixed,
  Maximize2,
  Printer,
  Redo2,
  Settings,
  Smartphone,
  Star,
  Undo2,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import {
  BASEMAP_META_LIST,
  BasemapType,
  getPipeDiameterColor,
  MapBounds,
  NodeMeta,
  PipeBendVertex,
  ReferenceLayer,
  STANDALONE_ROUTE_ID,
  SurveyBranch,
  SurveyMode,
  SurveyPipeLink,
  SurveyPoint,
} from '../types/survey';
import { DEFAULT_WAYBACK_RELEASE_ID, getWaybackTileUrl } from '../data/waybackReleases';
import {
  computePipeLinkLength,
  formatDistance,
  getPipeLinkMidpoint,
  haversineDistance,
} from '../utils/geometry';
import { getMapboxAccessToken, isMapboxConfigured } from '../utils/mapQuota';
import { MapViewportCapture } from '../utils/mapViewportPrint';
import { TEMP_PIN_MARKER_HTML } from '../utils/coordinateParser';
import { getNodeMeta } from '../utils/nodeTypes';
import { buildLinkPipeKey, buildSegmentPipeKey } from '../utils/pipeMedia';
import { MAP_TOOL_BTN_ACTIVE, MAP_TOOL_BTN_IDLE, MapLockIcon } from './MapLockIcon';
import { renderNodeMarkerSvgString } from './NodeShapeIcon';

interface SurveyMapProps {
  points: SurveyPoint[]; // active route points
  mainPoints?: SurveyPoint[];
  branches?: SurveyBranch[];
  standalonePoints?: SurveyPoint[];
  activeRouteId?: 'main' | string;
  referenceLayers?: ReferenceLayer[];
  basemap: BasemapType;
  hideBasemap?: boolean;
  waybackReleaseId?: string;
  showWaybackLabels?: boolean;
  onChangeBasemap: (b: BasemapType) => void;
  mode: SurveyMode;
  center: [number, number];
  zoom?: number;
  userLocation: { lat: number; lon: number; accuracy: number } | null;
  selectedPointId: string | null;
  selectedSegmentPointId?: string | null;
  photoPointIds?: Set<string>;
  repositioningPoint?: SurveyPoint | null;
  viewOnly?: boolean;
  showPointLabels?: boolean;
  showPipeLabels?: boolean;
  routeColor?: string;
  nodeTypes?: NodeMeta[];
  showInfoBar?: boolean;
  projectsOpen?: boolean;
  settingsOpen?: boolean;
  isMapLocked?: boolean;
  onToggleInfoBar?: () => void;
  onOpenProjects?: () => void;
  onOpenSettings?: () => void;
  onToggleMapLock?: () => void;
  onCenterChange: (lat: number, lon: number) => void;
  onBoundsChange?: (bounds: MapBounds) => void;
  onSelectPoint: (point: SurveyPoint) => void;
  onSelectRoutePoint?: (routeId: 'main' | string, point: SurveyPoint) => void;
  onSelectSegment?: (routeId: 'main' | string, toPointId: string) => void;
  onLocateMe: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  fitTrigger: number;
  recenterTrigger: { lat: number; lon: number; zoom?: number; seq: number } | null;
  rulerActive?: boolean;
  rulerPoints?: { lat: number; lon: number }[];
  stakeoutTarget?: SurveyPoint | null;
  tempPin?: { lat: number; lon: number; label?: string } | null;
  onSelectTempPin?: () => void;
  insertHighlightSegment?: {
    from: SurveyPoint;
    to: SurveyPoint;
    waypoints?: PipeBendVertex[];
    splitWaypointIndex?: number;
  } | null;
  pipeLinks?: SurveyPipeLink[];
  selectedPipeLinkId?: string | null;
  pipeMediaCountByKey?: Record<string, number>;
  connectPipeActive?: boolean;
  connectFromPoint?: SurveyPoint | null;
  connectWaypoints?: PipeBendVertex[];
  editingBendsLinkId?: string | null;
  selectedBendIndex?: number | null;
  onSelectBendVertex?: (index: number) => void;
  unifiedGraph?: boolean;
  onSelectPipeLink?: (linkId: string) => void;
  onSelectReferencePoint?: (target: {
    lat: number;
    lon: number;
    label: string;
    layerName?: string;
  }) => void;
  onFallbackToFree?: (reason: string) => void;
  captureViewportRef?: React.MutableRefObject<(() => MapViewportCapture | null) | null>;
  onPrintViewport?: () => void;
  onToggleLandscape?: () => void;
  isMobileLandscape?: boolean;
  isLandscapeLocked?: boolean;
  showLandscapeButton?: boolean;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeCssColor(color: string | undefined, fallback = '#0EA5E9'): string {
  if (!color) return fallback;
  const trimmed = color.trim();
  if (/^#[0-9A-Fa-f]{3,8}$/.test(trimmed)) return trimmed;
  if (/^rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)$/.test(trimmed)) {
    return trimmed;
  }
  return fallback;
}

function makeMarkerIcon(
  pt: SurveyPoint,
  isLast: boolean,
  isSelected: boolean,
  isStandalone = false,
  hasPhoto = false,
  nodeTypes?: NodeMeta[]
): L.DivIcon {
  const meta = getNodeMeta(pt.nodeType, nodeTypes);
  const isSpecial = pt.nodeType !== 'normal';
  const size = isSelected ? 38 : isSpecial ? 32 : isStandalone ? 28 : 24;
  const bg = isStandalone && !isSpecial ? '#7C3AED' : meta.color;
  const ring = isSelected ? '#FACC15' : isStandalone ? '#F5F3FF' : isLast ? '#38BDF8' : '#FFFFFF';
  const ringW = isSelected ? 3.2 : 2.3;
  const shape = isStandalone && !isSpecial && meta.shape === 'circle' ? 'square' : meta.shape;
  const label = isSpecial ? meta.code : pt.name;
  const svg = renderNodeMarkerSvgString({
    shape,
    color: bg,
    strokeColor: ring,
    strokeWidth: ringW,
    size,
    label,
  });
  const photoDot = hasPhoto
    ? `<span style="position:absolute;top:-2px;right:-2px;width:8px;height:8px;border-radius:9999px;background:#10B981;border:1.5px solid #ffffff;box-shadow:0 1px 3px rgba(15,23,42,0.45);pointer-events:none;"></span>`
    : '';

  const html = `
    <div style="
      position:relative;
      width:${size}px;height:${size}px;
      display:flex;align-items:center;justify-content:center;
      transform:translate(-50%,-50%);
    ">${svg}${photoDot}</div>
  `;

  return L.divIcon({
    html,
    className: '',
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });
}

export const SurveyMap: React.FC<SurveyMapProps> = ({
  points,
  mainPoints,
  branches = [],
  standalonePoints = [],
  activeRouteId = 'main',
  referenceLayers = [],
  basemap,
  hideBasemap = false,
  waybackReleaseId = DEFAULT_WAYBACK_RELEASE_ID,
  showWaybackLabels = true,
  onChangeBasemap,
  mode,
  center,
  zoom = 17,
  userLocation,
  selectedPointId,
  selectedSegmentPointId = null,
  photoPointIds,
  repositioningPoint = null,
  viewOnly = false,
  showPointLabels = true,
  showPipeLabels = true,
  routeColor = '#0EA5E9',
  nodeTypes,
  showInfoBar = false,
  projectsOpen = false,
  settingsOpen = false,
  isMapLocked = false,
  onToggleInfoBar,
  onOpenProjects,
  onOpenSettings,
  onToggleMapLock,
  onCenterChange,
  onBoundsChange,
  onSelectPoint,
  onSelectRoutePoint,
  onSelectSegment,
  onLocateMe,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  fitTrigger,
  recenterTrigger,
  rulerActive = false,
  rulerPoints = [],
  stakeoutTarget = null,
  tempPin = null,
  onSelectTempPin,
  insertHighlightSegment = null,
  pipeLinks = [],
  selectedPipeLinkId = null,
  pipeMediaCountByKey,
  connectPipeActive = false,
  connectFromPoint = null,
  connectWaypoints = [],
  editingBendsLinkId = null,
  selectedBendIndex = null,
  onSelectBendVertex,
  unifiedGraph = false,
  onSelectPipeLink,
  onSelectReferencePoint,
  onFallbackToFree,
  captureViewportRef,
  onPrintViewport,
  onToggleLandscape,
  isMobileLandscape = false,
  isLandscapeLocked = false,
  showLandscapeButton = false,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tempPinMarkerRef = useRef<L.Marker | null>(null);
  const onSelectTempPinRef = useRef(onSelectTempPin);
  onSelectTempPinRef.current = onSelectTempPin;
  const baseLayerGroupRef = useRef<L.LayerGroup | null>(null);
  const lockedSnapshotGroupRef = useRef<L.LayerGroup | null>(null);
  const refLayerGroupRef = useRef<L.LayerGroup | null>(null);
  const refCanvasRendererRef = useRef<L.Canvas | null>(null);
  const secondaryRoutesGroupRef = useRef<L.LayerGroup | null>(null);
  const pipeLinksGroupRef = useRef<L.LayerGroup | null>(null);
  const routeLayerGroupRef = useRef<L.LayerGroup | null>(null);
  const rubberBandRef = useRef<L.Polyline | null>(null);
  const repositionPreviewRef = useRef<L.LayerGroup | null>(null);
  const overlayToolsGroupRef = useRef<L.LayerGroup | null>(null);
  const userLayerRef = useRef<L.LayerGroup | null>(null);
  const prevLockedRef = useRef(false);
  const hideBasemapRef = useRef(hideBasemap);
  hideBasemapRef.current = hideBasemap;
  const isMapLockedRef = useRef(isMapLocked);
  isMapLockedRef.current = isMapLocked;
  const [mapCenter, setMapCenter] = useState<[number, number]>(center);
  const [showLayerMenu, setShowLayerMenu] = useState(false);

  const onCenterChangeRef = useRef(onCenterChange);
  onCenterChangeRef.current = onCenterChange;
  const onFallbackToFreeRef = useRef(onFallbackToFree);
  onFallbackToFreeRef.current = onFallbackToFree;

  // Auto-invalidate Leaflet size cleanly when rotating phone between portrait & landscape
  useEffect(() => {
    const handleResize = () => {
      const map = mapRef.current;
      if (!map) return;
      map.invalidateSize({ animate: false });
      window.setTimeout(() => mapRef.current?.invalidateSize({ animate: false }), 180);
    };
    window.addEventListener('orientationchange', handleResize);
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('orientationchange', handleResize);
      window.removeEventListener('resize', handleResize);
    };
  }, []);

  // Expose live working viewport capture (basemap tiles / locked snapshot + exact screen projection) for Printing
  useEffect(() => {
    if (!captureViewportRef) return;
    captureViewportRef.current = (): MapViewportCapture | null => {
      const map = mapRef.current;
      const containerEl = containerRef.current;
      if (!map || !containerEl) return null;

      const cRect = containerEl.getBoundingClientRect();
      const w = Math.max(1, Math.round(cRect.width));
      const h = Math.max(1, Math.round(cRect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      const nw = map.containerPointToLatLng(L.point(0, 0));
      const se = map.containerPointToLatLng(L.point(w, h));
      const bounds: MapBounds = {
        north: Math.max(nw.lat, se.lat),
        south: Math.min(nw.lat, se.lat),
        east: Math.max(nw.lng, se.lng),
        west: Math.min(nw.lng, se.lng),
      };

      let basemapDataUrl: string | null = null;
      if (!hideBasemapRef.current) {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(w * dpr);
          canvas.height = Math.round(h * dpr);
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(0, 0, canvas.width, canvas.height);

            // If locked snapshot overlay is visible, composite it; otherwise composite live Leaflet tiles
            const lockedImgs = isMapLockedRef.current
              ? Array.from(
                  containerEl.querySelectorAll<HTMLImageElement>(
                    '.leaflet-lockedSnapshotPane-pane img'
                  )
                ).filter((img) => img.complete && img.naturalWidth > 0)
              : [];

            if (lockedImgs.length > 0) {
              for (const img of lockedImgs) {
                const r = img.getBoundingClientRect();
                try {
                  ctx.drawImage(
                    img,
                    (r.left - cRect.left) * dpr,
                    (r.top - cRect.top) * dpr,
                    r.width * dpr,
                    r.height * dpr
                  );
                } catch {
                  // skip cross-origin tainted image if any
                }
              }
              basemapDataUrl = canvas.toDataURL('image/png');
            } else {
              const layerEls = Array.from(
                containerEl.querySelectorAll<HTMLElement>('.leaflet-tile-pane > .leaflet-layer')
              )
                .map((el, domIdx) => ({
                  el,
                  domIdx,
                  z: parseFloat(getComputedStyle(el).zIndex || '0') || 0,
                  opacity: parseFloat(getComputedStyle(el).opacity || '1'),
                }))
                .filter(
                  (item) => item.opacity > 0.01 && getComputedStyle(item.el).visibility !== 'hidden'
                )
                .sort((a, b) => (a.z !== b.z ? a.z - b.z : a.domIdx - b.domIdx));

              let drewAnyTile = false;
              for (const layer of layerEls) {
                const imgs = Array.from(layer.el.querySelectorAll<HTMLImageElement>('img.leaflet-tile'))
                  .filter((img) => img.complete && img.naturalWidth > 0)
                  .map((img) => {
                    const r = img.getBoundingClientRect();
                    const st = getComputedStyle(img);
                    const imgOp = parseFloat(st.opacity || '1');
                    return {
                      img,
                      dx: r.left - cRect.left,
                      dy: r.top - cRect.top,
                      rw: r.width,
                      rh: r.height,
                      alpha: Math.max(0, Math.min(1, layer.opacity * imgOp)),
                      hidden: st.visibility === 'hidden' || st.display === 'none',
                    };
                  })
                  .filter(
                    (t) =>
                      !t.hidden &&
                      t.alpha > 0.01 &&
                      t.rw > 0 &&
                      t.rh > 0 &&
                      t.dx + t.rw > 0 &&
                      t.dy + t.rh > 0 &&
                      t.dx < w &&
                      t.dy < h
                  );
                imgs.sort((a, b) => b.rw - a.rw);
                for (const t of imgs) {
                  try {
                    ctx.globalAlpha = t.alpha;
                    ctx.drawImage(t.img, t.dx * dpr, t.dy * dpr, t.rw * dpr, t.rh * dpr);
                    drewAnyTile = true;
                  } catch {
                    // skip tainted tile gracefully
                  }
                }
              }
              ctx.globalAlpha = 1;
              if (drewAnyTile) {
                basemapDataUrl = canvas.toDataURL('image/png');
              }
            }
          }
        } catch {
          basemapDataUrl = null;
        }
      }

      // Freeze exact Web Mercator pixel origin at capture time so projection stays valid even if map moves later
      const zoom = map.getZoom();
      const originPx = map.project(nw, zoom);

      return {
        width: w,
        height: h,
        bounds,
        zoom,
        bearing: 0,
        basemapDataUrl,
        basemapIncludesVectorLayers: false,
        basemapHidden: hideBasemapRef.current,
        project: (lat: number, lon: number) => {
          const p = map.project(L.latLng(lat, lon), zoom);
          return { x: p.x - originPx.x, y: p.y - originPx.y };
        },
      };
    };
    return () => {
      captureViewportRef.current = null;
    };
  }, [captureViewportRef]);

  const onBoundsChangeRef = useRef(onBoundsChange);
  onBoundsChangeRef.current = onBoundsChange;

  const onSelectPointRef = useRef(onSelectPoint);
  onSelectPointRef.current = onSelectPoint;

  const onSelectRoutePointRef = useRef(onSelectRoutePoint);
  onSelectRoutePointRef.current = onSelectRoutePoint;

  const onSelectSegmentRef = useRef(onSelectSegment);
  onSelectSegmentRef.current = onSelectSegment;

  const onSelectPipeLinkRef = useRef(onSelectPipeLink);
  onSelectPipeLinkRef.current = onSelectPipeLink;

  const onSelectBendVertexRef = useRef(onSelectBendVertex);
  onSelectBendVertexRef.current = onSelectBendVertex;

  const onSelectReferencePointRef = useRef(onSelectReferencePoint);
  onSelectReferencePointRef.current = onSelectReferencePoint;

  const isRepositioningRef = useRef(Boolean(repositioningPoint));
  isRepositioningRef.current = Boolean(repositioningPoint);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center,
      zoom,
      minZoom: 5,
      maxZoom: 20,
      zoomControl: false,
      attributionControl: true,
    });

    L.control.scale({ imperial: false, metric: true, position: 'bottomleft', maxWidth: 110 }).addTo(map);

    const lockedPane = map.createPane('lockedSnapshotPane');
    lockedPane.style.zIndex = '250';
    lockedPane.style.pointerEvents = 'none';

    baseLayerGroupRef.current = L.layerGroup().addTo(map);
    lockedSnapshotGroupRef.current = L.layerGroup().addTo(map);
    refCanvasRendererRef.current = L.canvas({ padding: 0.5 });
    refLayerGroupRef.current = L.layerGroup().addTo(map);
    secondaryRoutesGroupRef.current = L.layerGroup().addTo(map);
    pipeLinksGroupRef.current = L.layerGroup().addTo(map);
    routeLayerGroupRef.current = L.layerGroup().addTo(map);
    repositionPreviewRef.current = L.layerGroup().addTo(map);
    overlayToolsGroupRef.current = L.layerGroup().addTo(map);
    userLayerRef.current = L.layerGroup().addTo(map);

    const emitBounds = () => {
      const b = map.getBounds();
      onBoundsChangeRef.current?.({
        north: b.getNorth(),
        south: b.getSouth(),
        east: b.getEast(),
        west: b.getWest(),
      });
    };

    const handleMove = () => {
      const c = map.getCenter();
      setMapCenter([c.lat, c.lng]);
      onCenterChangeRef.current(c.lat, c.lng);
    };

    map.on('move', handleMove);
    map.on('moveend', () => {
      handleMove();
      emitBounds();
    });
    map.on('click', () => setShowLayerMenu(false));
    emitBounds();

    const rafId = requestAnimationFrame(() => map.invalidateSize());
    const resizeObserver =
      typeof ResizeObserver !== 'undefined' && containerRef.current
        ? new ResizeObserver(() => {
            map.invalidateSize();
          })
        : null;
    if (containerRef.current) resizeObserver?.observe(containerRef.current);

    mapRef.current = map;

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Swap basemap tiles cleanly (Free Esri/Wayback/Carto/OSM + optional Mapbox API)
  useEffect(() => {
    const group = baseLayerGroupRef.current;
    if (!group) return;
    // IMPORTANT: Do NOT clearLayers() here when locking — the lock effect below
    // must snapshot the rendered tile DOM first and then clear baseLayerGroup.
    if (isMapLocked) return;
    group.clearLayers();

    const mapboxToken = getMapboxAccessToken();
    const effectiveBasemap: BasemapType =
      (basemap === 'mapbox_hybrid' && !mapboxToken)
        ? 'hybrid_carto'
        : (basemap === 'mapbox_satellite' && !mapboxToken)
          ? 'satellite'
          : basemap;

    const addEsriImagery = () => {
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        {
          maxZoom: 20,
          maxNativeZoom: 18,
          crossOrigin: 'anonymous',
          attribution: 'Tiles &copy; Esri',
        }
      ).addTo(group);
    };

    const addReferenceLabels = (includeRoads = false) => {
      if (includeRoads) {
        L.tileLayer(
          'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}',
          {
            maxZoom: 20,
            maxNativeZoom: 18,
            opacity: 0.7,
            crossOrigin: 'anonymous',
          }
        ).addTo(group);
      }
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
        {
          maxZoom: 20,
          maxNativeZoom: 18,
          opacity: 0.95,
          crossOrigin: 'anonymous',
          attribution: 'Labels &copy; Esri',
        }
      ).addTo(group);
    };

    if (effectiveBasemap === 'mapbox_hybrid' || effectiveBasemap === 'mapbox_satellite') {
      const styleId =
        effectiveBasemap === 'mapbox_hybrid' ? 'satellite-streets-v12' : 'satellite-v9';
      let staticTileErrors = 0;
      let hasLoadedStaticTile = false;
      let fallbackTriggered = false;
      const mbLayer = L.tileLayer(
        `https://api.mapbox.com/styles/v1/mapbox/${styleId}/tiles/512/{z}/{x}/{y}?access_token=${mapboxToken}`,
        {
          tileSize: 512,
          zoomOffset: -1,
          maxZoom: 20,
          maxNativeZoom: 18,
          crossOrigin: 'anonymous',
          attribution: '&copy; Mapbox &copy; OpenStreetMap',
        }
      );
      mbLayer.on('tileload', () => {
        hasLoadedStaticTile = true;
        staticTileErrors = 0;
      });
      mbLayer.on('tileerror', () => {
        if (hasLoadedStaticTile || fallbackTriggered) return;
        staticTileErrors += 1;
        if (staticTileErrors >= 4) {
          fallbackTriggered = true;
          onFallbackToFreeRef.current?.('Không tải được ảnh vệ tinh Mapbox (kiểm tra khóa hoặc giới hạn domain).');
        }
      });
      mbLayer.addTo(group);
    } else if (effectiveBasemap === 'street') {
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 20,
        maxNativeZoom: 19,
        crossOrigin: 'anonymous',
        attribution: '&copy; OpenStreetMap',
      }).addTo(group);
    } else if (effectiveBasemap === 'carto') {
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
        {
          maxZoom: 20,
          maxNativeZoom: 18,
          crossOrigin: 'anonymous',
          attribution: 'Tiles &copy; Esri',
        }
      ).addTo(group);
    } else if (effectiveBasemap === 'satellite') {
      addEsriImagery();
    } else if (effectiveBasemap === 'wayback') {
      L.tileLayer(getWaybackTileUrl(waybackReleaseId), {
        maxZoom: 20,
        maxNativeZoom: 18,
        crossOrigin: 'anonymous',
        attribution: 'Wayback &copy; Esri',
      }).addTo(group);
      if (showWaybackLabels) {
        addReferenceLabels(true);
      }
    } else if (effectiveBasemap === 'hybrid_carto') {
      addEsriImagery();
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}',
        {
          maxZoom: 20,
          maxNativeZoom: 18,
          opacity: 0.7,
          crossOrigin: 'anonymous',
        }
      ).addTo(group);
      addReferenceLabels(false);
    } else {
      // Hybrid: Satellite + ArcGIS Streets/Transportation + Places
      addEsriImagery();
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}',
        {
          maxZoom: 20,
          maxNativeZoom: 18,
          opacity: 0.9,
          crossOrigin: 'anonymous',
        }
      ).addTo(group);
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
        {
          maxZoom: 20,
          maxNativeZoom: 18,
          opacity: 0.95,
          crossOrigin: 'anonymous',
        }
      ).addTo(group);
    }
  }, [basemap, waybackReleaseId, showWaybackLabels, isMapLocked]);

  // Toggle basemap visibility instantly (0 tile reloads) for pure CAD / DXF inspection
  useEffect(() => {
    const map = mapRef.current;
    const containerEl = containerRef.current;
    if (!map || !containerEl) return;
    const tilePane = map.getPane('tilePane');
    if (tilePane) {
      tilePane.style.visibility = hideBasemap ? 'hidden' : 'visible';
    }
    const snapGroup = lockedSnapshotGroupRef.current;
    if (snapGroup) {
      snapGroup.eachLayer((lyr) => {
        if ('getElement' in lyr && typeof (lyr as L.ImageOverlay).getElement === 'function') {
          const el = (lyr as L.ImageOverlay).getElement();
          if (el) el.style.visibility = hideBasemap ? 'hidden' : 'visible';
        }
      });
    }
    containerEl.style.backgroundColor = hideBasemap ? '#0B1120' : '';
  }, [hideBasemap, isMapLocked]);

  // Freeze / crop current map viewport into a static image overlay so zero tiles load while locked
  useEffect(() => {
    const map = mapRef.current;
    const snapGroup = lockedSnapshotGroupRef.current;
    const baseGroup = baseLayerGroupRef.current;
    const containerEl = containerRef.current;
    if (!map || !snapGroup || !baseGroup || !containerEl) return;

    if (isMapLocked && !prevLockedRef.current) {
      prevLockedRef.current = true;
      const lockZoom = map.getZoom();
      const cRect = containerEl.getBoundingClientRect();
      const w = Math.max(1, Math.round(cRect.width));
      const h = Math.max(1, Math.round(cRect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      // Exact geographic bounds matching the visible viewport frame (0,0) -> (w,h)
      const nw = map.containerPointToLatLng(L.point(0, 0));
      const se = map.containerPointToLatLng(L.point(w, h));
      const cropBounds = L.latLngBounds(se, nw);

      // Collect visible tile layers in visual stacking order (z-index ascending, DOM order tie-break)
      const layerEls = Array.from(
        containerEl.querySelectorAll<HTMLElement>('.leaflet-tile-pane > .leaflet-layer')
      )
        .map((el, domIdx) => ({
          el,
          domIdx,
          z: parseFloat(getComputedStyle(el).zIndex || '0') || 0,
          opacity: parseFloat(getComputedStyle(el).opacity || '1'),
        }))
        .filter((item) => item.opacity > 0.01 && getComputedStyle(item.el).visibility !== 'hidden')
        .sort((a, b) => (a.z !== b.z ? a.z - b.z : a.domIdx - b.domIdx));

      type TileDrawItem = {
        img: HTMLImageElement;
        dx: number;
        dy: number;
        rw: number;
        rh: number;
        alpha: number;
      };

      const drawList: TileDrawItem[] = [];
      for (const layer of layerEls) {
        const imgs = Array.from(layer.el.querySelectorAll<HTMLImageElement>('img.leaflet-tile'))
          .filter((img) => img.complete && img.naturalWidth > 0)
          .map((img) => {
            const r = img.getBoundingClientRect();
            const imgStyle = getComputedStyle(img);
            const imgOpacity = parseFloat(imgStyle.opacity || '1');
            return {
              img,
              dx: r.left - cRect.left,
              dy: r.top - cRect.top,
              rw: r.width,
              rh: r.height,
              alpha: Math.max(0, Math.min(1, layer.opacity * imgOpacity)),
              hidden: imgStyle.visibility === 'hidden' || imgStyle.display === 'none',
            };
          })
          .filter(
            (t) =>
              !t.hidden &&
              t.alpha > 0.01 &&
              t.rw > 0 &&
              t.rh > 0 &&
              t.dx + t.rw > 0 &&
              t.dy + t.rh > 0 &&
              t.dx < w &&
              t.dy < h
          );

        // Draw coarser/larger fallback zoom tiles first so sharpest current-zoom tiles sit on top
        imgs.sort((a, b) => b.rw - a.rw);
        for (const t of imgs) {
          drawList.push(t);
        }
      }

      let snapshotUrl: string | null = null;
      if (drawList.length > 0) {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(w * dpr);
          canvas.height = Math.round(h * dpr);
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.fillStyle = '#0F172A';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            for (const t of drawList) {
              ctx.globalAlpha = t.alpha;
              // +0.5px overlap prevents hairline seams between adjacent tiles
              ctx.drawImage(
                t.img,
                t.dx * dpr,
                t.dy * dpr,
                t.rw * dpr + 0.5,
                t.rh * dpr + 0.5
              );
            }
            ctx.globalAlpha = 1;
            snapshotUrl = canvas.toDataURL('image/jpeg', 0.92);
          }
        } catch {
          snapshotUrl = null;
        }
      }

      // CORS-safe fallback overlays (computed BEFORE clearing live tile layers)
      const fallbackOverlays: { url: string; tileBounds: L.LatLngBounds; opacity: number }[] = [];
      if (!snapshotUrl) {
        for (const t of drawList) {
          const tNw = map.containerPointToLatLng(L.point(t.dx, t.dy));
          const tSe = map.containerPointToLatLng(L.point(t.dx + t.rw, t.dy + t.rh));
          fallbackOverlays.push({
            url: t.img.currentSrc || t.img.src,
            tileBounds: L.latLngBounds([tSe.lat, tNw.lng], [tNw.lat, tSe.lng]),
            opacity: t.alpha,
          });
        }
      }

      // Now stop all live tile loading immediately
      baseGroup.clearLayers();
      snapGroup.clearLayers();

      if (snapshotUrl) {
        L.imageOverlay(snapshotUrl, cropBounds, {
          interactive: false,
          pane: 'lockedSnapshotPane',
        }).addTo(snapGroup);
      } else {
        for (const ov of fallbackOverlays) {
          L.imageOverlay(ov.url, ov.tileBounds, {
            opacity: ov.opacity,
            interactive: false,
            pane: 'lockedSnapshotPane',
          }).addTo(snapGroup);
        }
        // Clip any fallback tile overhang cleanly at the exact cropped viewport edges
        const worldOuter: [number, number][] = [
          [-85, -180],
          [85, -180],
          [85, 180],
          [-85, 180],
        ];
        const cropHole: [number, number][] = [
          [cropBounds.getSouth(), cropBounds.getWest()],
          [cropBounds.getNorth(), cropBounds.getWest()],
          [cropBounds.getNorth(), cropBounds.getEast()],
          [cropBounds.getSouth(), cropBounds.getEast()],
        ];
        L.polygon([worldOuter, cropHole], {
          stroke: false,
          fillColor: '#0F172A',
          fillOpacity: 1,
          interactive: false,
          pane: 'lockedSnapshotPane',
        }).addTo(snapGroup);
      }

      // Crisp subtle border showing the exact cropped working area
      L.rectangle(cropBounds, {
        color: '#38BDF8',
        weight: 1.5,
        dashArray: '6 5',
        fill: false,
        interactive: false,
        opacity: 0.85,
      }).addTo(snapGroup);

      // Allow center crosshair to reach every corner of the cropped map while keeping the map on screen
      map.setMaxBounds(cropBounds.pad(0.45));
      map.setMinZoom(Math.max(5, lockZoom - 1));
      map.setMaxZoom(22);
    } else if (!isMapLocked && prevLockedRef.current) {
      prevLockedRef.current = false;
      snapGroup.clearLayers();
      (map as unknown as { setMaxBounds: (b: L.LatLngBoundsExpression | null) => void }).setMaxBounds(null);
      map.setMinZoom(5);
      map.setMaxZoom(20);
    }
  }, [isMapLocked]);

  // Render imported DXF / KML / GeoJSON reference layers behind survey lines
  useEffect(() => {
    const group = refLayerGroupRef.current;
    if (!group) return;
    group.clearLayers();
    const canvasRenderer = refCanvasRendererRef.current || undefined;

    const snapClickToVertex = (
      coords: [number, number][],
      clickLat: number,
      clickLon: number
    ): [number, number] => {
      let best: [number, number] = [clickLat, clickLon];
      let bestSq = Infinity;
      for (const pt of coords) {
        const dLat = pt[0] - clickLat;
        const dLon = pt[1] - clickLon;
        const sq = dLat * dLat + dLon * dLon;
        if (sq < bestSq) {
          bestSq = sq;
          best = pt;
        }
      }
      // Snap to vertex if within ~25m (0.00025 deg), otherwise use exact clicked point on line
      return bestSq <= 0.00025 * 0.00025 ? best : [clickLat, clickLon];
    };

    let renderedTextCount = 0;

    for (const layer of referenceLayers) {
      if (!layer.visible) continue;
      const isDxf = layer.format === 'dxf';
      const hiddenSet =
        layer.hiddenSubLayers && layer.hiddenSubLayers.length > 0
          ? new Set(layer.hiddenSubLayers)
          : null;
      const baseOpacity = typeof layer.opacity === 'number' ? layer.opacity : isDxf ? 0.92 : 0.85;
      const baseWeight = typeof layer.lineWeight === 'number' ? layer.lineWeight : isDxf ? 2.2 : 2.5;

      const batchLargeDxf = isDxf && layer.features.length > 3500;
      const batchedLines = batchLargeDxf
        ? new Map<string, { color: string; layerName: string; segments: [number, number][][] }>()
        : null;
      const batchedPolys = batchLargeDxf
        ? new Map<string, { color: string; layerName: string; rings: [number, number][][] }>()
        : null;

      for (const feat of layer.features) {
        if (hiddenSet && feat.layerName && hiddenSet.has(feat.layerName)) continue;
        const featColor = sanitizeCssColor(
          layer.useOriginalColors && feat.color ? feat.color : layer.color,
          '#06B6D4'
        );

        if (feat.geometryType === 'Polygon' && feat.coordinates.length >= 3) {
          if (batchedPolys) {
            const subName = feat.layerName || layer.name;
            const key = `${subName}::${featColor}`;
            const bucket = batchedPolys.get(key);
            if (bucket) bucket.rings.push(feat.coordinates);
            else batchedPolys.set(key, { color: featColor, layerName: subName, rings: [feat.coordinates] });
            continue;
          }
          const poly = L.polygon(feat.coordinates, {
            renderer: canvasRenderer,
            color: featColor,
            weight: baseWeight,
            dashArray: isDxf ? undefined : '6 4',
            opacity: baseOpacity,
            fillColor: featColor,
            fillOpacity: isDxf ? Math.min(0.1, baseOpacity * 0.1) : 0.14,
            interactive: Boolean(feat.name || isDxf),
          });
          if (feat.name) poly.bindTooltip(escapeHtml(feat.name), { sticky: true });
          if (isDxf) {
            poly.on('click', (ev) => {
              L.DomEvent.stopPropagation(ev);
              const [lat, lon] = snapClickToVertex(
                feat.coordinates,
                ev.latlng.lat,
                ev.latlng.lng
              );
              onSelectReferencePointRef.current?.({
                lat,
                lon,
                label: feat.name || layer.name,
                layerName: feat.layerName || layer.name,
              });
            });
          }
          poly.addTo(group);
        } else if (feat.geometryType === 'LineString' && feat.coordinates.length >= 2) {
          if (batchedLines) {
            const subName = feat.layerName || layer.name;
            const key = `${subName}::${featColor}`;
            const bucket = batchedLines.get(key);
            if (bucket) bucket.segments.push(feat.coordinates);
            else batchedLines.set(key, { color: featColor, layerName: subName, segments: [feat.coordinates] });
            continue;
          }
          const line = L.polyline(feat.coordinates, {
            renderer: canvasRenderer,
            color: featColor,
            weight: baseWeight,
            dashArray: isDxf ? undefined : '6 4',
            opacity: baseOpacity,
            interactive: Boolean(feat.name || isDxf),
          });
          if (feat.name) line.bindTooltip(escapeHtml(feat.name), { sticky: true });
          if (isDxf) {
            line.on('click', (ev) => {
              L.DomEvent.stopPropagation(ev);
              const [lat, lon] = snapClickToVertex(
                feat.coordinates,
                ev.latlng.lat,
                ev.latlng.lng
              );
              onSelectReferencePointRef.current?.({
                lat,
                lon,
                label: feat.name || layer.name,
                layerName: feat.layerName || layer.name,
              });
            });
          }
          line.addTo(group);
        } else if (feat.geometryType === 'Point' && feat.coordinates.length >= 1) {
          if (feat.isTextLabel && feat.name) {
            if (renderedTextCount >= 350) continue;
            renderedTextCount += 1;
            const safeLabel = escapeHtml(feat.name.slice(0, 32));
            const safeOpacity = Number.isFinite(baseOpacity) ? Math.max(0.1, Math.min(1, baseOpacity)) : 0.92;
            const txtMarker = L.marker(feat.coordinates[0], {
              icon: L.divIcon({
                className: 'thuylo-dxf-text-icon',
                html: `<div style="display:inline-block;transform:translate(-50%,-50%);padding:1px 4px;border-radius:4px;background:rgba(15,23,42,0.68);color:${featColor};font-family:'JetBrains Mono',monospace;font-size:9.5px;font-weight:700;white-space:nowrap;border:1px solid rgba(255,255,255,0.22);opacity:${safeOpacity};pointer-events:auto;">${safeLabel}</div>`,
                iconSize: [0, 0],
                iconAnchor: [0, 0],
              }),
            });
            txtMarker.on('click', (ev) => {
              L.DomEvent.stopPropagation(ev);
              onSelectReferencePointRef.current?.({
                lat: feat.coordinates[0][0],
                lon: feat.coordinates[0][1],
                label: feat.name || layer.name,
                layerName: feat.layerName || layer.name,
              });
            });
            txtMarker.addTo(group);
          } else {
            const dot = L.circleMarker(feat.coordinates[0], {
              renderer: canvasRenderer,
              radius: isDxf ? 4 : 4.5,
              color: '#FFFFFF',
              weight: 1.5,
              fillColor: featColor,
              fillOpacity: baseOpacity,
              interactive: Boolean(feat.name || isDxf),
            });
            if (feat.name) dot.bindTooltip(escapeHtml(feat.name), { direction: 'top' });
            if (isDxf) {
              dot.on('click', (ev) => {
                L.DomEvent.stopPropagation(ev);
                onSelectReferencePointRef.current?.({
                  lat: feat.coordinates[0][0],
                  lon: feat.coordinates[0][1],
                  label: feat.name || layer.name,
                  layerName: feat.layerName || layer.name,
                });
              });
            }
            dot.addTo(group);
          }
        }
      }

      const snapClickToMultiVertex = (
        groups: [number, number][][],
        clickLat: number,
        clickLon: number
      ): [number, number] => {
        let best: [number, number] = [clickLat, clickLon];
        let bestSq = 0.00025 * 0.00025;
        for (const ring of groups) {
          for (const pt of ring) {
            const dLat = pt[0] - clickLat;
            if (dLat > 0.0003 || dLat < -0.0003) continue;
            const dLon = pt[1] - clickLon;
            if (dLon > 0.0003 || dLon < -0.0003) continue;
            const sq = dLat * dLat + dLon * dLon;
            if (sq < bestSq) {
              bestSq = sq;
              best = pt;
            }
          }
        }
        return best;
      };

      if (batchedPolys) {
        for (const bucket of batchedPolys.values()) {
          const multiPoly = L.polygon(bucket.rings, {
            renderer: canvasRenderer,
            color: bucket.color,
            weight: baseWeight,
            opacity: baseOpacity,
            fillColor: bucket.color,
            fillOpacity: Math.min(0.1, baseOpacity * 0.1),
            interactive: true,
          });
          multiPoly.on('click', (ev) => {
            L.DomEvent.stopPropagation(ev);
            const [lat, lon] = snapClickToMultiVertex(
              bucket.rings,
              ev.latlng.lat,
              ev.latlng.lng
            );
            onSelectReferencePointRef.current?.({
              lat,
              lon,
              label: bucket.layerName,
              layerName: bucket.layerName,
            });
          });
          multiPoly.addTo(group);
        }
      }

      if (batchedLines) {
        for (const bucket of batchedLines.values()) {
          const multiLine = L.polyline(bucket.segments, {
            renderer: canvasRenderer,
            color: bucket.color,
            weight: baseWeight,
            opacity: baseOpacity,
            interactive: true,
          });
          multiLine.on('click', (ev) => {
            L.DomEvent.stopPropagation(ev);
            const [lat, lon] = snapClickToMultiVertex(
              bucket.segments,
              ev.latlng.lat,
              ev.latlng.lng
            );
            onSelectReferencePointRef.current?.({
              lat,
              lon,
              label: bucket.layerName,
              layerName: bucket.layerName,
            });
          });
          multiLine.addTo(group);
        }
      }
    }
  }, [referenceLayers]);

  // Render inactive routes identically to active route (solid line + halo + surface color + clickable node markers)
  useEffect(() => {
    const group = secondaryRoutesGroupRef.current;
    if (!group) return;
    group.clearLayers();

    const drawSolidRouteAndNodes = (
      routeId: 'main' | string,
      routePts: SurveyPoint[],
      connected: boolean
    ) => {
      if (routePts.length === 0) return;
      if (connected && routePts.length >= 2) {
        const latLngs = routePts.map((p) => [p.lat, p.lon] as [number, number]);
        L.polyline(latLngs, {
          color: '#0f172a',
          weight: 8,
          opacity: 0.55,
          lineJoin: 'round',
          lineCap: 'round',
          interactive: false,
        }).addTo(group);

        for (let i = 1; i < routePts.length; i++) {
          const fromPt = routePts[i - 1];
          const toPt = routePts[i];
          const isSegSelected = selectedSegmentPointId === toPt.id;
          const segCoords: [number, number][] = [
            [fromPt.lat, fromPt.lon],
            [toPt.lat, toPt.lon],
          ];
          L.polyline(segCoords, {
            color: isSegSelected ? '#FACC15' : routeColor,
            weight: isSegSelected ? 6 : 4.5,
            opacity: 0.96,
            lineJoin: 'round',
            lineCap: 'round',
            interactive: false,
          }).addTo(group);

          const hitLine = L.polyline(segCoords, {
            color: '#000000',
            weight: 18,
            opacity: 0,
            interactive: true,
          });
          hitLine.on('click', (e) => {
            L.DomEvent.stopPropagation(e);
            if (isRepositioningRef.current) return;
            onSelectSegmentRef.current?.(routeId, toPt.id);
          });
          hitLine.addTo(group);

          const mediaCount = pipeMediaCountByKey?.[buildSegmentPipeKey(routeId, toPt.id)] || 0;
          if (mediaCount > 0) {
            const badgeMarker = L.marker(
              [(fromPt.lat + toPt.lat) / 2, (fromPt.lon + toPt.lon) / 2],
              {
                icon: L.divIcon({
                  html: `<div style="transform:translate(-50%,-50%);display:inline-flex;align-items:center;gap:2px;background:#0f172a;color:#34d399;border:1.5px solid #34d399;border-radius:9999px;padding:1px 5px;font-size:9.5px;font-weight:700;font-family:monospace;white-space:nowrap;box-shadow:0 2px 5px rgba(15,23,42,0.45);">📷${mediaCount}</div>`,
                  className: '',
                  iconSize: [0, 0],
                  iconAnchor: [0, 0],
                }),
                zIndexOffset: 160,
              }
            );
            badgeMarker.on('click', (e) => {
              L.DomEvent.stopPropagation(e);
              if (isRepositioningRef.current) return;
              onSelectSegmentRef.current?.(routeId, toPt.id);
            });
            badgeMarker.addTo(group);
          }
        }
      }

      const isStandaloneLayer = !connected;
      routePts.forEach((pt, idx) => {
        const isLast = connected && idx === routePts.length - 1;
        const isSelected = pt.id === selectedPointId;
        const marker = L.marker([pt.lat, pt.lon], {
          icon: makeMarkerIcon(pt, isLast, isSelected, isStandaloneLayer, Boolean(photoPointIds?.has(pt.id)), nodeTypes),
          zIndexOffset: isSelected ? 550 : isStandaloneLayer ? 240 : pt.nodeType !== 'normal' ? 200 : 50,
        });

        marker.on('click', (e) => {
          L.DomEvent.stopPropagation(e);
          if (isRepositioningRef.current) return;
          if (onSelectRoutePointRef.current) {
            onSelectRoutePointRef.current(routeId, pt);
          } else {
            onSelectPointRef.current(pt);
          }
        });

        if (showPointLabels && (isStandaloneLayer || idx === 0 || isLast || pt.nodeType !== 'normal')) {
          const meta = getNodeMeta(pt.nodeType, nodeTypes);
          const nodeShort = pt.nodeType === 'normal' ? pt.name : `${pt.name} · ${meta.shortLabel}`;
          marker.bindTooltip(escapeHtml(nodeShort), {
            direction: 'top',
            offset: [0, -16],
            className: 'thuylo-label-tooltip',
            opacity: 0.92,
          });
        }

        marker.addTo(group);
      });
    };

    if (activeRouteId !== 'main' && mainPoints && mainPoints.length > 0) {
      drawSolidRouteAndNodes('main', mainPoints, true);
    }

    for (const br of branches) {
      if (br.id === activeRouteId || br.points.length === 0) continue;
      drawSolidRouteAndNodes(br.id, br.points, true);
    }

    if (activeRouteId !== STANDALONE_ROUTE_ID && standalonePoints.length > 0) {
      drawSolidRouteAndNodes(STANDALONE_ROUTE_ID, standalonePoints, false);
    }
  }, [branches, standalonePoints, activeRouteId, mainPoints, showPointLabels, selectedPointId, selectedSegmentPointId, routeColor, photoPointIds, nodeTypes, pipeMediaCountByKey]);

  // Render pipe links (SurveyPipeLink) with intermediate bend vertices & midpoint media badges
  useEffect(() => {
    const group = pipeLinksGroupRef.current;
    if (!group) return;
    group.clearLayers();
    if (!pipeLinks || pipeLinks.length === 0) return;

    const ptMap = new Map<string, SurveyPoint>();
    for (const p of mainPoints || []) ptMap.set(p.id, p);
    for (const p of points) ptMap.set(p.id, p);
    for (const br of branches) {
      for (const p of br.points) ptMap.set(p.id, p);
    }
    for (const p of standalonePoints) ptMap.set(p.id, p);

    for (const link of pipeLinks) {
      const fromPt = ptMap.get(link.fromPointId);
      const toPt = ptMap.get(link.toPointId);
      if (!fromPt || !toPt || fromPt.id === toPt.id) continue;

      const isEditingBends = editingBendsLinkId === link.id;
      const isSelected = selectedPipeLinkId === link.id || isEditingBends;
      const segCoords: [number, number][] = [
        [fromPt.lat, fromPt.lon],
        ...(link.waypoints || []).map((wp) => [wp.lat, wp.lon] as [number, number]),
        [toPt.lat, toPt.lon],
      ];
      const baseColor =
        getPipeDiameterColor(link.diameter) ||
        link.color ||
        (unifiedGraph ? routeColor : '#14B8A6');

      L.polyline(segCoords, {
        color: '#0f172a',
        weight: 8,
        opacity: 0.6,
        lineJoin: 'round',
        lineCap: 'round',
        interactive: false,
      }).addTo(group);

      L.polyline(segCoords, {
        color: isSelected ? '#FACC15' : baseColor,
        weight: isSelected ? 6 : 4.5,
        opacity: 0.98,
        lineJoin: 'round',
        lineCap: 'round',
        interactive: false,
      }).addTo(group);

      if (link.waypoints && link.waypoints.length > 0) {
        if (isEditingBends) {
          link.waypoints.forEach((wp, idx) => {
            const isSelBend = selectedBendIndex === idx;
            const bendMarker = L.marker([wp.lat, wp.lon], {
              icon: L.divIcon({
                html: `<div style="transform:translate(-50%,-50%);display:inline-flex;align-items:center;justify-content:center;min-width:24px;height:24px;padding:0 5px;border-radius:9999px;background:${isSelBend ? '#F59E0B' : '#0F172A'};color:${isSelBend ? '#0F172A' : '#FFFFFF'};border:2.5px solid ${isSelBend ? '#FFFFFF' : '#FACC15'};font-family:monospace;font-size:10px;font-weight:800;box-shadow:0 2px 6px rgba(15,23,42,0.55);cursor:pointer;">U${idx + 1}</div>`,
                className: '',
                iconSize: [0, 0],
                iconAnchor: [0, 0],
              }),
              zIndexOffset: isSelBend ? 760 : 700,
            });
            bendMarker.on('click', (e) => {
              L.DomEvent.stopPropagation(e);
              onSelectBendVertexRef.current?.(idx);
            });
            bendMarker.addTo(group);
          });
        } else {
          for (const wp of link.waypoints) {
            L.circleMarker([wp.lat, wp.lon], {
              radius: isSelected ? 4.2 : 2.8,
              color: '#FFFFFF',
              weight: 1.5,
              fillColor: isSelected ? '#FACC15' : baseColor,
              fillOpacity: 1,
              interactive: false,
            }).addTo(group);
          }
        }
      }

      const hitLine = L.polyline(segCoords, {
        color: '#000000',
        weight: 18,
        opacity: 0,
        interactive: true,
      });
      hitLine.on('click', (e) => {
        L.DomEvent.stopPropagation(e);
        if (isRepositioningRef.current || editingBendsLinkId) return;
        onSelectPipeLinkRef.current?.(link.id);
      });
      hitLine.addTo(group);

      const mid = getPipeLinkMidpoint(fromPt, toPt, link.waypoints);
      const mediaCount = pipeMediaCountByKey?.[buildLinkPipeKey(link.id)] || 0;

      if (showPipeLabels && !isEditingBends) {
        const pipeLen = computePipeLinkLength(fromPt, toPt, link.waypoints);
        const labelText = escapeHtml(
          link.diameter ? `${link.diameter} · ${pipeLen.toFixed(1)}m` : `${pipeLen.toFixed(1)}m`
        );
        const safePipeColor = sanitizeCssColor(baseColor, '#0D9488');
        const shiftY = mediaCount > 0 ? -15 : 0;
        const labelMarker = L.marker([mid.lat, mid.lon], {
          icon: L.divIcon({
            html: `<div style="transform:translate(-50%,calc(-50% + ${shiftY}px));display:inline-flex;align-items:center;gap:4px;background:rgba(15,23,42,0.88);color:#F8FAFC;border:1px solid rgba(255,255,255,0.28);border-left:3.5px solid ${safePipeColor};border-radius:6px;padding:1.5px 6px;font-size:10px;font-weight:700;font-family:monospace;white-space:nowrap;box-shadow:0 2px 6px rgba(15,23,42,0.45);cursor:pointer;">${labelText}</div>`,
            className: '',
            iconSize: [0, 0],
            iconAnchor: [0, 0],
          }),
          zIndexOffset: 205,
        });
        labelMarker.on('click', (e) => {
          L.DomEvent.stopPropagation(e);
          if (isRepositioningRef.current || editingBendsLinkId) return;
          onSelectPipeLinkRef.current?.(link.id);
        });
        labelMarker.addTo(group);
      }

      if (mediaCount > 0) {
        const badgeShiftY = showPipeLabels && !isEditingBends ? 13 : 0;
        const badgeMarker = L.marker([mid.lat, mid.lon], {
          icon: L.divIcon({
            html: `<div style="transform:translate(-50%,calc(-50% + ${badgeShiftY}px));display:inline-flex;align-items:center;gap:2px;background:#0f172a;color:#5eead4;border:1.5px solid #14b8a6;border-radius:9999px;padding:1px 5px;font-size:9.5px;font-weight:700;font-family:monospace;white-space:nowrap;box-shadow:0 2px 5px rgba(15,23,42,0.45);">📷${mediaCount}</div>`,
            className: '',
            iconSize: [0, 0],
            iconAnchor: [0, 0],
          }),
          zIndexOffset: 220,
        });
        badgeMarker.on('click', (e) => {
          L.DomEvent.stopPropagation(e);
          if (isRepositioningRef.current || editingBendsLinkId) return;
          onSelectPipeLinkRef.current?.(link.id);
        });
        badgeMarker.addTo(group);
      }
    }
  }, [pipeLinks, mainPoints, points, branches, standalonePoints, selectedPipeLinkId, pipeMediaCountByKey, unifiedGraph, routeColor, showPipeLabels, editingBendsLinkId, selectedBendIndex]);

  // Draw route polylines (skipped in unifiedGraph where pipes come solely from pipeLinks) and node markers
  useEffect(() => {
    const group = routeLayerGroupRef.current;
    if (!group) return;
    group.clearLayers();

    const isStandaloneActive = !unifiedGraph && activeRouteId === STANDALONE_ROUTE_ID;

    // Draw dark halo behind pipe line for outdoor satellite legibility (skipped in unifiedGraph or standalone)
    if (!unifiedGraph && !isStandaloneActive && points.length >= 2) {
      const fullCoords: L.LatLngExpression[] = points.map((p) => [p.lat, p.lon]);
      L.polyline(fullCoords, {
        color: '#0f172a',
        weight: 8,
        opacity: 0.55,
        lineJoin: 'round',
        lineCap: 'round',
        interactive: false,
      }).addTo(group);

      for (let i = 1; i < points.length; i++) {
        const fromPt = points[i - 1];
        const toPt = points[i];
        const isSegSelected = selectedSegmentPointId === toPt.id;
        const segCoords: L.LatLngExpression[] = [
          [fromPt.lat, fromPt.lon],
          [toPt.lat, toPt.lon],
        ];
        L.polyline(segCoords, {
          color: isSegSelected ? '#FACC15' : routeColor,
          weight: isSegSelected ? 6 : 4.5,
          opacity: 0.96,
          lineJoin: 'round',
          lineCap: 'round',
          interactive: false,
        }).addTo(group);

        const hitLine = L.polyline(segCoords, {
          color: '#000000',
          weight: 18,
          opacity: 0,
          interactive: true,
        });
        hitLine.on('click', (e) => {
          L.DomEvent.stopPropagation(e);
          if (isRepositioningRef.current) return;
          onSelectSegmentRef.current?.(activeRouteId, toPt.id);
        });
        hitLine.addTo(group);

        const mediaCount = pipeMediaCountByKey?.[buildSegmentPipeKey(activeRouteId, toPt.id)] || 0;
        if (mediaCount > 0) {
          const badgeMarker = L.marker(
            [(fromPt.lat + toPt.lat) / 2, (fromPt.lon + toPt.lon) / 2],
            {
              icon: L.divIcon({
                html: `<div style="transform:translate(-50%,-50%);display:inline-flex;align-items:center;gap:2px;background:#0f172a;color:#34d399;border:1.5px solid #34d399;border-radius:9999px;padding:1px 5px;font-size:9.5px;font-weight:700;font-family:monospace;white-space:nowrap;box-shadow:0 2px 5px rgba(15,23,42,0.45);">📷${mediaCount}</div>`,
                className: '',
                iconSize: [0, 0],
                iconAnchor: [0, 0],
              }),
              zIndexOffset: 210,
            }
          );
          badgeMarker.on('click', (e) => {
            L.DomEvent.stopPropagation(e);
            if (isRepositioningRef.current) return;
            onSelectSegmentRef.current?.(activeRouteId, toPt.id);
          });
          badgeMarker.addTo(group);
        }
      }
    }

    // Draw markers
    points.forEach((pt, idx) => {
      const isLast = !isStandaloneActive && idx === points.length - 1;
      const isRepositionTarget = repositioningPoint?.id === pt.id;
      const isSelected = pt.id === selectedPointId || isRepositionTarget;
      const marker = L.marker([pt.lat, pt.lon], {
        icon: makeMarkerIcon(pt, isLast, isSelected, isStandaloneActive, Boolean(photoPointIds?.has(pt.id)), nodeTypes),
        opacity: isRepositionTarget ? 0.52 : 1,
        zIndexOffset: isSelected ? 600 : isStandaloneActive ? 320 : pt.nodeType !== 'normal' ? 300 : 100,
      });

      marker.on('click', (e) => {
        L.DomEvent.stopPropagation(e);
        if (isRepositioningRef.current) return;
        onSelectPointRef.current(pt);
      });

      // Crisp tooltip on start, end, special nodes, and all standalone nodes when enabled
      if (showPointLabels && (isStandaloneActive || idx === 0 || isLast || pt.nodeType !== 'normal')) {
        const meta = getNodeMeta(pt.nodeType, nodeTypes);
        const nodeShort = pt.nodeType === 'normal' ? pt.name : `${pt.name} · ${meta.shortLabel}`;
        marker.bindTooltip(escapeHtml(nodeShort), {
          direction: 'top',
          offset: [0, -16],
          className: 'thuylo-label-tooltip',
          opacity: 0.92,
        });
      }

      marker.addTo(group);
    });
  }, [points, activeRouteId, selectedPointId, selectedSegmentPointId, repositioningPoint?.id, showPointLabels, routeColor, photoPointIds, nodeTypes, pipeMediaCountByKey, unifiedGraph]);

  // Live rubber-band line from last point to fixed center crosshair (or live reposition preview)
  useEffect(() => {
    const map = mapRef.current;
    const previewGroup = repositionPreviewRef.current;
    if (!map || !previewGroup) return;

    const isStandaloneActive = activeRouteId === STANDALONE_ROUTE_ID;
    previewGroup.clearLayers();

    if (repositioningPoint) {
      if (rubberBandRef.current) {
        rubberBandRef.current.remove();
        rubberBandRef.current = null;
      }

      // Dashed tether from original position to new crosshair center
      L.polyline(
        [
          [repositioningPoint.lat, repositioningPoint.lon],
          mapCenter,
        ],
        {
          color: '#FACC15',
          weight: 2,
          dashArray: '4 4',
          opacity: 0.85,
          interactive: false,
        }
      ).addTo(previewGroup);

      if (unifiedGraph) {
        const ptMap = new Map<string, SurveyPoint>();
        for (const p of points) ptMap.set(p.id, p);
        for (const link of pipeLinks) {
          if (link.fromPointId === repositioningPoint.id) {
            const target = link.waypoints && link.waypoints.length > 0
              ? link.waypoints[0]
              : ptMap.get(link.toPointId);
            if (target) {
              L.polyline([mapCenter, [target.lat, target.lon]], {
                color: '#F59E0B',
                weight: 3.5,
                dashArray: '8 6',
                opacity: 0.95,
                interactive: false,
              }).addTo(previewGroup);
            }
          } else if (link.toPointId === repositioningPoint.id) {
            const target = link.waypoints && link.waypoints.length > 0
              ? link.waypoints[link.waypoints.length - 1]
              : ptMap.get(link.fromPointId);
            if (target) {
              L.polyline([[target.lat, target.lon], mapCenter], {
                color: '#F59E0B',
                weight: 3.5,
                dashArray: '8 6',
                opacity: 0.95,
                interactive: false,
              }).addTo(previewGroup);
            }
          }
        }
      } else if (!isStandaloneActive) {
        const idx = points.findIndex((p) => p.id === repositioningPoint.id);
        const prevPt = idx > 0 ? points[idx - 1] : null;
        const nextPt = idx !== -1 && idx < points.length - 1 ? points[idx + 1] : null;

        // Highlight neighboring pipe segments updating live
        if (prevPt) {
          L.polyline(
            [
              [prevPt.lat, prevPt.lon],
              mapCenter,
            ],
            {
              color: '#F59E0B',
              weight: 3.5,
              dashArray: '8 6',
              opacity: 0.95,
              interactive: false,
            }
          ).addTo(previewGroup);
        }
        if (nextPt) {
          L.polyline(
            [
              mapCenter,
              [nextPt.lat, nextPt.lon],
            ],
            {
              color: '#F59E0B',
              weight: 3.5,
              dashArray: '8 6',
              opacity: 0.95,
              interactive: false,
            }
          ).addTo(previewGroup);
        }
      }
      return;
    }

    if (
      unifiedGraph ||
      isStandaloneActive ||
      viewOnly ||
      rulerActive ||
      connectPipeActive ||
      Boolean(insertHighlightSegment) ||
      mode !== 'crosshair' ||
      points.length === 0
    ) {
      if (rubberBandRef.current) {
        rubberBandRef.current.remove();
        rubberBandRef.current = null;
      }
      return;
    }

    const last = points[points.length - 1];
    const coords: L.LatLngExpression[] = [
      [last.lat, last.lon],
      mapCenter,
    ];

    if (!rubberBandRef.current) {
      rubberBandRef.current = L.polyline(coords, {
        color: routeColor,
        weight: 2.5,
        dashArray: '7 6',
        opacity: 0.95,
        interactive: false,
      }).addTo(map);
    } else {
      rubberBandRef.current.setStyle({ color: routeColor });
      rubberBandRef.current.setLatLngs(coords);
    }
  }, [mode, points, activeRouteId, mapCenter, repositioningPoint, viewOnly, routeColor, rulerActive, connectPipeActive, insertHighlightSegment, unifiedGraph, pipeLinks]);

  // Render field tool overlays: Ruler (distance/area), Stakeout guidance line, and Insert Segment preview
  useEffect(() => {
    const group = overlayToolsGroupRef.current;
    if (!group) return;
    group.clearLayers();

    if (stakeoutTarget) {
      L.circleMarker([stakeoutTarget.lat, stakeoutTarget.lon], {
        radius: 17,
        color: '#10B981',
        weight: 3,
        dashArray: '5 4',
        fillColor: '#10B981',
        fillOpacity: 0.14,
        interactive: false,
      }).addTo(group);

      if (userLocation) {
        L.polyline(
          [
            [userLocation.lat, userLocation.lon],
            [stakeoutTarget.lat, stakeoutTarget.lon],
          ],
          {
            color: '#10B981',
            weight: 3,
            dashArray: '8 6',
            opacity: 0.95,
            interactive: false,
          }
        ).addTo(group);
      }
    }

    if (insertHighlightSegment) {
      const { from, to, waypoints = [], splitWaypointIndex = 0 } = insertHighlightSegment;
      const fullPipeCoords: [number, number][] = [
        [from.lat, from.lon],
        ...waypoints.map((w) => [w.lat, w.lon] as [number, number]),
        [to.lat, to.lon],
      ];
      L.polyline(fullPipeCoords, {
        color: '#FACC15',
        weight: 7,
        opacity: 0.72,
        interactive: false,
      }).addTo(group);

      const safeSplit = Math.max(0, Math.min(waypoints.length, splitWaypointIndex));
      const splitCoords: [number, number][] = [
        [from.lat, from.lon],
        ...waypoints.slice(0, safeSplit).map((w) => [w.lat, w.lon] as [number, number]),
        mapCenter,
        ...waypoints.slice(safeSplit).map((w) => [w.lat, w.lon] as [number, number]),
        [to.lat, to.lon],
      ];
      L.polyline(splitCoords, {
        color: '#10B981',
        weight: 3,
        dashArray: '7 5',
        opacity: 0.95,
        interactive: false,
      }).addTo(group);
    }

    if (rulerActive && rulerPoints.length > 0) {
      const latLngs = rulerPoints.map((p) => [p.lat, p.lon] as [number, number]);
      if (latLngs.length >= 3) {
        L.polygon(latLngs, {
          stroke: false,
          fillColor: '#F59E0B',
          fillOpacity: 0.18,
          interactive: false,
        }).addTo(group);
      }
      if (latLngs.length >= 2) {
        L.polyline(latLngs, {
          color: '#F59E0B',
          weight: 3.5,
          opacity: 0.96,
          interactive: false,
        }).addTo(group);
      }
      const lastRuler = latLngs[latLngs.length - 1];
      L.polyline([lastRuler, mapCenter], {
        color: '#FBBF24',
        weight: 2.5,
        dashArray: '6 5',
        opacity: 0.9,
        interactive: false,
      }).addTo(group);

      latLngs.forEach((ll, idx) => {
        L.circleMarker(ll, {
          radius: idx === latLngs.length - 1 ? 6 : 4.5,
          color: '#FFFFFF',
          weight: 2,
          fillColor: '#D97706',
          fillOpacity: 1,
          interactive: false,
        }).addTo(group);
      });
    }

    if (connectPipeActive && connectFromPoint) {
      L.circleMarker([connectFromPoint.lat, connectFromPoint.lon], {
        radius: 17,
        color: '#14B8A6',
        weight: 3,
        dashArray: '5 4',
        fillColor: '#14B8A6',
        fillOpacity: 0.16,
        interactive: false,
      }).addTo(group);

      if (connectWaypoints.length > 0) {
        const committedCoords: [number, number][] = [
          [connectFromPoint.lat, connectFromPoint.lon],
          ...connectWaypoints.map((w) => [w.lat, w.lon] as [number, number]),
        ];
        L.polyline(committedCoords, {
          color: '#0f172a',
          weight: 7,
          opacity: 0.55,
          lineJoin: 'round',
          lineCap: 'round',
          interactive: false,
        }).addTo(group);
        L.polyline(committedCoords, {
          color: '#14B8A6',
          weight: 4,
          opacity: 0.98,
          lineJoin: 'round',
          lineCap: 'round',
          interactive: false,
        }).addTo(group);

        connectWaypoints.forEach((wp, idx) => {
          L.circleMarker([wp.lat, wp.lon], {
            radius: idx === connectWaypoints.length - 1 ? 5.5 : 4.2,
            color: '#FFFFFF',
            weight: 2,
            fillColor: '#0D9488',
            fillOpacity: 1,
            interactive: false,
          }).addTo(group);
        });
      }

      const lastAnchor: [number, number] =
        connectWaypoints.length > 0
          ? [connectWaypoints[connectWaypoints.length - 1].lat, connectWaypoints[connectWaypoints.length - 1].lon]
          : [connectFromPoint.lat, connectFromPoint.lon];

      L.polyline([lastAnchor, mapCenter], {
        color: '#14B8A6',
        weight: 3,
        dashArray: '7 5',
        opacity: 0.95,
        interactive: false,
      }).addTo(group);
    }

    if (editingBendsLinkId && selectedBendIndex !== null) {
      const targetLink = pipeLinks.find((l) => l.id === editingBendsLinkId);
      const wps = targetLink?.waypoints || [];
      if (targetLink && selectedBendIndex >= 0 && selectedBendIndex < wps.length) {
        const ptMap = new Map<string, SurveyPoint>();
        for (const p of mainPoints || []) ptMap.set(p.id, p);
        for (const p of points) ptMap.set(p.id, p);
        for (const br of branches) for (const p of br.points) ptMap.set(p.id, p);
        for (const p of standalonePoints) ptMap.set(p.id, p);
        const fromPt = ptMap.get(targetLink.fromPointId);
        const toPt = ptMap.get(targetLink.toPointId);
        const curWp = wps[selectedBendIndex];
        if (fromPt && toPt && curWp) {
          const prevVert = selectedBendIndex === 0 ? fromPt : wps[selectedBendIndex - 1];
          const nextVert = selectedBendIndex === wps.length - 1 ? toPt : wps[selectedBendIndex + 1];
          L.polyline(
            [
              [curWp.lat, curWp.lon],
              mapCenter,
            ],
            {
              color: '#FACC15',
              weight: 2,
              dashArray: '4 4',
              opacity: 0.85,
              interactive: false,
            }
          ).addTo(group);
          L.polyline(
            [
              [prevVert.lat, prevVert.lon],
              mapCenter,
              [nextVert.lat, nextVert.lon],
            ],
            {
              color: '#F59E0B',
              weight: 3.5,
              dashArray: '8 5',
              opacity: 0.96,
              interactive: false,
            }
          ).addTo(group);
        }
      }
    }
  }, [rulerActive, rulerPoints, stakeoutTarget, insertHighlightSegment, connectPipeActive, connectFromPoint, connectWaypoints, editingBendsLinkId, selectedBendIndex, pipeLinks, mainPoints, points, branches, standalonePoints, userLocation, mapCenter]);

  // Temporary Google-Maps-style search coordinate pin (never saved or exported)
  useEffect(() => {
    const map = mapRef.current;
    if (tempPinMarkerRef.current) {
      tempPinMarkerRef.current.remove();
      tempPinMarkerRef.current = null;
    }
    if (!map || !tempPin) return;

    const icon = L.divIcon({
      className: 'thuylo-temp-pin-icon',
      html: TEMP_PIN_MARKER_HTML,
      iconSize: [36, 40],
      iconAnchor: [18, 40],
    });
    const marker = L.marker([tempPin.lat, tempPin.lon], {
      icon,
      zIndexOffset: 950,
    }).addTo(map);

    if (tempPin.label) {
      marker.bindTooltip(escapeHtml(tempPin.label), {
        direction: 'top',
        offset: [0, -38],
        opacity: 0.94,
      });
    }
    marker.on('click', (e) => {
      L.DomEvent.stopPropagation(e);
      onSelectTempPinRef.current?.();
    });
    tempPinMarkerRef.current = marker;

    return () => {
      marker.remove();
      if (tempPinMarkerRef.current === marker) {
        tempPinMarkerRef.current = null;
      }
    };
  }, [tempPin]);

  // User GPS blue dot + accuracy circle
  useEffect(() => {
    const group = userLayerRef.current;
    if (!group) return;
    group.clearLayers();
    if (!userLocation) return;

    L.circle([userLocation.lat, userLocation.lon], {
      radius: userLocation.accuracy,
      color: '#38BDF8',
      weight: 1.5,
      fillColor: '#0EA5E9',
      fillOpacity: 0.16,
      interactive: false,
    }).addTo(group);

    L.circleMarker([userLocation.lat, userLocation.lon], {
      radius: 7,
      color: '#FFFFFF',
      weight: 2.5,
      fillColor: '#0284C7',
      fillOpacity: 1,
      interactive: false,
    }).addTo(group);
  }, [userLocation]);

  // Handle explicit recenter requests
  useEffect(() => {
    if (!recenterTrigger || !mapRef.current) return;
    mapRef.current.setView(
      [recenterTrigger.lat, recenterTrigger.lon],
      recenterTrigger.zoom ?? mapRef.current.getZoom(),
      { animate: true }
    );
  }, [recenterTrigger]);

  // Handle fit route bounds requests
  useEffect(() => {
    if (!fitTrigger || !mapRef.current || points.length === 0) return;
    if (points.length === 1) {
      mapRef.current.setView([points[0].lat, points[0].lon], 18, { animate: true });
      return;
    }
    const bounds = L.latLngBounds(points.map((p) => [p.lat, p.lon] as [number, number]));
    mapRef.current.fitBounds(bounds, { padding: [70, 70], maxZoom: 19 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitTrigger]);

  const isStandaloneActive = !unifiedGraph && activeRouteId === STANDALONE_ROUTE_ID;
  const lastPoint = points.length > 0 ? points[points.length - 1] : null;
  const isInsertHighlight = Boolean(insertHighlightSegment);
  const rubberDist =
    !unifiedGraph &&
    !isStandaloneActive &&
    !repositioningPoint &&
    !rulerActive &&
    !connectPipeActive &&
    !isInsertHighlight &&
    !viewOnly &&
    mode === 'crosshair' &&
    lastPoint
      ? haversineDistance(lastPoint.lat, lastPoint.lon, mapCenter[0], mapCenter[1])
      : null;
  const connectLiveDist = (() => {
    if (!connectPipeActive || !connectFromPoint) return null;
    let total = 0;
    let prevLat = connectFromPoint.lat;
    let prevLon = connectFromPoint.lon;
    for (const wp of connectWaypoints) {
      total += haversineDistance(prevLat, prevLon, wp.lat, wp.lon);
      prevLat = wp.lat;
      prevLon = wp.lon;
    }
    total += haversineDistance(prevLat, prevLon, mapCenter[0], mapCenter[1]);
    return total;
  })();
  const rulerLiveDist =
    rulerActive && rulerPoints.length > 0
      ? haversineDistance(
          rulerPoints[rulerPoints.length - 1].lat,
          rulerPoints[rulerPoints.length - 1].lon,
          mapCenter[0],
          mapCenter[1]
        )
      : null;
  const repositionDist = repositioningPoint
    ? haversineDistance(repositioningPoint.lat, repositioningPoint.lon, mapCenter[0], mapCenter[1])
    : null;
  const isEditingBends = Boolean(editingBendsLinkId);
  const showReticle =
    (!connectPipeActive && !viewOnly && mode === 'crosshair') ||
    (connectPipeActive && Boolean(connectFromPoint)) ||
    Boolean(repositioningPoint) ||
    rulerActive ||
    isInsertHighlight ||
    isEditingBends;
  const reticleAccent =
    repositioningPoint || isEditingBends
      ? '#F59E0B'
      : rulerActive
        ? '#F59E0B'
        : connectPipeActive
          ? '#14B8A6'
          : isInsertHighlight
            ? '#10B981'
            : isStandaloneActive
              ? '#8B5CF6'
              : '#0284C7';
  const reticleDot =
    repositioningPoint || isEditingBends
      ? '#FACC15'
      : rulerActive
        ? '#FBBF24'
        : connectPipeActive
          ? '#5EEAD4'
          : isInsertHighlight
            ? '#34D399'
            : isStandaloneActive
              ? '#C4B5FD'
              : '#0EA5E9';

  return (
    <div className="relative h-full w-full overflow-hidden bg-slate-950">
      <div ref={containerRef} className="absolute inset-0 h-full w-full z-0" />

      {/* Optical Center Crosshair Reticle (Crosshair, Reposition, Ruler, Connect Pipe, Insert, or Bend Edit Mode) */}
      {showReticle && (
        <div
          className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center"
          aria-hidden="true"
        >
          <div className="relative flex items-center justify-center">
            <svg width="64" height="64" viewBox="0 0 64 64" fill="none" className="drop-shadow-[0_1px_4px_rgba(15,23,42,0.9)]">
              <circle cx="32" cy="32" r="14" stroke="#FFFFFF" strokeWidth="2.5" opacity="0.92" />
              <circle cx="32" cy="32" r="14" stroke={reticleAccent} strokeWidth="1.6" />
              <line x1="32" y1="4" x2="32" y2="23" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" />
              <line x1="32" y1="41" x2="32" y2="60" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" />
              <line x1="4" y1="32" x2="23" y2="32" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" />
              <line x1="41" y1="32" x2="60" y2="32" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" />
              <line x1="32" y1="4" x2="32" y2="23" stroke="#0F172A" strokeWidth="1" strokeLinecap="round" />
              <line x1="32" y1="41" x2="32" y2="60" stroke="#0F172A" strokeWidth="1" strokeLinecap="round" />
              <line x1="4" y1="32" x2="23" y2="32" stroke="#0F172A" strokeWidth="1" strokeLinecap="round" />
              <line x1="41" y1="32" x2="60" y2="32" stroke="#0F172A" strokeWidth="1" strokeLinecap="round" />
              <circle cx="32" cy="32" r="3.2" fill={reticleDot} stroke="#FFFFFF" strokeWidth="1.2" />
            </svg>

            {/* Live Rubber-Band Distance, Ruler Live Distance, Connect Pipe, Bend Edit, or Move Offset beside Crosshair */}
            {repositioningPoint ? (
              <div className="absolute left-[46px] -top-1 whitespace-nowrap rounded-md bg-amber-500/95 px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums text-slate-950 shadow-lg ring-1 ring-white/40">
                {repositioningPoint.name} · Δ{formatDistance(repositionDist || 0)}
              </div>
            ) : isEditingBends ? (
              <div className="absolute left-[46px] -top-1 whitespace-nowrap rounded-md bg-amber-500/95 px-2 py-0.5 font-mono text-[10.5px] font-bold text-slate-950 shadow-lg ring-1 ring-white/40">
                {selectedBendIndex !== null ? `Dời điểm uốn U${selectedBendIndex + 1}` : 'Tâm thêm điểm uốn'}
              </div>
            ) : rulerActive && rulerLiveDist !== null && rulerLiveDist > 0.1 ? (
              <div className="absolute left-[46px] -top-1 whitespace-nowrap rounded-md bg-amber-500/95 px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums text-slate-950 shadow-lg ring-1 ring-white/40">
                +{formatDistance(rulerLiveDist)}
              </div>
            ) : connectPipeActive && connectFromPoint ? (
              <div className="absolute left-[46px] -top-1 whitespace-nowrap rounded-md bg-teal-600/95 px-2 py-0.5 font-mono text-[10.5px] font-bold text-white shadow-lg ring-1 ring-white/30">
                Từ {connectFromPoint.name}
                {connectWaypoints.length > 0 ? ` (${connectWaypoints.length} uốn)` : ''} · {formatDistance(connectLiveDist || 0)}
              </div>
            ) : isInsertHighlight && insertHighlightSegment ? (
              <div className="absolute left-[46px] -top-1 whitespace-nowrap rounded-md bg-emerald-600/95 px-2 py-0.5 font-mono text-[10.5px] font-bold text-white shadow-lg ring-1 ring-white/30">
                Chèn {insertHighlightSegment.from.name}→{insertHighlightSegment.to.name}
              </div>
            ) : (
              rubberDist !== null &&
              rubberDist > 0.1 && (
                <div className="absolute left-[46px] -top-1 whitespace-nowrap rounded-md bg-slate-900/90 px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-sky-300 shadow-lg ring-1 ring-white/20">
                  +{formatDistance(rubberDist)}
                </div>
              )
            )}
          </div>
        </div>
      )}

      {/* North Arrow Compass Indicator */}
      <div
        className={`pointer-events-none absolute z-10 flex flex-col items-center justify-center rounded-lg bg-slate-900/78 text-white shadow-md backdrop-blur-md ring-1 ring-white/15 transition-all ${
          isMobileLandscape
            ? 'left-[max(0.5rem,env(safe-area-inset-left))] top-1.5 h-8 w-7'
            : `left-2.5 h-9 w-8 ${showInfoBar ? 'top-[62px]' : 'top-3'}`
        }`}
      >
        <span className="font-mono text-[8px] font-bold leading-none text-sky-300">B</span>
        <svg width="13" height="15" viewBox="0 0 16 18" fill="none" className="mt-0.5">
          <path d="M8 1L13 15L8 12L3 15L8 1Z" fill="#F8FAFC" />
          <path d="M8 1L13 15L8 12V1Z" fill="#0EA5E9" />
        </svg>
      </div>

      {/* Right-Edge Compact Map Tool Buttons (Eye, Projects, Settings, Print, Rotate, Layers, Map Lock, GPS, Fit, Undo/Redo) */}
      <div
        className={`absolute z-20 pt-safe ${
          isMobileLandscape
            ? 'right-[max(0.5rem,env(safe-area-inset-right))] top-1.5 grid grid-cols-2 gap-1'
            : 'right-2.5 top-3 flex flex-col gap-1.5'
        }`}
      >
        {onToggleInfoBar && (
          <button
            type="button"
            onClick={onToggleInfoBar}
            title={showInfoBar ? 'Ẩn thanh thông tin' : 'Hiện thông tin & tọa độ'}
            aria-label={showInfoBar ? 'Ẩn thanh thông tin' : 'Hiện thông tin & tọa độ'}
            className={`flex items-center justify-center rounded-xl transition active:scale-95 ${
              isMobileLandscape ? 'h-8.5 w-8.5' : 'h-10 w-10'
            } ${showInfoBar ? MAP_TOOL_BTN_ACTIVE : MAP_TOOL_BTN_IDLE}`}
          >
            {showInfoBar ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
          </button>
        )}

        {onOpenProjects && (
          <button
            type="button"
            onClick={onOpenProjects}
            title="Hồ sơ & Xuất bản vẽ"
            aria-label="Hồ sơ"
            className={`flex items-center justify-center rounded-xl transition active:scale-95 ${
              isMobileLandscape ? 'h-8.5 w-8.5' : 'h-10 w-10'
            } ${projectsOpen ? MAP_TOOL_BTN_ACTIVE : MAP_TOOL_BTN_IDLE}`}
          >
            <FolderOpen className="h-4 w-4" />
          </button>
        )}

        {onOpenSettings && (
          <button
            type="button"
            onClick={onOpenSettings}
            title="Cài đặt"
            aria-label="Cài đặt"
            className={`flex items-center justify-center rounded-xl transition active:scale-95 ${
              isMobileLandscape ? 'h-8.5 w-8.5' : 'h-10 w-10'
            } ${settingsOpen ? MAP_TOOL_BTN_ACTIVE : MAP_TOOL_BTN_IDLE}`}
          >
            <Settings className="h-4 w-4" />
          </button>
        )}

        {onPrintViewport && (
          <button
            type="button"
            onClick={onPrintViewport}
            title="In màn hình đang làm việc (bản đồ, DXF & đối tượng vẽ)"
            aria-label="In màn hình đang làm việc"
            className={`flex items-center justify-center rounded-xl transition active:scale-95 ${
              isMobileLandscape ? 'h-8.5 w-8.5' : 'h-10 w-10'
            } ${MAP_TOOL_BTN_IDLE}`}
          >
            <Printer className="h-4 w-4" />
          </button>
        )}

        {onToggleLandscape && showLandscapeButton && (
          <button
            type="button"
            onClick={onToggleLandscape}
            title={
              isLandscapeLocked || isMobileLandscape
                ? 'Thoát chế độ xoay ngang / toàn màn hình'
                : 'Xoay ngang màn hình để làm việc rộng hơn'
            }
            aria-label="Xoay ngang màn hình"
            aria-pressed={isLandscapeLocked || isMobileLandscape}
            className={`flex items-center justify-center rounded-xl transition active:scale-95 ${
              isMobileLandscape ? 'h-8.5 w-8.5' : 'h-10 w-10'
            } ${isLandscapeLocked || isMobileLandscape ? MAP_TOOL_BTN_ACTIVE : MAP_TOOL_BTN_IDLE}`}
          >
            <Smartphone
              className={`h-4 w-4 transition-transform ${
                isLandscapeLocked || isMobileLandscape ? 'rotate-90' : '-rotate-90'
              }`}
            />
          </button>
        )}

        <div className="relative">
          <button
            type="button"
            onClick={() => setShowLayerMenu((v) => !v)}
            title="Nền bản đồ"
            aria-label="Nền bản đồ"
            className={`flex items-center justify-center rounded-xl transition active:scale-95 ${
              isMobileLandscape ? 'h-8.5 w-8.5' : 'h-10 w-10'
            } ${showLayerMenu ? MAP_TOOL_BTN_ACTIVE : MAP_TOOL_BTN_IDLE}`}
          >
            <Layers className="h-4 w-4" />
          </button>

          {showLayerMenu && (
            <div
              className={`absolute top-0 flex w-[184px] flex-col overflow-y-auto rounded-xl bg-white/92 p-1.5 shadow-xl backdrop-blur-md ring-1 ring-white/55 ${
                isMobileLandscape ? 'right-10 max-h-[80dvh]' : 'right-12 max-h-[68dvh]'
              }`}
            >
              <div className="flex items-center gap-1 px-2 pb-1 pt-0.5 text-[9.5px] font-bold uppercase tracking-wide text-amber-600">
                <Star className="h-2.5 w-2.5 fill-amber-500 text-amber-500" />
                Mapbox GL JS (Ưu tiên)
              </div>
              {BASEMAP_META_LIST.filter((b) => b.provider === 'mapbox').map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onChangeBasemap(item.id);
                    setShowLayerMenu(false);
                  }}
                  className={`flex h-8.5 items-center justify-between gap-1 rounded-lg px-2.5 text-left text-[11.5px] font-semibold transition whitespace-nowrap ${
                    basemap === item.id
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-800 hover:bg-slate-100/80'
                  }`}
                >
                  <span className="truncate">{item.label}</span>
                  <span
                    className={`h-2 w-2 shrink-0 rounded-full ${
                      isMapboxConfigured() ? 'bg-emerald-500' : 'bg-amber-400'
                    }`}
                    title={isMapboxConfigured() ? 'Đã kết nối Mapbox' : 'Chưa nhập khóa Mapbox trong Cài đặt'}
                  />
                </button>
              ))}
              <div className="mt-1 border-t border-slate-200/70 px-2 pb-1 pt-1.5 text-[9.5px] font-bold uppercase tracking-wide text-slate-400">
                Miễn phí (Leaflet)
              </div>
              {BASEMAP_META_LIST.filter((b) => b.provider === 'free').map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onChangeBasemap(item.id);
                    setShowLayerMenu(false);
                  }}
                  className={`flex h-8.5 items-center justify-between rounded-lg px-2.5 text-left text-[11.5px] font-semibold transition whitespace-nowrap ${
                    basemap === item.id
                      ? 'bg-sky-600/90 text-white'
                      : 'text-slate-800 hover:bg-slate-100/80'
                  }`}
                >
                  <span>{item.label}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {onToggleMapLock && (
          <button
            type="button"
            onClick={onToggleMapLock}
            title={isMapLocked ? 'Mở khóa bản đồ' : 'Khóa vùng bản đồ (cắt ảnh làm việc)'}
            aria-label={isMapLocked ? 'Mở khóa bản đồ' : 'Khóa vùng bản đồ'}
            aria-pressed={isMapLocked}
            className={`flex items-center justify-center rounded-xl transition active:scale-95 ${
              isMobileLandscape ? 'h-8.5 w-8.5' : 'h-10 w-10'
            } ${isMapLocked ? MAP_TOOL_BTN_ACTIVE : MAP_TOOL_BTN_IDLE}`}
          >
            <MapLockIcon locked={isMapLocked} className="h-4 w-4" />
          </button>
        )}

        <button
          type="button"
          onClick={onLocateMe}
          title="GPS của tôi"
          aria-label="GPS của tôi"
          className={`flex items-center justify-center rounded-xl transition active:scale-95 ${
            isMobileLandscape ? 'h-8.5 w-8.5' : 'h-10 w-10'
          } ${MAP_TOOL_BTN_IDLE}`}
        >
          <LocateFixed className="h-4 w-4" />
        </button>

        {points.length > 0 && (
          <button
            type="button"
            onClick={() => {
              if (!mapRef.current) return;
              if (points.length === 1) {
                mapRef.current.setView([points[0].lat, points[0].lon], 18, { animate: true });
              } else {
                const bounds = L.latLngBounds(points.map((p) => [p.lat, p.lon] as [number, number]));
                mapRef.current.fitBounds(bounds, { padding: [60, 60], maxZoom: 19 });
              }
            }}
            title="Xem toàn tuyến"
            aria-label="Xem toàn tuyến"
            className={`flex items-center justify-center rounded-xl transition active:scale-95 ${
              isMobileLandscape ? 'h-8.5 w-8.5' : 'h-10 w-10'
            } ${MAP_TOOL_BTN_IDLE}`}
          >
            <Maximize2 className="h-4 w-4" />
          </button>
        )}

        {isMobileLandscape ? (
          <>
            <button
              type="button"
              disabled={!canUndo}
              onClick={onUndo}
              title="Hoàn tác (Ctrl+Z)"
              aria-label="Hoàn tác"
              className={`flex h-8.5 w-8.5 items-center justify-center rounded-xl transition active:scale-95 disabled:opacity-35 disabled:pointer-events-none ${MAP_TOOL_BTN_IDLE}`}
            >
              <Undo2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={!canRedo}
              onClick={onRedo}
              title="Làm lại (Ctrl+Y)"
              aria-label="Làm lại"
              className={`flex h-8.5 w-8.5 items-center justify-center rounded-xl transition active:scale-95 disabled:opacity-35 disabled:pointer-events-none ${MAP_TOOL_BTN_IDLE}`}
            >
              <Redo2 className="h-4 w-4" />
            </button>
          </>
        ) : (
          <div className="flex flex-col overflow-hidden rounded-xl bg-white/30 shadow-sm ring-1 ring-white/30 backdrop-blur-sm">
            <button
              type="button"
              disabled={!canUndo}
              onClick={onUndo}
              title="Hoàn tác (Ctrl+Z)"
              aria-label="Hoàn tác"
              className="flex h-9 w-10 items-center justify-center border-b border-white/35 text-slate-950/85 transition active:scale-95 active:bg-white/85 hover:bg-white/55 disabled:opacity-35 disabled:pointer-events-none"
            >
              <Undo2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={!canRedo}
              onClick={onRedo}
              title="Làm lại (Ctrl+Y)"
              aria-label="Làm lại"
              className="flex h-9 w-10 items-center justify-center text-slate-950/85 transition active:scale-95 active:bg-white/85 hover:bg-white/55 disabled:opacity-35 disabled:pointer-events-none"
            >
              <Redo2 className="h-4 w-4" />
            </button>
          </div>
        )}

        {mode === 'auto' && lastPoint && (
          <button
            type="button"
            onClick={() => {
              mapRef.current?.setView([lastPoint.lat, lastPoint.lon], 18, { animate: true });
            }}
            title="Tới điểm cuối"
            aria-label="Tới điểm cuối"
            className={`flex items-center justify-center rounded-xl transition active:scale-95 ${
              isMobileLandscape ? 'h-8.5 w-8.5' : 'h-10 w-10'
            } ${MAP_TOOL_BTN_IDLE}`}
          >
            <Crosshair className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );
};
