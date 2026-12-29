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
import mapboxgl from 'mapbox-gl';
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

interface MapboxSurveyMapProps {
  points: SurveyPoint[]; // active route points
  mainPoints?: SurveyPoint[];
  branches?: SurveyBranch[];
  standalonePoints?: SurveyPoint[];
  activeRouteId?: 'main' | string;
  referenceLayers?: ReferenceLayer[];
  basemap: BasemapType;
  hideBasemap?: boolean;
  onChangeBasemap: (b: BasemapType) => void;
  mode: SurveyMode;
  center: [number, number]; // [lat, lon]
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
  onMapLoadInitialized?: () => void;
  onFallbackToFree?: (reason: string, isAuthError?: boolean) => void;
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
  captureViewportRef?: React.MutableRefObject<(() => MapViewportCapture | null) | null>;
  onPrintViewport?: () => void;
  onToggleLandscape?: () => void;
  isMobileLandscape?: boolean;
  isLandscapeLocked?: boolean;
  showLandscapeButton?: boolean;
}

const SRC_REF_POLY = 'thuylo-ref-poly';
const SRC_REF_LINE = 'thuylo-ref-line';
const SRC_REF_POINT = 'thuylo-ref-point';
const SRC_SECONDARY_ROUTES = 'thuylo-secondary-routes';
const SRC_PIPE_LINKS = 'thuylo-pipe-links';
const SRC_PIPE_LINK_BENDS = 'thuylo-pipe-link-bends';
const SRC_ROUTE_HALO = 'thuylo-route-halo';
const SRC_ROUTE_SEGMENTS = 'thuylo-route-segments';
const SRC_RUBBER = 'thuylo-rubber';
const SRC_REPOS_TETHER = 'thuylo-repos-tether';
const SRC_REPOS_PREVIEW = 'thuylo-repos-preview';
const SRC_RULER_FILL = 'thuylo-ruler-fill';
const SRC_RULER_LINE = 'thuylo-ruler-line';
const SRC_RULER_PTS = 'thuylo-ruler-pts';
const SRC_STAKEOUT = 'thuylo-stakeout';
const SRC_INSERT_PREVIEW = 'thuylo-insert-preview';
const SRC_CONNECT_PREVIEW = 'thuylo-connect-preview';
const SRC_CONNECT_SOLID = 'thuylo-connect-solid';
const SRC_CONNECT_BENDS = 'thuylo-connect-bends';
const SRC_GPS_CIRCLE = 'thuylo-gps-circle';
const SRC_GPS_DOT = 'thuylo-gps-dot';

function getMapboxStyleUrl(basemap: BasemapType): string {
  return basemap === 'mapbox_satellite'
    ? 'mapbox://styles/mapbox/satellite-v9'
    : 'mapbox://styles/mapbox/satellite-streets-v12';
}

function buildGeoJsonCircle(lat: number, lon: number, radiusMeters: number, steps = 40): GeoJSON.Feature<GeoJSON.Polygon> {
  const coords: [number, number][] = [];
  const earthRadius = 6371008.8;
  const latRad = (lat * Math.PI) / 180;
  for (let i = 0; i <= steps; i++) {
    const angle = (i / steps) * 2 * Math.PI;
    const dLat = (radiusMeters * Math.cos(angle)) / earthRadius;
    const dLon = (radiusMeters * Math.sin(angle)) / (earthRadius * Math.max(0.01, Math.cos(latRad)));
    coords.push([lon + (dLon * 180) / Math.PI, lat + (dLat * 180) / Math.PI]);
  }
  return {
    type: 'Feature',
    properties: {},
    geometry: { type: 'Polygon', coordinates: [coords] },
  };
}

function makeMarkerElement(
  pt: SurveyPoint,
  isLast: boolean,
  isSelected: boolean,
  isRepositionTarget: boolean,
  showLabel: boolean,
  isFirst: boolean,
  isStandalone = false,
  hasPhoto = false,
  nodeTypes?: NodeMeta[]
): HTMLDivElement {
  const meta = getNodeMeta(pt.nodeType, nodeTypes);
  const isSpecial = pt.nodeType !== 'normal';
  const size = isSelected ? 38 : isSpecial ? 32 : isStandalone ? 28 : 24;
  const bg = isStandalone && !isSpecial ? '#7C3AED' : meta.color;
  const ring = isSelected ? '#FACC15' : isStandalone ? '#F5F3FF' : isLast ? '#38BDF8' : '#FFFFFF';
  const ringW = isSelected ? 3.2 : 2.3;
  const shape = isStandalone && !isSpecial && meta.shape === 'circle' ? 'square' : meta.shape;
  const label = isSpecial ? meta.code : pt.name;

  // Root element passed to mapboxgl.Marker MUST NOT override position:absolute!
  const el = document.createElement('div');
  el.style.cssText = `cursor:pointer;user-select:none;width:${size}px;height:${size}px;z-index:${isSelected ? 40 : isStandalone ? 22 : isSpecial ? 20 : 10};`;

  const inner = document.createElement('div');
  inner.style.cssText = `
    position:relative;
    width:${size}px;height:${size}px;
    display:flex;align-items:center;justify-content:center;
    opacity:${isRepositionTarget ? 0.55 : 1};
  `;

  const badge = document.createElement('div');
  badge.style.cssText = `width:${size}px;height:${size}px;display:flex;align-items:center;justify-content:center;`;
  badge.innerHTML = renderNodeMarkerSvgString({
    shape,
    color: bg,
    strokeColor: ring,
    strokeWidth: ringW,
    size,
    label,
  });
  inner.appendChild(badge);

  if (hasPhoto) {
    const photoDot = document.createElement('span');
    photoDot.style.cssText = `
      position:absolute;top:-2px;right:-2px;
      width:8px;height:8px;border-radius:9999px;
      background:#10B981;border:1.5px solid #ffffff;
      box-shadow:0 1px 3px rgba(15,23,42,0.45);
      pointer-events:none;
    `;
    inner.appendChild(photoDot);
  }

  if (showLabel && (isStandalone || isFirst || isLast || isSpecial)) {
    const tip = document.createElement('div');
    tip.textContent = isSpecial ? `${pt.name} · ${meta.shortLabel}` : pt.name;
    tip.style.cssText = `
      position:absolute;left:50%;bottom:calc(100% + 5px);transform:translateX(-50%);
      background:rgba(15,23,42,0.88);color:#f8fafc;
      border:1px solid rgba(255,255,255,0.25);border-radius:6px;
      padding:2px 6px;font-size:10px;font-weight:600;white-space:nowrap;
      pointer-events:none;box-shadow:0 2px 6px rgba(15,23,42,0.4);
    `;
    inner.appendChild(tip);
  }

  el.appendChild(inner);
  return el;
}

function emptyFC(): GeoJSON.FeatureCollection {
  return { type: 'FeatureCollection', features: [] };
}

