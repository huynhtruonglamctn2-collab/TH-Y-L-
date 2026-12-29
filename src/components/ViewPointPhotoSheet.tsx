import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Download,
  ImageOff,
  Maximize2,
  Pencil,
  X,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import {
  GeoPhoto,
  NodeMeta,
  SurfaceMeta,
  SurveyPoint,
} from '../types/survey';
import { getNodeMeta } from '../utils/nodeTypes';
import { resolveSurfaceShortLabel } from '../utils/surfaces';
import { formatCoordVN, formatLatLon } from '../utils/vn2000';
import { NodeShapeBadge } from './NodeShapeIcon';

interface ViewPointPhotoSheetProps {
  point: SurveyPoint | null;
  routeLabel: string;
  isStandalone?: boolean;
  photos: GeoPhoto[];
  customSurfaces: SurfaceMeta[];
  nodeTypes?: NodeMeta[];
  onClose: () => void;
  onTakePhoto: (point: SurveyPoint) => void;
  onEditPoint: (point: SurveyPoint) => void;
}

export const ViewPointPhotoSheet: React.FC<ViewPointPhotoSheetProps> = ({
  point,
  routeLabel,
  isStandalone = false,
  photos,
  customSurfaces,
  nodeTypes,
  onClose,
  onTakePhoto,
  onEditPoint,
}) => {
  const [activeIndex, setActiveIndex] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const touchStartXRef = useRef<number | null>(null);

  useEffect(() => {
    setActiveIndex(0);
    setLightboxOpen(false);
  }, [point?.id]);

  useEffect(() => {
    if (activeIndex >= photos.length && photos.length > 0) {
      setActiveIndex(photos.length - 1);
    }
  }, [activeIndex, photos.length]);

  if (!point) return null;

  const nodeMeta = getNodeMeta(point.nodeType, nodeTypes);
  const badgeColor = isStandalone && point.nodeType === 'normal' ? '#7C3AED' : nodeMeta.color;
  const badgeShape =
    isStandalone && point.nodeType === 'normal' && nodeMeta.shape === 'circle'
      ? 'square'
      : nodeMeta.shape;
  const activePhoto = photos[activeIndex] || null;
  const surfLabel = resolveSurfaceShortLabel(point.surface, customSurfaces);
  const pipeSummary = [point.diameter, point.material, surfLabel].filter(Boolean).join(' · ');

  const goPrev = () => {
    if (photos.length <= 1) return;
    setActiveIndex((i) => (i - 1 + photos.length) % photos.length);
  };

  const goNext = () => {
    if (photos.length <= 1) return;
    setActiveIndex((i) => (i + 1) % photos.length);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartXRef.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartXRef.current === null || photos.length <= 1) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartXRef.current;
    const dx = endX - touchStartXRef.current;
    touchStartXRef.current = null;
    if (Math.abs(dx) < 36) return;
    if (dx > 0) goPrev();
    else goNext();
  };

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 backdrop-blur-[1px]"
        onClick={onClose}
      >
        <div
          className="w-full max-w-md max-h-[86dvh] overflow-y-auto rounded-t-3xl bg-white px-4 pb-safe pt-2 shadow-2xl"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="mx-auto mb-2 h-1 w-9 rounded-full bg-slate-300" />

          {/* Header */}
          <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <NodeShapeBadge
                shape={badgeShape}
                color={badgeColor}
                label={point.nodeType === 'normal' ? point.name.slice(0, 4) : nodeMeta.code}
                size={36}
              />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <h2 className="truncate text-sm font-bold text-slate-900">{point.name}</h2>
                  <span className="shrink-0 rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                    {routeLabel}
                  </span>
                </div>
                <p className="truncate text-[11px] text-slate-500">
                  {nodeMeta.label}
                  {photos.length > 0 ? ` · ${photos.length} ảnh` : ' · Chưa có ảnh'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
            >
              <X className="h-4.5 w-4.5" />
            </button>
          </div>

          {/* Instant Photo Viewer */}
          <div className="mt-3">
            {activePhoto ? (
              <div className="space-y-2">
                <div
                  className="relative overflow-hidden rounded-2xl bg-slate-950 ring-1 ring-slate-200"
                  onTouchStart={handleTouchStart}
                  onTouchEnd={handleTouchEnd}
                >
                  <button
                    type="button"
                    onClick={() => setLightboxOpen(true)}
                    className="block w-full focus:outline-none"
                    title="Chạm để phóng to toàn màn hình"
                  >
                    <img
                      src={activePhoto.dataUrl}
                      alt={activePhoto.pointName}
                      className="max-h-[40dvh] w-full object-contain"
                    />
                  </button>

                  {photos.length > 1 && (
                    <>
                      <button
                        type="button"
                        onClick={goPrev}
                        aria-label="Ảnh trước"
                        className="absolute left-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-slate-950/65 text-white backdrop-blur-xs active:scale-95"
                      >
                        <ChevronLeft className="h-4.5 w-4.5" />
                      </button>
                      <button
                        type="button"
                        onClick={goNext}
                        aria-label="Ảnh tiếp theo"
                        className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-slate-950/65 text-white backdrop-blur-xs active:scale-95"
                      >
                        <ChevronRight className="h-4.5 w-4.5" />
                      </button>
                    </>
                  )}

                  <div className="pointer-events-none absolute left-2 top-2 rounded-md bg-slate-950/70 px-2 py-0.5 font-mono text-[10px] font-semibold text-white backdrop-blur-xs">
                    {activeIndex + 1} / {photos.length}
                  </div>
                  <button
                    type="button"
                    onClick={() => setLightboxOpen(true)}
                    aria-label="Phóng to ảnh"
                    className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-md bg-slate-950/70 text-white backdrop-blur-xs active:scale-95"
                  >
                    <Maximize2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* Photo caption + quick download */}
                <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-2.5 py-1.5 ring-1 ring-slate-200/70">
                  <div className="min-w-0">
                    <div className="truncate text-[11px] font-semibold text-slate-800">
                      {activePhoto.note || `${activePhoto.pointName} · ${activePhoto.nodeLabel}`}
                    </div>
                    <div className="font-mono text-[9.5px] text-slate-500">
                      {new Date(activePhoto.createdAt).toLocaleString('vi-VN')}
                    </div>
                  </div>
                  <a
                    href={activePhoto.dataUrl}
                    download={`${activePhoto.pointName}_VN2000.jpg`}
                    className="inline-flex h-7.5 shrink-0 items-center gap-1 rounded-lg bg-white px-2.5 text-[11px] font-semibold text-sky-700 ring-1 ring-slate-200 active:bg-slate-100"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Tải ảnh
                  </a>
                </div>

                {/* Thumbnail strip if multiple photos */}
                {photos.length > 1 && (
                  <div className="flex gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
                    {photos.map((ph, idx) => (
                      <button
                        key={ph.id}
                        type="button"
                        onClick={() => setActiveIndex(idx)}
                        className={`relative h-12 w-14 shrink-0 overflow-hidden rounded-lg bg-slate-900 transition ${
                          idx === activeIndex
                            ? 'ring-2 ring-sky-500 ring-offset-1'
                            : 'opacity-65 hover:opacity-100'
                        }`}
                      >
                        <img
                          src={ph.dataUrl}
                          alt={`${ph.pointName} #${idx + 1}`}
                          className="h-full w-full object-cover"
                        />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50 px-4 py-5 text-center">
                <ImageOff className="h-7 w-7 text-slate-300" />
                <p className="mt-1.5 text-xs font-semibold text-slate-700">
                  Cọc {point.name} chưa có ảnh hiện trường
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Chụp hoặc chọn ảnh để gắn trực tiếp vào cọc này.
                </p>
              </div>
            )}
          </div>

          {/* Coordinates & Attribute Summary */}
          <div className="mt-3 space-y-1 rounded-xl bg-slate-50 px-3 py-2 ring-1 ring-slate-200/70">
            <div className="font-mono text-[10.5px] font-semibold tabular-nums text-sky-800">
              VN-2000: X {formatCoordVN(point.northing, 2)} · Y {formatCoordVN(point.easting, 2)}
              {typeof point.elevation === 'number' ? ` · Z ${point.elevation.toFixed(1)}m` : ''}
            </div>
            <div className="font-mono text-[10px] tabular-nums text-slate-500">
              WGS-84: {formatLatLon(point.lat, 6)}, {formatLatLon(point.lon, 6)}
            </div>
            {pipeSummary && (
              <div className="text-[11px] font-medium text-slate-700">
                Đoạn ống: <span className="font-mono font-semibold text-slate-900">{pipeSummary}</span>
              </div>
            )}
            {point.note && (
              <div className="text-[11px] text-slate-600">
                Ghi chú: <span className="text-slate-800">{point.note}</span>
              </div>
            )}
          </div>

          {/* Quick Actions */}
          <div className="mt-3 grid grid-cols-2 gap-2 pb-1">
            <button
              type="button"
              onClick={() => onTakePhoto(point)}
              className="flex h-10 items-center justify-center gap-1.5 rounded-xl bg-sky-600 text-xs font-bold text-white shadow-xs active:scale-[0.98]"
            >
              <Camera className="h-3.5 w-3.5" />
              {photos.length > 0 ? 'Chụp thêm ảnh' : 'Chụp / gắn ảnh'}
            </button>
            <button
              type="button"
              onClick={() => onEditPoint(point)}
              className="flex h-10 items-center justify-center gap-1.5 rounded-xl bg-slate-100 text-xs font-semibold text-slate-800 active:bg-slate-200"
            >
              <Pencil className="h-3.5 w-3.5 text-slate-600" />
              Sửa thông tin cọc
            </button>
          </div>
        </div>
      </div>

      {/* Full-Screen Photo Lightbox */}
      {lightboxOpen && activePhoto && (
        <div
          className="fixed inset-0 z-[70] flex flex-col bg-slate-950/96 text-white"
          onClick={() => setLightboxOpen(false)}
        >
          <div
            className="flex items-center justify-between gap-2 px-4 py-3 pt-safe"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="min-w-0">
              <div className="truncate text-sm font-bold">
                {activePhoto.pointName} · {activeIndex + 1}/{photos.length}
              </div>
              <div className="truncate font-mono text-[10px] text-slate-400">
                {new Date(activePhoto.createdAt).toLocaleString('vi-VN')}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <a
                href={activePhoto.dataUrl}
                download={`${activePhoto.pointName}_VN2000.jpg`}
                className="inline-flex h-8.5 items-center gap-1 rounded-lg bg-white/15 px-3 text-xs font-semibold text-white"
              >
                <Download className="h-3.5 w-3.5" />
                Tải
              </a>
              <button
                type="button"
                onClick={() => setLightboxOpen(false)}
                aria-label="Đóng phóng to"
                className="flex h-8.5 w-8.5 items-center justify-center rounded-lg bg-white/15 text-white"
              >
                <X className="h-4.5 w-4.5" />
              </button>
            </div>
          </div>

          <div
            className="relative flex flex-1 items-center justify-center overflow-hidden p-2"
            onClick={(e) => e.stopPropagation()}
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
          >
            <img
              src={activePhoto.dataUrl}
              alt={activePhoto.pointName}
              className="max-h-full max-w-full object-contain"
            />
            {photos.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={goPrev}
                  aria-label="Ảnh trước"
                  className="absolute left-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur-xs active:scale-95"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  onClick={goNext}
                  aria-label="Ảnh tiếp theo"
                  className="absolute right-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur-xs active:scale-95"
                >
                  <ChevronRight className="h-5 w-5" />
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
};
