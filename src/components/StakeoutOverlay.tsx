import { Compass, LocateFixed, Navigation, X } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { NodeMeta, SurveyPoint } from '../types/survey';
import {
  bearingToVietnameseCardinal,
  formatDistance,
  haversineBearingDegrees,
  haversineDistance,
} from '../utils/geometry';
import { getNodeMeta } from '../utils/nodeTypes';
import { formatCoordVN, wgs84ToVN2000 } from '../utils/vn2000';
import { NodeShapeBadge } from './NodeShapeIcon';

interface StakeoutOverlayProps {
  target: SurveyPoint | null;
  userLocation: { lat: number; lon: number; accuracy: number } | null;
  nodeTypes: NodeMeta[];
  centralMeridian: number;
  zone: 3 | 6;
  onFocusTarget: () => void;
  onLocateMe: () => void;
  onClose: () => void;
}

export const StakeoutOverlay: React.FC<StakeoutOverlayProps> = ({
  target,
  userLocation,
  nodeTypes,
  centralMeridian,
  zone,
  onFocusTarget,
  onLocateMe,
  onClose,
}) => {
  const [deviceHeading, setDeviceHeading] = useState<number | null>(null);
  const [needsIosCompassPermission, setNeedsIosCompassPermission] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const DOE = window.DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    return typeof DOE?.requestPermission === 'function';
  });
  const [compassGranted, setCompassGranted] = useState<boolean>(() => !needsIosCompassPermission);

  useEffect(() => {
    if (!target || typeof window === 'undefined' || !compassGranted) {
      setDeviceHeading(null);
      return;
    }

    const handleOrientation = (ev: DeviceOrientationEvent) => {
      const webkitHeading = (ev as DeviceOrientationEvent & { webkitCompassHeading?: number })
        .webkitCompassHeading;
      if (typeof webkitHeading === 'number' && Number.isFinite(webkitHeading)) {
        setDeviceHeading(webkitHeading);
      } else if (typeof ev.alpha === 'number' && Number.isFinite(ev.alpha)) {
        // Standard fallback: alpha is CCW from North
        setDeviceHeading((360 - ev.alpha) % 360);
      }
    };

    window.addEventListener('deviceorientationabsolute', handleOrientation as EventListener, true);
    window.addEventListener('deviceorientation', handleOrientation, true);
    return () => {
      window.removeEventListener(
        'deviceorientationabsolute',
        handleOrientation as EventListener,
        true
      );
      window.removeEventListener('deviceorientation', handleOrientation, true);
    };
  }, [compassGranted, target]);

  const handleRequestIosCompass = async () => {
    try {
      const DOE = window.DeviceOrientationEvent as unknown as {
        requestPermission?: () => Promise<'granted' | 'denied'>;
      };
      if (typeof DOE?.requestPermission === 'function') {
        const res = await DOE.requestPermission();
        if (res === 'granted') {
          setCompassGranted(true);
          setNeedsIosCompassPermission(false);
        }
      }
    } catch {
      // Ignore if permission denied or unsupported
    }
  };

  if (!target) return null;

  const meta = getNodeMeta(target.nodeType, nodeTypes);
  const distMeters = userLocation
    ? haversineDistance(userLocation.lat, userLocation.lon, target.lat, target.lon)
    : null;
  const bearingDeg = userLocation
    ? haversineBearingDegrees(userLocation.lat, userLocation.lon, target.lat, target.lon)
    : null;
  const cardinal = bearingDeg !== null ? bearingToVietnameseCardinal(bearingDeg) : '';
  const arrowAngle =
    bearingDeg !== null
      ? deviceHeading !== null
        ? (bearingDeg - deviceHeading + 360) % 360
        : bearingDeg
      : 0;
  const arrived = distMeters !== null && distMeters <= 3.0;

  let dNorth: number | null = null;
  let dEast: number | null = null;
  if (userLocation) {
    const userVn = wgs84ToVN2000(userLocation.lat, userLocation.lon, centralMeridian, zone);
    dNorth = target.northing - userVn.northing;
    dEast = target.easting - userVn.easting;
  }

  return (
    <div className="pointer-events-auto mx-auto mt-1.5 max-w-md rounded-2xl bg-slate-900/94 p-2.5 text-white shadow-2xl backdrop-blur-md ring-1 ring-emerald-400/50">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onFocusTarget}
          className="flex min-w-0 flex-1 items-center gap-2 text-left"
          title="Chạm để đưa bản đồ tới cọc mục tiêu"
        >
          <NodeShapeBadge shape={meta.shape} color={meta.color} label={meta.code} size={28} />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-xs font-bold text-white">
                Tìm cọc {target.name}
              </span>
              <span className="shrink-0 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[9.5px] font-semibold text-emerald-300 ring-1 ring-emerald-400/35">
                {meta.shortLabel}
              </span>
            </div>
            <div className="truncate font-mono text-[9.5px] text-slate-400">
              X {formatCoordVN(target.northing, 2)} · Y {formatCoordVN(target.easting, 2)}
            </div>
          </div>
        </button>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={onLocateMe}
            aria-label="Cập nhật vị trí GPS"
            title="Cập nhật vị trí GPS"
            className="flex h-7.5 w-7.5 items-center justify-center rounded-lg bg-white/10 text-sky-300 hover:bg-white/20"
          >
            <LocateFixed className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng dẫn đường"
            title="Đóng dẫn đường"
            className="flex h-7.5 w-7.5 items-center justify-center rounded-lg bg-white/10 text-slate-300 hover:bg-white/20"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {userLocation && distMeters !== null && bearingDeg !== null ? (
        <div className="mt-2 flex items-center gap-3 rounded-xl bg-white/[0.06] px-2.5 py-2 ring-1 ring-white/10">
          {/* Compass Arrow */}
          <div
            className={`relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full ring-2 ${
              arrived
                ? 'bg-emerald-500/25 text-emerald-300 ring-emerald-400 animate-pulse'
                : 'bg-sky-500/20 text-sky-300 ring-sky-400/60'
            }`}
          >
            <Navigation
              className="h-5 w-5 transition-transform duration-200"
              style={{ transform: `rotate(${arrowAngle - 45}deg)` }}
            />
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-baseline gap-2">
              <span
                className={`font-mono text-lg font-extrabold tabular-nums leading-none ${
                  arrived ? 'text-emerald-300' : 'text-white'
                }`}
              >
                {formatDistance(distMeters)}
              </span>
              <span className="font-mono text-[10.5px] font-semibold text-sky-300">
                {bearingDeg.toFixed(0)}° {cardinal}
              </span>
              {arrived && (
                <span className="rounded bg-emerald-500 px-1.5 py-0.5 text-[9.5px] font-bold text-slate-950">
                  Đã tới cọc!
                </span>
              )}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-2.5 font-mono text-[10px] text-slate-300">
              {dNorth !== null && dEast !== null && (
                <span>
                  {dNorth >= 0 ? `Bắc +${dNorth.toFixed(1)}m` : `Nam ${Math.abs(dNorth).toFixed(1)}m`}
                  {' · '}
                  {dEast >= 0 ? `Đông +${dEast.toFixed(1)}m` : `Tây ${Math.abs(dEast).toFixed(1)}m`}
                </span>
              )}
              <span className="text-slate-400">±{userLocation.accuracy.toFixed(0)}m</span>
              {needsIosCompassPermission && !compassGranted ? (
                <button
                  type="button"
                  onClick={() => void handleRequestIosCompass()}
                  className="rounded bg-sky-500/25 px-1.5 py-0.5 text-[9.5px] font-bold text-sky-200 ring-1 ring-sky-400/40 active:bg-sky-500/40"
                >
                  Bật la bàn iPhone
                </button>
              ) : (
                deviceHeading === null && (
                  <span className="text-[9.5px] text-amber-300/90">(theo hướng Bắc)</span>
                )
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="mt-2 flex items-center justify-between gap-2 rounded-xl bg-amber-500/15 px-2.5 py-2 text-[11px] text-amber-200 ring-1 ring-amber-400/35">
          <div className="flex items-center gap-1.5">
            <Compass className="h-4 w-4 shrink-0 animate-spin text-amber-300" />
            <span>Đang lấy tín hiệu GPS để dẫn đường tới cọc...</span>
          </div>
          <button
            type="button"
            onClick={onLocateMe}
            className="shrink-0 rounded-lg bg-amber-400 px-2 py-1 text-[10.5px] font-bold text-slate-950"
          >
            Bật GPS
          </button>
        </div>
      )}
    </div>
  );
};