export const MapboxSurveyMap: React.FC<MapboxSurveyMapProps> = ({
  points,
  mainPoints,
  branches = [],
  standalonePoints = [],
  activeRouteId = 'main',
  referenceLayers = [],
  basemap,
  hideBasemap = false,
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
  onMapLoadInitialized,
  onFallbackToFree,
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
  captureViewportRef,
  onPrintViewport,
  onToggleLandscape,
  isMobileLandscape = false,
  isLandscapeLocked = false,
  showLandscapeButton = false,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<mapboxgl.Map | null>(null);
  const markersRef = useRef<mapboxgl.Marker[]>([]);
  const secondaryMarkersRef = useRef<mapboxgl.Marker[]>([]);
  const pipeMediaMarkersRef = useRef<mapboxgl.Marker[]>([]);
  const bendEditMarkersRef = useRef<mapboxgl.Marker[]>([]);
  const tempPinMarkerRef = useRef<mapboxgl.Marker | null>(null);
  const onSelectTempPinRef = useRef(onSelectTempPin);
  onSelectTempPinRef.current = onSelectTempPin;
  const styleReadyRef = useRef(false);
  const activeStyleRef = useRef<string>(getMapboxStyleUrl(basemap));
  const isMapLockedRef = useRef(isMapLocked);
  isMapLockedRef.current = isMapLocked;
  const hideBasemapRef = useRef(hideBasemap);
  hideBasemapRef.current = hideBasemap;
  const prevLockedRef = useRef(false);
  const [mapCenter, setMapCenter] = useState<[number, number]>(center);
  const [bearing, setBearing] = useState(0);
  const [showLayerMenu, setShowLayerMenu] = useState(false);

  // Resize Mapbox GL cleanly on mobile orientation changes
  useEffect(() => {
    const handleResize = () => {
      mapRef.current?.resize();
      window.setTimeout(() => mapRef.current?.resize(), 180);
    };
    window.addEventListener('orientationchange', handleResize);
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('orientationchange', handleResize);
      window.removeEventListener('resize', handleResize);
    };
  }, []);

  // Expose live working viewport capture (Mapbox WebGL canvas + exact projection) for Printing
  useEffect(() => {
    if (!captureViewportRef) return;
    captureViewportRef.current = (): MapViewportCapture | null => {
      const map = mapRef.current;
      const containerEl = containerRef.current;
      if (!map || !containerEl) return null;

      const cRect = containerEl.getBoundingClientRect();
      const w = Math.max(1, Math.round(cRect.width));
      const h = Math.max(1, Math.round(cRect.height));
      const mbBounds = map.getBounds();
      if (!mbBounds) return null;

      const bounds: MapBounds = {
        north: mbBounds.getNorth(),
        south: mbBounds.getSouth(),
        east: mbBounds.getEast(),
        west: mbBounds.getWest(),
      };

      let basemapDataUrl: string | null = null;
      if (!hideBasemapRef.current) {
        try {
          basemapDataUrl = map.getCanvas().toDataURL('image/png');
        } catch {
          basemapDataUrl = null;
        }
      }

      const zoom = map.getZoom();
      const currentBearing = map.getBearing();
      const centerLngLat = map.getCenter();
      // Snapshot static Mercator projection if bearing === 0, otherwise delegate to map.project
      const nw = map.unproject([0, 0]);
      const se = map.unproject([w, h]);
      const latSpan = nw.lat - se.lat;
      const lonSpan = se.lng - nw.lng;

      return {
        width: w,
        height: h,
        bounds,
        zoom,
        bearing: currentBearing,
        basemapDataUrl,
        basemapIncludesVectorLayers: true,
        basemapHidden: hideBasemapRef.current,
        project: (lat: number, lon: number) => {
          if (mapRef.current) {
            const pt = mapRef.current.project([lon, lat]);
            return { x: pt.x, y: pt.y };
          }
          const rx = lonSpan !== 0 ? (lon - nw.lng) / lonSpan : 0.5;
          const ry = latSpan !== 0 ? (nw.lat - lat) / latSpan : 0.5;
          void centerLngLat;
          return { x: rx * w, y: ry * h };
        },
      };
    };
    return () => {
      captureViewportRef.current = null;
    };
  }, [captureViewportRef]);

  const pointsRef = useRef(points);
  pointsRef.current = points;
  const mainPointsRef = useRef(mainPoints);
  mainPointsRef.current = mainPoints;
  const branchesRef = useRef(branches);
  branchesRef.current = branches;
  const activeRouteIdRef = useRef(activeRouteId);
  activeRouteIdRef.current = activeRouteId;
  const selectedSegmentPointIdRef = useRef(selectedSegmentPointId);
  selectedSegmentPointIdRef.current = selectedSegmentPointId;
  const refLayersRef = useRef(referenceLayers);
  refLayersRef.current = referenceLayers;
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const userLocationRef = useRef(userLocation);
  userLocationRef.current = userLocation;
  const reposRef = useRef(repositioningPoint);
  reposRef.current = repositioningPoint;
  const viewOnlyRef = useRef(viewOnly);
  viewOnlyRef.current = viewOnly;
  const routeColorRef = useRef(routeColor);
  routeColorRef.current = routeColor;
  const onCenterChangeRef = useRef(onCenterChange);
  onCenterChangeRef.current = onCenterChange;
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
  const onMapLoadInitializedRef = useRef(onMapLoadInitialized);
  onMapLoadInitializedRef.current = onMapLoadInitialized;
  const onFallbackToFreeRef = useRef(onFallbackToFree);
  onFallbackToFreeRef.current = onFallbackToFree;
  const rulerActiveRef = useRef(rulerActive);
  rulerActiveRef.current = rulerActive;
  const rulerPointsRef = useRef(rulerPoints);
  rulerPointsRef.current = rulerPoints;
  const stakeoutTargetRef = useRef(stakeoutTarget);
  stakeoutTargetRef.current = stakeoutTarget;
  const insertHighlightRef = useRef(insertHighlightSegment);
  insertHighlightRef.current = insertHighlightSegment;
  const pipeLinksRef = useRef(pipeLinks);
  pipeLinksRef.current = pipeLinks;
  const selectedPipeLinkIdRef = useRef(selectedPipeLinkId);
  selectedPipeLinkIdRef.current = selectedPipeLinkId;
  const editingBendsLinkIdRef = useRef(editingBendsLinkId);
  editingBendsLinkIdRef.current = editingBendsLinkId;
  const selectedBendIndexRef = useRef(selectedBendIndex);
  selectedBendIndexRef.current = selectedBendIndex;
  const standalonePointsRef = useRef(standalonePoints);
  standalonePointsRef.current = standalonePoints;
  const connectPipeActiveRef = useRef(connectPipeActive);
  connectPipeActiveRef.current = connectPipeActive;
  const connectFromPointRef = useRef(connectFromPoint);
  connectFromPointRef.current = connectFromPoint;
  const connectWaypointsRef = useRef(connectWaypoints);
  connectWaypointsRef.current = connectWaypoints;
  const unifiedGraphRef = useRef(unifiedGraph);
  unifiedGraphRef.current = unifiedGraph;

  const ensureLayersAndSyncData = (map: mapboxgl.Map, currentCenter: [number, number]) => {
    const addSourceIfMissing = (id: string) => {
      if (!map.getSource(id)) {
        map.addSource(id, { type: 'geojson', data: emptyFC() });
      }
    };

    [
      SRC_REF_POLY,
      SRC_REF_LINE,
      SRC_REF_POINT,
      SRC_SECONDARY_ROUTES,
      SRC_PIPE_LINKS,
      SRC_PIPE_LINK_BENDS,
      SRC_GPS_CIRCLE,
      SRC_ROUTE_HALO,
      SRC_ROUTE_SEGMENTS,
      SRC_RUBBER,
      SRC_REPOS_PREVIEW,
      SRC_REPOS_TETHER,
      SRC_RULER_FILL,
      SRC_RULER_LINE,
      SRC_RULER_PTS,
      SRC_STAKEOUT,
      SRC_INSERT_PREVIEW,
      SRC_CONNECT_SOLID,
      SRC_CONNECT_PREVIEW,
      SRC_CONNECT_BENDS,
      SRC_GPS_DOT,
    ].forEach(addSourceIfMissing);

    if (!map.getLayer('thuylo-cad-bg')) {
      map.addLayer({
        id: 'thuylo-cad-bg',
        type: 'background',
        layout: {
          visibility: hideBasemapRef.current ? 'visible' : 'none',
        },
        paint: {
          'background-color': '#0B1120',
        },
      });
    }
    if (!map.getLayer('thuylo-ref-poly-fill')) {
      map.addLayer({
        id: 'thuylo-ref-poly-fill',
        type: 'fill',
        source: SRC_REF_POLY,
        paint: {
          'fill-color': ['get', 'color'],
          'fill-opacity': ['coalesce', ['get', 'fillOpacity'], 0.14],
        },
      });
    }
    if (!map.getLayer('thuylo-ref-poly-outline')) {
      map.addLayer({
        id: 'thuylo-ref-poly-outline',
        type: 'line',
        source: SRC_REF_POLY,
        filter: ['!=', ['get', 'isDxf'], true],
        paint: {
          'line-color': ['get', 'color'],
          'line-width': ['coalesce', ['get', 'width'], 2],
          'line-dasharray': [2.5, 2],
          'line-opacity': ['coalesce', ['get', 'opacity'], 0.85],
        },
      });
    }
    if (!map.getLayer('thuylo-ref-poly-outline-dxf')) {
      map.addLayer({
        id: 'thuylo-ref-poly-outline-dxf',
        type: 'line',
        source: SRC_REF_POLY,
        filter: ['==', ['get', 'isDxf'], true],
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': ['get', 'color'],
          'line-width': ['coalesce', ['get', 'width'], 2.2],
          'line-opacity': ['coalesce', ['get', 'opacity'], 0.92],
        },
      });
    }
    if (!map.getLayer('thuylo-ref-line')) {
      map.addLayer({
        id: 'thuylo-ref-line',
        type: 'line',
        source: SRC_REF_LINE,
        filter: ['!=', ['get', 'isDxf'], true],
        paint: {
          'line-color': ['get', 'color'],
          'line-width': ['coalesce', ['get', 'width'], 2.5],
          'line-dasharray': [2.5, 2],
          'line-opacity': ['coalesce', ['get', 'opacity'], 0.85],
        },
      });
    }
    if (!map.getLayer('thuylo-ref-line-dxf')) {
      map.addLayer({
        id: 'thuylo-ref-line-dxf',
        type: 'line',
        source: SRC_REF_LINE,
        filter: ['==', ['get', 'isDxf'], true],
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': ['get', 'color'],
          'line-width': ['coalesce', ['get', 'width'], 2.2],
          'line-opacity': ['coalesce', ['get', 'opacity'], 0.92],
        },
      });
    }
    if (!map.getLayer('thuylo-ref-line-dxf-hit')) {
      map.addLayer({
        id: 'thuylo-ref-line-dxf-hit',
        type: 'line',
        source: SRC_REF_LINE,
        filter: ['==', ['get', 'isDxf'], true],
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#000000', 'line-width': 14, 'line-opacity': 0 },
      });
    }
    if (!map.getLayer('thuylo-ref-point')) {
      map.addLayer({
        id: 'thuylo-ref-point',
        type: 'circle',
        source: SRC_REF_POINT,
        filter: ['!=', ['get', 'isTextLabel'], true],
        paint: {
          'circle-radius': 4.5,
          'circle-color': ['get', 'color'],
          'circle-opacity': ['coalesce', ['get', 'opacity'], 0.92],
          'circle-stroke-color': '#FFFFFF',
          'circle-stroke-width': 1.5,
        },
      });
    }
    if (!map.getLayer('thuylo-ref-text')) {
      map.addLayer({
        id: 'thuylo-ref-text',
        type: 'symbol',
        source: SRC_REF_POINT,
        filter: ['==', ['get', 'isTextLabel'], true],
        minzoom: 15,
        layout: {
          'text-field': ['get', 'name'],
          'text-size': 10.5,
          'text-anchor': 'center',
          'text-allow-overlap': false,
          'text-optional': true,
        },
        paint: {
          'text-color': ['get', 'color'],
          'text-halo-color': 'rgba(15, 23, 42, 0.9)',
          'text-halo-width': 1.6,
          'text-opacity': ['coalesce', ['get', 'opacity'], 0.92],
        },
      });
    }
    if (!map.getLayer('thuylo-secondary-routes-halo')) {
      map.addLayer({
        id: 'thuylo-secondary-routes-halo',
        type: 'line',
        source: SRC_SECONDARY_ROUTES,
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#0f172a', 'line-width': 8, 'line-opacity': 0.55 },
      });
    }
    if (!map.getLayer('thuylo-secondary-routes-line')) {
      map.addLayer({
        id: 'thuylo-secondary-routes-line',
        type: 'line',
        source: SRC_SECONDARY_ROUTES,
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': ['get', 'color'], 'line-width': 4.5, 'line-opacity': 0.96 },
      });
    }
    if (!map.getLayer('thuylo-secondary-routes-hit')) {
      map.addLayer({
        id: 'thuylo-secondary-routes-hit',
        type: 'line',
        source: SRC_SECONDARY_ROUTES,
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#000000', 'line-width': 18, 'line-opacity': 0 },
      });
    }
    if (!map.getLayer('thuylo-pipe-links-halo')) {
      map.addLayer({
        id: 'thuylo-pipe-links-halo',
        type: 'line',
        source: SRC_PIPE_LINKS,
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#0f172a', 'line-width': 8, 'line-opacity': 0.62 },
      });
    }
    if (!map.getLayer('thuylo-pipe-links-line')) {
      map.addLayer({
        id: 'thuylo-pipe-links-line',
        type: 'line',
        source: SRC_PIPE_LINKS,
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': ['get', 'color'], 'line-width': ['get', 'width'], 'line-opacity': 0.98 },
      });
    }
    if (!map.getLayer('thuylo-pipe-links-hit')) {
      map.addLayer({
        id: 'thuylo-pipe-links-hit',
        type: 'line',
        source: SRC_PIPE_LINKS,
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#000000', 'line-width': 18, 'line-opacity': 0 },
      });
    }
    if (!map.getLayer('thuylo-pipe-link-bends-layer')) {
      map.addLayer({
        id: 'thuylo-pipe-link-bends-layer',
        type: 'circle',
        source: SRC_PIPE_LINK_BENDS,
        paint: {
          'circle-radius': ['get', 'radius'],
          'circle-color': ['get', 'color'],
          'circle-stroke-color': '#FFFFFF',
          'circle-stroke-width': 1.5,
        },
      });
    }

    if (!map.getLayer('thuylo-gps-circle-fill')) {
      map.addLayer({
        id: 'thuylo-gps-circle-fill',
        type: 'fill',
        source: SRC_GPS_CIRCLE,
        paint: { 'fill-color': '#0EA5E9', 'fill-opacity': 0.16 },
      });
    }
    if (!map.getLayer('thuylo-gps-circle-line')) {
      map.addLayer({
        id: 'thuylo-gps-circle-line',
        type: 'line',
        source: SRC_GPS_CIRCLE,
        paint: { 'line-color': '#38BDF8', 'line-width': 1.5 },
      });
    }
    if (!map.getLayer('thuylo-route-halo-line')) {
      map.addLayer({
        id: 'thuylo-route-halo-line',
        type: 'line',
        source: SRC_ROUTE_HALO,
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#0f172a', 'line-width': 8, 'line-opacity': 0.58 },
      });
    }
    if (!map.getLayer('thuylo-route-seg-line')) {
      map.addLayer({
        id: 'thuylo-route-seg-line',
        type: 'line',
        source: SRC_ROUTE_SEGMENTS,
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': ['get', 'color'], 'line-width': 4.5, 'line-opacity': 0.96 },
      });
    }
    if (!map.getLayer('thuylo-route-seg-hit')) {
      map.addLayer({
        id: 'thuylo-route-seg-hit',
        type: 'line',
        source: SRC_ROUTE_SEGMENTS,
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#000000', 'line-width': 18, 'line-opacity': 0 },
      });
    }
    if (!map.getLayer('thuylo-rubber-line')) {
      map.addLayer({
        id: 'thuylo-rubber-line',
        type: 'line',
        source: SRC_RUBBER,
        paint: {
          'line-color': '#38BDF8',
          'line-width': 2.5,
          'line-dasharray': [2.5, 2],
          'line-opacity': 0.95,
        },
      });
    }
    if (!map.getLayer('thuylo-repos-preview-line')) {
      map.addLayer({
        id: 'thuylo-repos-preview-line',
        type: 'line',
        source: SRC_REPOS_PREVIEW,
        paint: {
          'line-color': '#F59E0B',
          'line-width': 3.5,
          'line-dasharray': [3, 2],
          'line-opacity': 0.95,
        },
      });
    }
    if (!map.getLayer('thuylo-repos-tether-line')) {
      map.addLayer({
        id: 'thuylo-repos-tether-line',
        type: 'line',
        source: SRC_REPOS_TETHER,
        paint: {
          'line-color': '#FACC15',
          'line-width': 2,
          'line-dasharray': [1.5, 1.5],
          'line-opacity': 0.85,
        },
      });
    }
    if (!map.getLayer('thuylo-ruler-fill-layer')) {
      map.addLayer({
        id: 'thuylo-ruler-fill-layer',
        type: 'fill',
        source: SRC_RULER_FILL,
        paint: { 'fill-color': '#F59E0B', 'fill-opacity': 0.18 },
      });
    }
    if (!map.getLayer('thuylo-ruler-line-layer')) {
      map.addLayer({
        id: 'thuylo-ruler-line-layer',
        type: 'line',
        source: SRC_RULER_LINE,
        paint: {
          'line-color': ['get', 'color'],
          'line-width': ['get', 'width'],
          'line-dasharray': [2.5, 2],
          'line-opacity': 0.95,
        },
      });
    }
    if (!map.getLayer('thuylo-ruler-pts-layer')) {
      map.addLayer({
        id: 'thuylo-ruler-pts-layer',
        type: 'circle',
        source: SRC_RULER_PTS,
        paint: {
          'circle-radius': 5,
          'circle-color': '#D97706',
          'circle-stroke-color': '#FFFFFF',
          'circle-stroke-width': 2,
        },
      });
    }
    if (!map.getLayer('thuylo-stakeout-line-layer')) {
      map.addLayer({
        id: 'thuylo-stakeout-line-layer',
        type: 'line',
        source: SRC_STAKEOUT,
        paint: {
          'line-color': '#10B981',
          'line-width': 3,
          'line-dasharray': [3, 2],
          'line-opacity': 0.95,
        },
      });
    }
    if (!map.getLayer('thuylo-insert-preview-layer')) {
      map.addLayer({
        id: 'thuylo-insert-preview-layer',
        type: 'line',
        source: SRC_INSERT_PREVIEW,
        paint: {
          'line-color': ['get', 'color'],
          'line-width': ['get', 'width'],
          'line-dasharray': [2.5, 2],
          'line-opacity': 0.92,
        },
      });
    }
    if (!map.getLayer('thuylo-connect-solid-layer')) {
      map.addLayer({
        id: 'thuylo-connect-solid-layer',
        type: 'line',
        source: SRC_CONNECT_SOLID,
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': '#14B8A6',
          'line-width': 4,
          'line-opacity': 0.98,
        },
      });
    }
    if (!map.getLayer('thuylo-connect-preview-layer')) {
      map.addLayer({
        id: 'thuylo-connect-preview-layer',
        type: 'line',
        source: SRC_CONNECT_PREVIEW,
        paint: {
          'line-color': '#14B8A6',
          'line-width': 3,
          'line-dasharray': [2.5, 2],
          'line-opacity': 0.95,
        },
      });
    }
    if (!map.getLayer('thuylo-connect-bends-layer')) {
      map.addLayer({
        id: 'thuylo-connect-bends-layer',
        type: 'circle',
        source: SRC_CONNECT_BENDS,
        paint: {
          'circle-radius': ['get', 'radius'],
          'circle-color': '#0D9488',
          'circle-stroke-color': '#FFFFFF',
          'circle-stroke-width': 2,
        },
      });
    }
    if (!map.getLayer('thuylo-gps-dot-layer')) {
      map.addLayer({
        id: 'thuylo-gps-dot-layer',
        type: 'circle',
        source: SRC_GPS_DOT,
        paint: {
          'circle-radius': 7,
          'circle-color': '#0284C7',
          'circle-stroke-color': '#FFFFFF',
          'circle-stroke-width': 2.5,
        },
      });
    }

    syncReferenceSources(map, refLayersRef.current);
    syncSecondaryRouteSources(
      map,
      mainPointsRef.current,
      branchesRef.current,
      activeRouteIdRef.current,
      routeColorRef.current,
      selectedSegmentPointIdRef.current
    );
    syncPipeLinkSources(
      map,
      pipeLinksRef.current,
      mainPointsRef.current,
      pointsRef.current,
      branchesRef.current,
      standalonePointsRef.current,
      editingBendsLinkIdRef.current || selectedPipeLinkIdRef.current,
      unifiedGraphRef.current,
      routeColorRef.current
    );
    syncRouteSources(
      map,
      pointsRef.current,
      routeColorRef.current,
      activeRouteIdRef.current,
      selectedSegmentPointIdRef.current,
      unifiedGraphRef.current
    );
    syncPreviewSources(
      map,
      pointsRef.current,
      currentCenter,
      modeRef.current,
      reposRef.current,
      viewOnlyRef.current,
      activeRouteIdRef.current === STANDALONE_ROUTE_ID,
      rulerActiveRef.current,
      Boolean(insertHighlightRef.current),
      connectPipeActiveRef.current,
      unifiedGraphRef.current,
      pipeLinksRef.current,
      editingBendsLinkIdRef.current,
      selectedBendIndexRef.current,
      mainPointsRef.current,
      branchesRef.current,
      standalonePointsRef.current
    );
    if (map.getLayer('thuylo-rubber-line')) {
      map.setPaintProperty('thuylo-rubber-line', 'line-color', routeColorRef.current);
    }
    syncToolOverlays(
      map,
      currentCenter,
      rulerActiveRef.current,
      rulerPointsRef.current,
      stakeoutTargetRef.current,
      insertHighlightRef.current,
      connectPipeActiveRef.current,
      connectFromPointRef.current,
      connectWaypointsRef.current,
      userLocationRef.current
    );
    syncUserLocationSources(map, userLocationRef.current);
  };

  const syncReferenceSources = (map: mapboxgl.Map, layers: ReferenceLayer[]) => {
    const polySrc = map.getSource(SRC_REF_POLY) as mapboxgl.GeoJSONSource | undefined;
    const lineSrc = map.getSource(SRC_REF_LINE) as mapboxgl.GeoJSONSource | undefined;
    const pointSrc = map.getSource(SRC_REF_POINT) as mapboxgl.GeoJSONSource | undefined;
    if (!polySrc || !lineSrc || !pointSrc) return;

    const polys: GeoJSON.Feature[] = [];
    const lines: GeoJSON.Feature[] = [];
    const pts: GeoJSON.Feature[] = [];

    for (const layer of layers) {
      if (!layer.visible) continue;
      const isDxf = layer.format === 'dxf';
      const hiddenSet =
        layer.hiddenSubLayers && layer.hiddenSubLayers.length > 0
          ? new Set(layer.hiddenSubLayers)
          : null;
      const opacity = typeof layer.opacity === 'number' ? layer.opacity : isDxf ? 0.92 : 0.85;
      const width = typeof layer.lineWeight === 'number' ? layer.lineWeight : isDxf ? 2.2 : 2.5;
      const fillOpacity = isDxf ? Math.min(0.1, opacity * 0.1) : 0.14;

      for (const f of layer.features) {
        if (hiddenSet && f.layerName && hiddenSet.has(f.layerName)) continue;
        const color = layer.useOriginalColors && f.color ? f.color : layer.color;
        const commonProps = {
          color,
          name: f.name || layer.name,
          layerName: f.layerName || layer.name,
          isDxf,
          opacity,
          width,
          fillOpacity,
          isTextLabel: Boolean(f.isTextLabel),
        };

        if (f.geometryType === 'Polygon' && f.coordinates.length >= 3) {
          const ring = f.coordinates.map(([lat, lon]) => [lon, lat]);
          const first = ring[0];
          const last = ring[ring.length - 1];
          if (first[0] !== last[0] || first[1] !== last[1]) ring.push(first);
          polys.push({
            type: 'Feature',
            properties: commonProps,
            geometry: { type: 'Polygon', coordinates: [ring] },
          });
        } else if (f.geometryType === 'LineString' && f.coordinates.length >= 2) {
          lines.push({
            type: 'Feature',
            properties: commonProps,
            geometry: { type: 'LineString', coordinates: f.coordinates.map(([lat, lon]) => [lon, lat]) },
          });
        } else if (f.geometryType === 'Point' && f.coordinates.length >= 1) {
          const [lat, lon] = f.coordinates[0];
          pts.push({
            type: 'Feature',
            properties: commonProps,
            geometry: { type: 'Point', coordinates: [lon, lat] },
          });
        }
      }
    }
    polySrc.setData({ type: 'FeatureCollection', features: polys });
    lineSrc.setData({ type: 'FeatureCollection', features: lines });
    pointSrc.setData({ type: 'FeatureCollection', features: pts });
  };

  const syncSecondaryRouteSources = (
    map: mapboxgl.Map,
    mPts: SurveyPoint[] | undefined,
    brs: SurveyBranch[],
    actId: string,
    color: string,
    selectedSegToId: string | null = null
  ) => {
    const src = map.getSource(SRC_SECONDARY_ROUTES) as mapboxgl.GeoJSONSource | undefined;
    if (!src) return;
    const features: GeoJSON.Feature[] = [];
    const pushRouteSegments = (routeId: 'main' | string, pts: SurveyPoint[]) => {
      if (pts.length < 2) return;
      for (let i = 1; i < pts.length; i++) {
        const fromPt = pts[i - 1];
        const toPt = pts[i];
        features.push({
          type: 'Feature',
          properties: {
            color: selectedSegToId === toPt.id ? '#FACC15' : color,
            routeId,
            toPointId: toPt.id,
          },
          geometry: {
            type: 'LineString',
            coordinates: [
              [fromPt.lon, fromPt.lat],
              [toPt.lon, toPt.lat],
            ],
          },
        });
      }
    };
    if (actId !== 'main' && mPts && mPts.length >= 2) {
      pushRouteSegments('main', mPts);
    }
    for (const br of brs) {
      if (br.id === actId || br.points.length < 2) continue;
      pushRouteSegments(br.id, br.points);
    }
    src.setData({ type: 'FeatureCollection', features });
  };

  const syncPipeLinkSources = (
    map: mapboxgl.Map,
    links: SurveyPipeLink[],
    mPts: SurveyPoint[] | undefined,
    activePts: SurveyPoint[],
    brs: SurveyBranch[],
    sPts: SurveyPoint[],
    selectedLinkId: string | null = null,
    isUnified = false,
    defaultRouteColor = '#0EA5E9'
  ) => {
    const src = map.getSource(SRC_PIPE_LINKS) as mapboxgl.GeoJSONSource | undefined;
    const bendsSrc = map.getSource(SRC_PIPE_LINK_BENDS) as mapboxgl.GeoJSONSource | undefined;
    if (!src) return;
    if (!links || links.length === 0) {
      src.setData(emptyFC());
      bendsSrc?.setData(emptyFC());
      return;
    }
    const ptMap = new Map<string, SurveyPoint>();
    for (const p of mPts || []) ptMap.set(p.id, p);
    for (const p of activePts) ptMap.set(p.id, p);
    for (const br of brs) {
      for (const p of br.points) ptMap.set(p.id, p);
    }
    for (const p of sPts) ptMap.set(p.id, p);

    const features: GeoJSON.Feature[] = [];
    const bendFeatures: GeoJSON.Feature[] = [];
    for (const link of links) {
      const fromPt = ptMap.get(link.fromPointId);
      const toPt = ptMap.get(link.toPointId);
      if (!fromPt || !toPt || fromPt.id === toPt.id) continue;
      const isSel = selectedLinkId === link.id;
      const lineColor = isSel
        ? '#FACC15'
        : getPipeDiameterColor(link.diameter) ||
          link.color ||
          (isUnified ? defaultRouteColor : '#14B8A6');
      const coords: [number, number][] = [
        [fromPt.lon, fromPt.lat],
        ...(link.waypoints || []).map((wp) => [wp.lon, wp.lat] as [number, number]),
        [toPt.lon, toPt.lat],
      ];
      features.push({
        type: 'Feature',
        properties: {
          linkId: link.id,
          color: lineColor,
          width: isSel ? 6 : 4.5,
        },
        geometry: {
          type: 'LineString',
          coordinates: coords,
        },
      });
      if (link.waypoints && link.waypoints.length > 0) {
        for (const wp of link.waypoints) {
          bendFeatures.push({
            type: 'Feature',
            properties: {
              color: lineColor,
              radius: isSel ? 4.2 : 2.8,
            },
            geometry: {
              type: 'Point',
              coordinates: [wp.lon, wp.lat],
            },
          });
        }
      }
    }
    src.setData({ type: 'FeatureCollection', features });
    bendsSrc?.setData({ type: 'FeatureCollection', features: bendFeatures });
  };

  const syncRouteSources = (
    map: mapboxgl.Map,
    pts: SurveyPoint[],
    color: string,
    routeId: 'main' | string,
    selectedSegToId: string | null = null,
    isUnified = false
  ) => {
    const haloSrc = map.getSource(SRC_ROUTE_HALO) as mapboxgl.GeoJSONSource | undefined;
    const segSrc = map.getSource(SRC_ROUTE_SEGMENTS) as mapboxgl.GeoJSONSource | undefined;
    if (!haloSrc || !segSrc) return;

    const isStandalone = routeId === STANDALONE_ROUTE_ID;
    if (isUnified || isStandalone || pts.length < 2) {
      haloSrc.setData(emptyFC());
      segSrc.setData(emptyFC());
      return;
    }

    const lineCoords = pts.map((p) => [p.lon, p.lat]);
    haloSrc.setData({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: {},
          geometry: { type: 'LineString', coordinates: lineCoords },
        },
      ],
    });

    const segFeatures: GeoJSON.Feature[] = [];
    for (let i = 1; i < pts.length; i++) {
      const fromPt = pts[i - 1];
      const toPt = pts[i];
      segFeatures.push({
        type: 'Feature',
        properties: {
          color: selectedSegToId === toPt.id ? '#FACC15' : color,
          routeId,
          toPointId: toPt.id,
        },
        geometry: {
          type: 'LineString',
          coordinates: [
            [fromPt.lon, fromPt.lat],
            [toPt.lon, toPt.lat],
          ],
        },
      });
    }

    segSrc.setData({
      type: 'FeatureCollection',
      features: segFeatures,
    });
  };

  const syncPreviewSources = (
    map: mapboxgl.Map,
    pts: SurveyPoint[],
    currentCenter: [number, number],
    currentMode: SurveyMode,
    repos: SurveyPoint | null,
    isViewOnly: boolean,
    isStandalone = false,
    isRuler = false,
    isInsert = false,
    isConnect = false,
    isUnified = false,
    links: SurveyPipeLink[] = [],
    editBendLinkId: string | null = null,
    editBendIdx: number | null = null,
    mPts?: SurveyPoint[],
    brs: SurveyBranch[] = [],
    sPts: SurveyPoint[] = []
  ) => {
    const rubberSrc = map.getSource(SRC_RUBBER) as mapboxgl.GeoJSONSource | undefined;
    const tetherSrc = map.getSource(SRC_REPOS_TETHER) as mapboxgl.GeoJSONSource | undefined;
    const previewSrc = map.getSource(SRC_REPOS_PREVIEW) as mapboxgl.GeoJSONSource | undefined;
    if (!rubberSrc || !tetherSrc || !previewSrc) return;

    if (editBendLinkId && editBendIdx !== null) {
      rubberSrc.setData(emptyFC());
      const targetLink = links.find((l) => l.id === editBendLinkId);
      const wps = targetLink?.waypoints || [];
      if (targetLink && editBendIdx >= 0 && editBendIdx < wps.length) {
        const ptMap = new Map<string, SurveyPoint>();
        for (const p of mPts || []) ptMap.set(p.id, p);
        for (const p of pts) ptMap.set(p.id, p);
        for (const br of brs) for (const p of br.points) ptMap.set(p.id, p);
        for (const p of sPts) ptMap.set(p.id, p);
        const fromPt = ptMap.get(targetLink.fromPointId);
        const toPt = ptMap.get(targetLink.toPointId);
        const curWp = wps[editBendIdx];
        if (fromPt && toPt && curWp) {
          const prevVert = editBendIdx === 0 ? fromPt : wps[editBendIdx - 1];
          const nextVert = editBendIdx === wps.length - 1 ? toPt : wps[editBendIdx + 1];
          tetherSrc.setData({
            type: 'FeatureCollection',
            features: [
              {
                type: 'Feature',
                properties: {},
                geometry: {
                  type: 'LineString',
                  coordinates: [
                    [curWp.lon, curWp.lat],
                    [currentCenter[1], currentCenter[0]],
                  ],
                },
              },
            ],
          });
          previewSrc.setData({
            type: 'FeatureCollection',
            features: [
              {
                type: 'Feature',
                properties: {},
                geometry: {
                  type: 'LineString',
                  coordinates: [
                    [prevVert.lon, prevVert.lat],
                    [currentCenter[1], currentCenter[0]],
                    [nextVert.lon, nextVert.lat],
                  ],
                },
              },
            ],
          });
          return;
        }
      }
      tetherSrc.setData(emptyFC());
      previewSrc.setData(emptyFC());
      return;
    }

    if (repos) {
      rubberSrc.setData(emptyFC());
      tetherSrc.setData({
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: {},
            geometry: {
              type: 'LineString',
              coordinates: [
                [repos.lon, repos.lat],
                [currentCenter[1], currentCenter[0]],
              ],
            },
          },
        ],
      });

      const features: GeoJSON.Feature[] = [];
      if (isUnified) {
        const ptMap = new Map<string, SurveyPoint>();
        for (const p of pts) ptMap.set(p.id, p);
        for (const link of links) {
          if (link.fromPointId === repos.id) {
            const target = link.waypoints && link.waypoints.length > 0
              ? link.waypoints[0]
              : ptMap.get(link.toPointId);
            if (target) {
              features.push({
                type: 'Feature',
                properties: {},
                geometry: {
                  type: 'LineString',
                  coordinates: [
                    [currentCenter[1], currentCenter[0]],
                    [target.lon, target.lat],
                  ],
                },
              });
            }
          } else if (link.toPointId === repos.id) {
            const target = link.waypoints && link.waypoints.length > 0
              ? link.waypoints[link.waypoints.length - 1]
              : ptMap.get(link.fromPointId);
            if (target) {
              features.push({
                type: 'Feature',
                properties: {},
                geometry: {
                  type: 'LineString',
                  coordinates: [
                    [target.lon, target.lat],
                    [currentCenter[1], currentCenter[0]],
                  ],
                },
              });
            }
          }
        }
      } else if (!isStandalone) {
        const idx = pts.findIndex((p) => p.id === repos.id);
        const prevPt = idx > 0 ? pts[idx - 1] : null;
        const nextPt = idx !== -1 && idx < pts.length - 1 ? pts[idx + 1] : null;
        if (prevPt) {
          features.push({
            type: 'Feature',
            properties: {},
            geometry: {
              type: 'LineString',
              coordinates: [
                [prevPt.lon, prevPt.lat],
                [currentCenter[1], currentCenter[0]],
              ],
            },
          });
        }
        if (nextPt) {
          features.push({
            type: 'Feature',
            properties: {},
            geometry: {
              type: 'LineString',
              coordinates: [
                [currentCenter[1], currentCenter[0]],
                [nextPt.lon, nextPt.lat],
              ],
            },
          });
        }
      }
      previewSrc.setData({ type: 'FeatureCollection', features });
      return;
    }

    tetherSrc.setData(emptyFC());
    previewSrc.setData(emptyFC());

    if (isUnified || isStandalone || isViewOnly || isRuler || isInsert || isConnect || Boolean(editBendLinkId) || currentMode !== 'crosshair' || pts.length === 0) {
      rubberSrc.setData(emptyFC());
      return;
    }

    const last = pts[pts.length - 1];
    rubberSrc.setData({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: {},
          geometry: {
            type: 'LineString',
            coordinates: [
              [last.lon, last.lat],
              [currentCenter[1], currentCenter[0]],
            ],
          },
        },
      ],
    });
  };

  const syncUserLocationSources = (
    map: mapboxgl.Map,
    loc: { lat: number; lon: number; accuracy: number } | null
  ) => {
    const circleSrc = map.getSource(SRC_GPS_CIRCLE) as mapboxgl.GeoJSONSource | undefined;
    const dotSrc = map.getSource(SRC_GPS_DOT) as mapboxgl.GeoJSONSource | undefined;
    if (!circleSrc || !dotSrc) return;
    if (!loc) {
      circleSrc.setData(emptyFC());
      dotSrc.setData(emptyFC());
      return;
    }
    circleSrc.setData({
      type: 'FeatureCollection',
      features: [buildGeoJsonCircle(loc.lat, loc.lon, Math.max(2, loc.accuracy))],
    });
    dotSrc.setData({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: {},
          geometry: { type: 'Point', coordinates: [loc.lon, loc.lat] },
        },
      ],
    });
  };

  const syncToolOverlays = (
    map: mapboxgl.Map,
    currentCenter: [number, number],
    isRuler: boolean,
    rPts: { lat: number; lon: number }[],
    stakeout: SurveyPoint | null,
    insertSeg: {
      from: SurveyPoint;
      to: SurveyPoint;
      waypoints?: PipeBendVertex[];
      splitWaypointIndex?: number;
    } | null,
    isConnect: boolean,
    connectFrom: SurveyPoint | null,
    connectWps: PipeBendVertex[],
    loc: { lat: number; lon: number; accuracy: number } | null
  ) => {
    const rulerFillSrc = map.getSource(SRC_RULER_FILL) as mapboxgl.GeoJSONSource | undefined;
    const rulerLineSrc = map.getSource(SRC_RULER_LINE) as mapboxgl.GeoJSONSource | undefined;
    const rulerPtsSrc = map.getSource(SRC_RULER_PTS) as mapboxgl.GeoJSONSource | undefined;
    const stakeoutSrc = map.getSource(SRC_STAKEOUT) as mapboxgl.GeoJSONSource | undefined;
    const insertSrc = map.getSource(SRC_INSERT_PREVIEW) as mapboxgl.GeoJSONSource | undefined;
    const connectSolidSrc = map.getSource(SRC_CONNECT_SOLID) as mapboxgl.GeoJSONSource | undefined;
    const connectSrc = map.getSource(SRC_CONNECT_PREVIEW) as mapboxgl.GeoJSONSource | undefined;
    const connectBendsSrc = map.getSource(SRC_CONNECT_BENDS) as mapboxgl.GeoJSONSource | undefined;

    if (rulerFillSrc && rulerLineSrc && rulerPtsSrc) {
      if (isRuler && rPts.length > 0) {
        const coords = rPts.map((p) => [p.lon, p.lat]);
        if (coords.length >= 3) {
          rulerFillSrc.setData({
            type: 'FeatureCollection',
            features: [
              {
                type: 'Feature',
                properties: {},
                geometry: { type: 'Polygon', coordinates: [[...coords, coords[0]]] },
              },
            ],
          });
        } else {
          rulerFillSrc.setData(emptyFC());
        }
        const lineFeats: GeoJSON.Feature[] = [];
        if (coords.length >= 2) {
          lineFeats.push({
            type: 'Feature',
            properties: { color: '#F59E0B', width: 3.5 },
            geometry: { type: 'LineString', coordinates: coords },
          });
        }
        const lastCoord = coords[coords.length - 1];
        lineFeats.push({
          type: 'Feature',
          properties: { color: '#FBBF24', width: 2.5 },
          geometry: {
            type: 'LineString',
            coordinates: [lastCoord, [currentCenter[1], currentCenter[0]]],
          },
        });
        rulerLineSrc.setData({ type: 'FeatureCollection', features: lineFeats });
        rulerPtsSrc.setData({
          type: 'FeatureCollection',
          features: coords.map((c) => ({
            type: 'Feature',
            properties: {},
            geometry: { type: 'Point', coordinates: c },
          })),
        });
      } else {
        rulerFillSrc.setData(emptyFC());
        rulerLineSrc.setData(emptyFC());
        rulerPtsSrc.setData(emptyFC());
      }
    }

    if (stakeoutSrc) {
      if (stakeout && loc) {
        stakeoutSrc.setData({
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              properties: {},
              geometry: {
                type: 'LineString',
                coordinates: [
                  [loc.lon, loc.lat],
                  [stakeout.lon, stakeout.lat],
                ],
              },
            },
          ],
        });
      } else {
        stakeoutSrc.setData(emptyFC());
      }
    }

    if (insertSrc) {
      if (insertSeg) {
        const wps = insertSeg.waypoints || [];
        const safeSplit = Math.max(0, Math.min(wps.length, insertSeg.splitWaypointIndex ?? 0));
        const fullCoords: [number, number][] = [
          [insertSeg.from.lon, insertSeg.from.lat],
          ...wps.map((w) => [w.lon, w.lat] as [number, number]),
          [insertSeg.to.lon, insertSeg.to.lat],
        ];
        const splitCoords: [number, number][] = [
          [insertSeg.from.lon, insertSeg.from.lat],
          ...wps.slice(0, safeSplit).map((w) => [w.lon, w.lat] as [number, number]),
          [currentCenter[1], currentCenter[0]],
          ...wps.slice(safeSplit).map((w) => [w.lon, w.lat] as [number, number]),
          [insertSeg.to.lon, insertSeg.to.lat],
        ];
        insertSrc.setData({
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              properties: { color: '#FACC15', width: 6.5 },
              geometry: {
                type: 'LineString',
                coordinates: fullCoords,
              },
            },
            {
              type: 'Feature',
              properties: { color: '#10B981', width: 3 },
              geometry: {
                type: 'LineString',
                coordinates: splitCoords,
              },
            },
          ],
        });
      } else {
        insertSrc.setData(emptyFC());
      }
    }

    if (connectSrc) {
      if (isConnect && connectFrom) {
        if (connectWps.length > 0) {
          connectSolidSrc?.setData({
            type: 'FeatureCollection',
            features: [
              {
                type: 'Feature',
                properties: {},
                geometry: {
                  type: 'LineString',
                  coordinates: [
                    [connectFrom.lon, connectFrom.lat],
                    ...connectWps.map((w) => [w.lon, w.lat]),
                  ],
                },
              },
            ],
          });
          connectBendsSrc?.setData({
            type: 'FeatureCollection',
            features: connectWps.map((w, idx) => ({
              type: 'Feature',
              properties: { radius: idx === connectWps.length - 1 ? 5.5 : 4.2 },
              geometry: { type: 'Point', coordinates: [w.lon, w.lat] },
            })),
          });
        } else {
          connectSolidSrc?.setData(emptyFC());
          connectBendsSrc?.setData(emptyFC());
        }

        const lastAnchor: [number, number] =
          connectWps.length > 0
            ? [connectWps[connectWps.length - 1].lon, connectWps[connectWps.length - 1].lat]
            : [connectFrom.lon, connectFrom.lat];

        connectSrc.setData({
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              properties: {},
              geometry: {
                type: 'LineString',
                coordinates: [
                  lastAnchor,
                  [currentCenter[1], currentCenter[0]],
                ],
              },
            },
          ],
        });
      } else {
        connectSolidSrc?.setData(emptyFC());
        connectSrc.setData(emptyFC());
        connectBendsSrc?.setData(emptyFC());
      }
    }
  };

  // Initialize standalone Mapbox GL JS instance ONCE per mount (1 Map Load = 12h session!)
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const token = getMapboxAccessToken();
    if (!token) {
      onFallbackToFreeRef.current?.('Chưa nhập Mapbox Access Token trong Cài đặt → Bản đồ.');
      return;
    }

    mapboxgl.accessToken = token;
    const initialStyle = getMapboxStyleUrl(basemap);
    activeStyleRef.current = initialStyle;

    let map: mapboxgl.Map;
    try {
      map = new mapboxgl.Map({
        container: containerRef.current,
        style: initialStyle,
        projection: 'mercator',
        center: [center[1], center[0]],
        zoom: Math.min(18, Math.max(4, zoom - 1)),
        minZoom: 4,
        maxZoom: 19,
        fadeDuration: 0,
        renderWorldCopies: false,
        attributionControl: true,
        pitchWithRotate: false,
        preserveDrawingBuffer: true,
      });
    } catch {
      onFallbackToFreeRef.current?.('Thiết bị không hỗ trợ WebGL — chuyển về nền miễn phí.');
      return;
    }

    map.addControl(new mapboxgl.ScaleControl({ maxWidth: 110, unit: 'metric' }), 'bottom-left');

    const handleMove = () => {
      const c = map.getCenter();
      setMapCenter([c.lat, c.lng]);
      setBearing(map.getBearing());
      onCenterChangeRef.current(c.lat, c.lng);
    };

    const syncAfterStyle = () => {
      try {
        map.setProjection('mercator');
      } catch {
        // ignore if projection API unavailable
      }
      styleReadyRef.current = true;
      const c = map.getCenter();
      ensureLayersAndSyncData(map, [c.lat, c.lng]);
    };

    let tileErrorCount = 0;
    let hasTriggeredFallback = false;
    const triggerFallback = (reason: string, isAuthError = false) => {
      if (hasTriggeredFallback) return;
      hasTriggeredFallback = true;
      onFallbackToFreeRef.current?.(reason, isAuthError);
    };

    const emitBounds = () => {
      const b = map.getBounds();
      onBoundsChangeRef.current?.({
        north: b.getNorth(),
        south: b.getSouth(),
        east: b.getEast(),
        west: b.getWest(),
      });
    };

    map.on('move', handleMove);
    map.on('moveend', () => {
      handleMove();
      emitBounds();
    });
    map.on('rotate', () => setBearing(map.getBearing()));
    map.on('click', (ev) => {
      setShowLayerMenu(false);
      if (reposRef.current) return;
      const hitLayers = ['thuylo-pipe-links-hit', 'thuylo-route-seg-hit', 'thuylo-secondary-routes-hit'].filter((id) =>
        Boolean(map.getLayer(id))
      );
      if (hitLayers.length > 0) {
        const hit = map.queryRenderedFeatures(ev.point, { layers: hitLayers });
        const props = hit[0]?.properties as { linkId?: string; routeId?: string; toPointId?: string } | undefined;
        if (props?.linkId && onSelectPipeLinkRef.current) {
          onSelectPipeLinkRef.current(props.linkId);
          return;
        }
        if (props?.routeId && props?.toPointId && onSelectSegmentRef.current) {
          onSelectSegmentRef.current(props.routeId, props.toPointId);
          return;
        }
      }

      if (onSelectReferencePointRef.current) {
        const dxfHitLayers = [
          'thuylo-ref-point',
          'thuylo-ref-text',
          'thuylo-ref-line-dxf-hit',
          'thuylo-ref-poly-outline-dxf',
        ].filter((id) => Boolean(map.getLayer(id)));
        if (dxfHitLayers.length > 0) {
          const dxfHit = map.queryRenderedFeatures(ev.point, { layers: dxfHitLayers });
          const feat = dxfHit[0];
          if (feat) {
            const p = feat.properties as { name?: string; layerName?: string; isDxf?: boolean } | undefined;
            if (p?.isDxf) {
              let targetLat = ev.lngLat.lat;
              let targetLon = ev.lngLat.lng;
              if (feat.geometry.type === 'Point') {
                targetLon = feat.geometry.coordinates[0];
                targetLat = feat.geometry.coordinates[1];
              } else if (feat.geometry.type === 'LineString' || feat.geometry.type === 'Polygon') {
                const ring =
                  feat.geometry.type === 'LineString'
                    ? feat.geometry.coordinates
                    : feat.geometry.coordinates[0] || [];
                let bestSq = Infinity;
                for (const c of ring) {
                  const dLat = c[1] - ev.lngLat.lat;
                  const dLon = c[0] - ev.lngLat.lng;
                  const sq = dLat * dLat + dLon * dLon;
                  if (sq < bestSq) {
                    bestSq = sq;
                    if (sq <= 0.00025 * 0.00025) {
                      targetLat = c[1];
                      targetLon = c[0];
                    }
                  }
                }
              }
              onSelectReferencePointRef.current({
                lat: targetLat,
                lon: targetLon,
                label: p.name || 'Điểm DXF',
                layerName: p.layerName,
              });
            }
          }
        }
      }
    });
    map.on('style.load', syncAfterStyle);
    map.on('load', () => {
      map.resize();
      emitBounds();
      if (!styleReadyRef.current) syncAfterStyle();
    });

    map.on('sourcedata', (ev) => {
      if (ev.isSourceLoaded && ev.sourceId && !ev.sourceId.startsWith('thuylo-')) {
        tileErrorCount = 0;
      }
    });

    map.on('error', (ev) => {
      const errObj = (ev as unknown as { error?: { status?: number; message?: string }; sourceId?: string })?.error;
      const status = errObj?.status;
      const msg = (errObj?.message || '').toLowerCase();
      if (msg.includes('abort')) return;

      if (status === 401 || status === 403) {
        triggerFallback('Token Mapbox không hợp lệ hoặc bị giới hạn domain.', true);
        return;
      }

      if (status === 404 || status === 429 || msg.includes('failed to fetch') || msg.includes('network')) {
        tileErrorCount += 1;
        if (tileErrorCount >= 4) {
          triggerFallback('Mapbox GL JS không tải được lớp ảnh v4.', false);
        }
      }
    });

    const rafId = requestAnimationFrame(() => map.resize());
    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            map.resize();
          })
        : null;
    resizeObserver?.observe(containerRef.current);

    mapRef.current = map;
    onMapLoadInitializedRef.current?.();

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
      secondaryMarkersRef.current.forEach((m) => m.remove());
      secondaryMarkersRef.current = [];
      pipeMediaMarkersRef.current.forEach((m) => m.remove());
      pipeMediaMarkersRef.current = [];
      bendEditMarkersRef.current.forEach((m) => m.remove());
      bendEditMarkersRef.current = [];
      tempPinMarkerRef.current?.remove();
      tempPinMarkerRef.current = null;
      styleReadyRef.current = false;
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Switch between Mapbox Hybrid & Mapbox Satellite inside the SAME session (0 extra Map Loads!)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || isMapLockedRef.current) return;
    const desired = getMapboxStyleUrl(basemap);
    if (desired === activeStyleRef.current) return;
    activeStyleRef.current = desired;
    styleReadyRef.current = false;
    map.setStyle(desired);
  }, [basemap]);

  // Freeze / crop current Mapbox viewport into a zero-network local image style while locked
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    let cancelled = false;
    let applyRaf = 0;

    if (isMapLocked && !prevLockedRef.current) {
      prevLockedRef.current = true;
      const customLayerIds = [
        'thuylo-cad-bg',
        'thuylo-ref-poly-fill',
        'thuylo-ref-poly-outline',
        'thuylo-ref-poly-outline-dxf',
        'thuylo-ref-line',
        'thuylo-ref-line-dxf',
        'thuylo-ref-line-dxf-hit',
        'thuylo-ref-point',
        'thuylo-ref-text',
        'thuylo-secondary-routes-halo',
        'thuylo-secondary-routes-line',
        'thuylo-secondary-routes-hit',
        'thuylo-pipe-links-halo',
        'thuylo-pipe-links-line',
        'thuylo-pipe-links-hit',
        'thuylo-pipe-link-bends-layer',
        'thuylo-gps-circle-fill',
        'thuylo-gps-circle-line',
        'thuylo-route-halo-line',
        'thuylo-route-seg-line',
        'thuylo-route-seg-hit',
        'thuylo-rubber-line',
        'thuylo-repos-preview-line',
        'thuylo-repos-tether-line',
        'thuylo-ruler-fill-layer',
        'thuylo-ruler-line-layer',
        'thuylo-ruler-pts-layer',
        'thuylo-stakeout-line-layer',
        'thuylo-insert-preview-layer',
        'thuylo-connect-solid-layer',
        'thuylo-connect-preview-layer',
        'thuylo-connect-bends-layer',
        'thuylo-gps-dot-layer',
      ].filter((id) => Boolean(map.getLayer(id)));

      // Hide vector overlays for 1 clean frame so snapshot captures pure basemap imagery
      for (const id of customLayerIds) {
        try {
          map.setLayoutProperty(id, 'visibility', 'none');
        } catch {
          // ignore
        }
      }

      const captureAndLock = () => {
        if (cancelled || !mapRef.current || !isMapLockedRef.current) return;
        let dataUrl = '';
        try {
          dataUrl = map.getCanvas().toDataURL('image/jpeg', 0.92);
        } catch {
          for (const id of customLayerIds) {
            try {
              map.setLayoutProperty(id, 'visibility', 'visible');
            } catch {
              // ignore
            }
          }
          return;
        }

        const cw = Math.max(1, map.getContainer().clientWidth);
        const ch = Math.max(1, map.getContainer().clientHeight);
        const nw = map.unproject([0, 0]);
        const ne = map.unproject([cw, 0]);
        const se = map.unproject([cw, ch]);
        const sw = map.unproject([0, ch]);
        const imageCoords: [
          [number, number],
          [number, number],
          [number, number],
          [number, number],
        ] = [
          [nw.lng, nw.lat],
          [ne.lng, ne.lat],
          [se.lng, se.lat],
          [sw.lng, sw.lat],
        ];

        const lngs = imageCoords.map((c) => c[0]);
        const lats = imageCoords.map((c) => c[1]);
        const minLng = Math.min(...lngs);
        const maxLng = Math.max(...lngs);
        const minLat = Math.min(...lats);
        const maxLat = Math.max(...lats);
        const padLng = Math.max(0.0001, (maxLng - minLng) * 0.45);
        const padLat = Math.max(0.0001, (maxLat - minLat) * 0.45);
        const lockZoom = map.getZoom();

        const frameGeoJson: GeoJSON.FeatureCollection = {
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              properties: {},
              geometry: {
                type: 'LineString',
                coordinates: [...imageCoords, imageCoords[0]],
              },
            },
          ],
        };

        const lockedStyle: mapboxgl.StyleSpecification = {
          version: 8,
          sources: {
            'thuylo-locked-img': {
              type: 'image',
              url: dataUrl,
              coordinates: imageCoords,
            },
            'thuylo-locked-frame': {
              type: 'geojson',
              data: frameGeoJson,
            },
          },
          layers: [
            {
              id: 'thuylo-locked-bg',
              type: 'background',
              paint: { 'background-color': '#0F172A' },
            },
            {
              id: 'thuylo-locked-raster',
              type: 'raster',
              source: 'thuylo-locked-img',
              paint: { 'raster-fade-duration': 0 },
            },
            {
              id: 'thuylo-locked-frame-line',
              type: 'line',
              source: 'thuylo-locked-frame',
              paint: {
                'line-color': '#38BDF8',
                'line-width': 1.5,
                'line-dasharray': [3, 2.5],
                'line-opacity': 0.85,
              },
            },
          ],
        };

        // Apply style switch cleanly outside the Mapbox render callback
        applyRaf = requestAnimationFrame(() => {
          if (cancelled || !mapRef.current || !isMapLockedRef.current) return;
          activeStyleRef.current = '__locked__';
          styleReadyRef.current = false;
          map.setStyle(lockedStyle);
          map.setMaxBounds([
            [minLng - padLng, minLat - padLat],
            [maxLng + padLng, maxLat + padLat],
          ]);
          map.setMinZoom(Math.max(4, lockZoom - 1));
          map.setMaxZoom(21);
        });
      };

      map.once('render', captureAndLock);
      map.triggerRepaint();

      return () => {
        cancelled = true;
        if (applyRaf) cancelAnimationFrame(applyRaf);
        map.off('render', captureAndLock);
      };
    } else if (!isMapLocked && prevLockedRef.current) {
      prevLockedRef.current = false;
      map.setMaxBounds(null as unknown as mapboxgl.LngLatBoundsLike);
      map.setMinZoom(4);
      map.setMaxZoom(19);
      const liveStyle = getMapboxStyleUrl(basemap);
      activeStyleRef.current = liveStyle;
      styleReadyRef.current = false;
      map.setStyle(liveStyle);
    }
  }, [isMapLocked, basemap]);

  // Toggle Mapbox basemap visibility instantly (0 extra Map Loads) for pure DXF/CAD viewing
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;
    if (map.getLayer('thuylo-cad-bg')) {
      try {
        map.setLayoutProperty('thuylo-cad-bg', 'visibility', hideBasemap ? 'visible' : 'none');
      } catch {
        // ignore
      }
    }
  }, [hideBasemap]);

  // Sync route lines & custom node markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const isStandaloneActive = !unifiedGraph && activeRouteId === STANDALONE_ROUTE_ID;

    if (styleReadyRef.current) {
      syncRouteSources(map, points, routeColor, activeRouteId, selectedSegmentPointId, unifiedGraph);
    }

    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    points.forEach((pt, idx) => {
      const isLast = !isStandaloneActive && idx === points.length - 1;
      const isReposTarget = repositioningPoint?.id === pt.id;
      const isSelected = pt.id === selectedPointId || isReposTarget;
      const el = makeMarkerElement(
        pt,
        isLast,
        isSelected,
        isReposTarget,
        showPointLabels,
        idx === 0,
        isStandaloneActive,
        Boolean(photoPointIds?.has(pt.id)),
        nodeTypes
      );

      el.addEventListener('click', (e) => {
        e.stopPropagation();
        if (reposRef.current) return;
        onSelectPointRef.current(pt);
      });

      const marker = new mapboxgl.Marker({ element: el, anchor: 'center' })
        .setLngLat([pt.lon, pt.lat])
        .addTo(map);
      markersRef.current.push(marker);
    });
  }, [points, activeRouteId, selectedPointId, selectedSegmentPointId, repositioningPoint?.id, showPointLabels, routeColor, photoPointIds, nodeTypes, unifiedGraph]);

  // Sync reference layers & secondary branches
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;
    syncReferenceSources(map, referenceLayers);
  }, [referenceLayers]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (styleReadyRef.current) {
      syncSecondaryRouteSources(
        map,
        mainPoints,
        branches,
        activeRouteId,
        routeColor,
        selectedSegmentPointId
      );
    }

    secondaryMarkersRef.current.forEach((m) => m.remove());
    secondaryMarkersRef.current = [];

    const addRouteMarkers = (
      routeId: 'main' | string,
      routePts: SurveyPoint[],
      isStandaloneLayer = false
    ) => {
      routePts.forEach((pt, idx) => {
        const isLast = !isStandaloneLayer && idx === routePts.length - 1;
        const isSelected = pt.id === selectedPointId;
        const isSpecial = pt.nodeType !== 'normal';
        const el = makeMarkerElement(
          pt,
          isLast,
          isSelected,
          false,
          showPointLabels,
          idx === 0,
          isStandaloneLayer,
          Boolean(photoPointIds?.has(pt.id)),
          nodeTypes
        );
        // Keep inactive route nodes below active route nodes at shared junctions
        el.style.zIndex = isSelected ? '35' : isStandaloneLayer ? '14' : isSpecial ? '8' : '4';

        el.addEventListener('click', (e) => {
          e.stopPropagation();
          if (reposRef.current) return;
          if (onSelectRoutePointRef.current) {
            onSelectRoutePointRef.current(routeId, pt);
          } else {
            onSelectPointRef.current(pt);
          }
        });

        const marker = new mapboxgl.Marker({ element: el, anchor: 'center' })
          .setLngLat([pt.lon, pt.lat])
          .addTo(map);
        secondaryMarkersRef.current.push(marker);
      });
    };

    if (activeRouteId !== 'main' && mainPoints && mainPoints.length > 0) {
      addRouteMarkers('main', mainPoints, false);
    }

    for (const br of branches) {
      if (br.id === activeRouteId || br.points.length === 0) continue;
      addRouteMarkers(br.id, br.points, false);
    }

    if (activeRouteId !== STANDALONE_ROUTE_ID && standalonePoints.length > 0) {
      addRouteMarkers(STANDALONE_ROUTE_ID, standalonePoints, true);
    }
  }, [mainPoints, branches, standalonePoints, activeRouteId, showPointLabels, selectedPointId, selectedSegmentPointId, routeColor, photoPointIds, nodeTypes]);

  // Sync free 2-node connecting pipes, pipe labels, bend-edit markers & pipe media badges
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (styleReadyRef.current) {
      syncPipeLinkSources(
        map,
        pipeLinks,
        mainPoints,
        points,
        branches,
        standalonePoints,
        editingBendsLinkId || selectedPipeLinkId,
        unifiedGraph,
        routeColor
      );
    }

    pipeMediaMarkersRef.current.forEach((m) => m.remove());
    pipeMediaMarkersRef.current = [];
    bendEditMarkersRef.current.forEach((m) => m.remove());
    bendEditMarkersRef.current = [];

    const addMediaBadge = (
      lat: number,
      lon: number,
      count: number,
      accentBorder: string,
      accentText: string,
      offsetY: number,
      onClick: () => void
    ) => {
      const el = document.createElement('div');
      el.style.cssText = `
        cursor:pointer;user-select:none;display:inline-flex;align-items:center;gap:2px;
        background:#0f172a;color:${accentText};border:1.5px solid ${accentBorder};
        border-radius:9999px;padding:1px 5px;font-size:9.5px;font-weight:700;
        font-family:monospace;white-space:nowrap;box-shadow:0 2px 5px rgba(15,23,42,0.45);
        z-index:16;
      `;
      el.textContent = `📷${count}`;
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        if (reposRef.current || editingBendsLinkIdRef.current) return;
        onClick();
      });
      const marker = new mapboxgl.Marker({ element: el, anchor: 'center', offset: [0, offsetY] })
        .setLngLat([lon, lat])
        .addTo(map);
      pipeMediaMarkersRef.current.push(marker);
    };

    const addRouteMediaBadges = (routeId: 'main' | string, routePts: SurveyPoint[]) => {
      if (!pipeMediaCountByKey) return;
      for (let i = 1; i < routePts.length; i++) {
        const fromPt = routePts[i - 1];
        const toPt = routePts[i];
        const count = pipeMediaCountByKey[buildSegmentPipeKey(routeId, toPt.id)] || 0;
        if (count > 0) {
          addMediaBadge(
            (fromPt.lat + toPt.lat) / 2,
            (fromPt.lon + toPt.lon) / 2,
            count,
            '#34d399',
            '#34d399',
            0,
            () => onSelectSegmentRef.current?.(routeId, toPt.id)
          );
        }
      }
    };

    if (!unifiedGraph && pipeMediaCountByKey && Object.keys(pipeMediaCountByKey).length > 0) {
      if (mainPoints && mainPoints.length >= 2) {
        addRouteMediaBadges('main', mainPoints);
      } else if (activeRouteId === 'main' && points.length >= 2) {
        addRouteMediaBadges('main', points);
      }
      for (const br of branches) {
        if (br.points.length >= 2) {
          addRouteMediaBadges(br.id, br.points);
        }
      }
    }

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

      const isEditingThis = editingBendsLinkId === link.id;
      const baseColor =
        getPipeDiameterColor(link.diameter) ||
        link.color ||
        (unifiedGraph ? routeColor : '#14B8A6');
      const mid = getPipeLinkMidpoint(fromPt, toPt, link.waypoints);
      const count = pipeMediaCountByKey?.[buildLinkPipeKey(link.id)] || 0;

      // Interactive U1, U2... bend markers when editing bends on this pipe
      if (isEditingThis && link.waypoints && link.waypoints.length > 0) {
        link.waypoints.forEach((wp, idx) => {
          const isSelBend = selectedBendIndex === idx;
          const el = document.createElement('div');
          el.style.cssText = `
            cursor:pointer;user-select:none;display:inline-flex;align-items:center;justify-content:center;
            min-width:24px;height:24px;padding:0 5px;border-radius:9999px;
            background:${isSelBend ? '#F59E0B' : '#0F172A'};
            color:${isSelBend ? '#0F172A' : '#FFFFFF'};
            border:2.5px solid ${isSelBend ? '#FFFFFF' : '#FACC15'};
            font-family:monospace;font-size:10px;font-weight:800;
            box-shadow:0 2px 6px rgba(15,23,42,0.55);
            z-index:${isSelBend ? 50 : 45};
          `;
          el.textContent = `U${idx + 1}`;
          el.addEventListener('click', (e) => {
            e.stopPropagation();
            onSelectBendVertexRef.current?.(idx);
          });
          const bm = new mapboxgl.Marker({ element: el, anchor: 'center' })
            .setLngLat([wp.lon, wp.lat])
            .addTo(map);
          bendEditMarkersRef.current.push(bm);
        });
      }

      // Live pipe diameter & length label
      if (showPipeLabels && !isEditingThis) {
        const pipeLen = computePipeLinkLength(fromPt, toPt, link.waypoints);
        const labelText = link.diameter
          ? `${link.diameter} · ${pipeLen.toFixed(1)}m`
          : `${pipeLen.toFixed(1)}m`;
        const el = document.createElement('div');
        el.style.cssText = `
          cursor:pointer;user-select:none;display:inline-flex;align-items:center;
          background:rgba(15,23,42,0.88);color:#F8FAFC;
          border:1px solid rgba(255,255,255,0.28);border-left:3.5px solid ${baseColor};
          border-radius:6px;padding:1.5px 6px;font-size:10px;font-weight:700;
          font-family:monospace;white-space:nowrap;box-shadow:0 2px 6px rgba(15,23,42,0.45);
          z-index:15;
        `;
        el.textContent = labelText;
        el.addEventListener('click', (e) => {
          e.stopPropagation();
          if (reposRef.current || editingBendsLinkIdRef.current) return;
          onSelectPipeLinkRef.current?.(link.id);
        });
        const lm = new mapboxgl.Marker({
          element: el,
          anchor: 'center',
          offset: [0, count > 0 ? -15 : 0],
        })
          .setLngLat([mid.lon, mid.lat])
          .addTo(map);
        pipeMediaMarkersRef.current.push(lm);
      }

      if (count > 0) {
        addMediaBadge(
          mid.lat,
          mid.lon,
          count,
          '#14b8a6',
          '#5eead4',
          showPipeLabels && !isEditingThis ? 13 : 0,
          () => onSelectPipeLinkRef.current?.(link.id)
        );
      }
    }
  }, [pipeLinks, mainPoints, points, branches, standalonePoints, activeRouteId, selectedPipeLinkId, pipeMediaCountByKey, unifiedGraph, routeColor, showPipeLabels, editingBendsLinkId, selectedBendIndex]);

  // Sync live rubber-band, reposition & bend-edit preview
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;
    syncPreviewSources(
      map,
      points,
      mapCenter,
      mode,
      repositioningPoint,
      viewOnly,
      activeRouteId === STANDALONE_ROUTE_ID,
      rulerActive,
      Boolean(insertHighlightSegment),
      connectPipeActive,
      unifiedGraph,
      pipeLinks,
      editingBendsLinkId,
      selectedBendIndex,
      mainPoints,
      branches,
      standalonePoints
    );
    if (map.getLayer('thuylo-rubber-line')) {
      map.setPaintProperty('thuylo-rubber-line', 'line-color', routeColor);
    }
  }, [points, mainPoints, branches, standalonePoints, activeRouteId, mapCenter, mode, repositioningPoint, viewOnly, routeColor, rulerActive, insertHighlightSegment, connectPipeActive, unifiedGraph, pipeLinks, editingBendsLinkId, selectedBendIndex]);

  // Sync Ruler, Stakeout, Connect Pipe & Insert preview overlays
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;
    syncToolOverlays(
      map,
      mapCenter,
      rulerActive,
      rulerPoints,
      stakeoutTarget,
      insertHighlightSegment,
      connectPipeActive,
      connectFromPoint,
      connectWaypoints,
      userLocation
    );
  }, [mapCenter, rulerActive, rulerPoints, stakeoutTarget, insertHighlightSegment, connectPipeActive, connectFromPoint, connectWaypoints, userLocation]);

  // Sync GPS user location
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;
    syncUserLocationSources(map, userLocation);
  }, [userLocation]);

  // Temporary Google-Maps-style search coordinate pin (never saved or exported)
  useEffect(() => {
    const map = mapRef.current;
    if (tempPinMarkerRef.current) {
      tempPinMarkerRef.current.remove();
      tempPinMarkerRef.current = null;
    }
    if (!map || !tempPin) return;

    const el = document.createElement('div');
    el.className = 'thuylo-temp-pin-icon';
    el.style.zIndex = '25';
    el.innerHTML = TEMP_PIN_MARKER_HTML;
    if (tempPin.label) {
      el.title = tempPin.label;
    }
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      onSelectTempPinRef.current?.();
    });

    const marker = new mapboxgl.Marker({
      element: el,
      anchor: 'bottom',
    })
      .setLngLat([tempPin.lon, tempPin.lat])
      .addTo(map);
    tempPinMarkerRef.current = marker;

    return () => {
      marker.remove();
      if (tempPinMarkerRef.current === marker) {
        tempPinMarkerRef.current = null;
      }
    };
  }, [tempPin]);

  // Handle recenter requests
  useEffect(() => {
    if (!recenterTrigger || !mapRef.current) return;
    mapRef.current.easeTo({
      center: [recenterTrigger.lon, recenterTrigger.lat],
      zoom: recenterTrigger.zoom !== undefined ? recenterTrigger.zoom - 1 : mapRef.current.getZoom(),
      duration: 450,
    });
  }, [recenterTrigger]);

  // Handle fit route bounds
  useEffect(() => {
    if (!fitTrigger || !mapRef.current || points.length === 0) return;
    if (points.length === 1) {
      mapRef.current.easeTo({ center: [points[0].lon, points[0].lat], zoom: 17, duration: 400 });
      return;
    }
    const bounds = new mapboxgl.LngLatBounds();
    points.forEach((p) => bounds.extend([p.lon, p.lat]));
    mapRef.current.fitBounds(bounds, { padding: 70, maxZoom: 18, duration: 500 });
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

      {/* Optical Center Crosshair Reticle */}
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

      {/* Rotating North Arrow Compass (tap to reset North) */}
      <button
        type="button"
        onClick={() => mapRef.current?.easeTo({ bearing: 0, duration: 300 })}
        title="Xoay về hướng Bắc"
        aria-label="Xoay về hướng Bắc"
        className={`absolute z-10 flex flex-col items-center justify-center rounded-lg bg-slate-900/78 text-white shadow-md backdrop-blur-md ring-1 ring-white/15 transition-all active:scale-95 ${
          isMobileLandscape
            ? 'left-[max(0.5rem,env(safe-area-inset-left))] top-1.5 h-8 w-7'
            : `left-2.5 h-9 w-8 ${showInfoBar ? 'top-[62px]' : 'top-3'}`
        }`}
      >
        <span className="font-mono text-[8px] font-bold leading-none text-sky-300">B</span>
        <svg
          width="13"
          height="15"
          viewBox="0 0 16 18"
          fill="none"
          className="mt-0.5 transition-transform duration-75"
          style={{ transform: `rotate(${-bearing}deg)` }}
        >
          <path d="M8 1L13 15L8 12L3 15L8 1Z" fill="#F8FAFC" />
          <path d="M8 1L13 15L8 12V1Z" fill="#0EA5E9" />
        </svg>
      </button>

      {/* Right-Edge Compact Map Tool Buttons */}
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
                mapRef.current.easeTo({ center: [points[0].lon, points[0].lat], zoom: 17, duration: 400 });
              } else {
                const bounds = new mapboxgl.LngLatBounds();
                points.forEach((p) => bounds.extend([p.lon, p.lat]));
                mapRef.current.fitBounds(bounds, { padding: 60, maxZoom: 18, duration: 450 });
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
              mapRef.current?.easeTo({ center: [lastPoint.lon, lastPoint.lat], zoom: 17, duration: 350 });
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
