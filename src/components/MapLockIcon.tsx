import React from 'react';

interface MapLockIconProps {
  locked: boolean;
  className?: string;
}

/** Biểu tượng đơn giản bản đồ gấp kèm ổ khóa ở góc phải dưới */
export const MapLockIcon: React.FC<MapLockIconProps> = ({ locked, className = 'h-4.5 w-4.5' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.9"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    {/* Folded map outline (top + left + bottom-left) */}
    <path d="M3 6.2 8.5 3.5 14.5 6.2 20.5 3.5v6.8" />
    <path d="M3 6.2v12.8l5.5-2.7 2.8 1.4" />
    <path d="M8.5 3.5v12.8" />
    <path d="M14.5 6.2v3.6" />

    {/* Padlock shackle (closed when locked, slightly open when unlocked) */}
    {locked ? (
      <path d="M15.25 14.5v-2a2.25 2.25 0 0 1 4.5 0v2" />
    ) : (
      <path d="M15.25 14.5v-2a2.25 2.25 0 0 1 4.1-1.25" />
    )}

    {/* Padlock body */}
    <rect
      x="13.5"
      y="14.5"
      width="8"
      height="6.2"
      rx="1.5"
      fill={locked ? 'currentColor' : 'none'}
      fillOpacity={locked ? 0.18 : 0}
    />
    {locked && <circle cx="17.5" cy="17.6" r="0.85" fill="currentColor" stroke="none" />}
  </svg>
);

/** Trạng thái nút công cụ cạnh phải: đang bật = trắng đục như hiện tại, không bật = trong suốt hơn */
export const MAP_TOOL_BTN_ACTIVE =
  'bg-white/85 text-slate-900 shadow-md ring-1 ring-white/70 backdrop-blur-md hover:bg-white/95';

export const MAP_TOOL_BTN_IDLE =
  'bg-white/30 text-slate-950/85 shadow-sm ring-1 ring-white/30 backdrop-blur-sm hover:bg-white/55 active:bg-white/85';
