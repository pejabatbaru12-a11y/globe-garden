'use client';

// Minimal line icons — radio.garden style: 1.7px stroke, round caps, no fill
const base = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.7,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
};

export function IcGlobe({ size = 18, ...p }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" {...base} {...p} aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18" />
      <path d="M12 3c2.6 2.7 2.6 15.3 0 18M12 3c-2.6 2.7-2.6 15.3 0 18" />
    </svg>
  );
}

export function IcRadio({ size = 18, ...p }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" {...base} {...p} aria-hidden="true">
      <circle cx="12" cy="12" r="1.7" fill="currentColor" stroke="none" />
      <path d="M8.7 8.7a4.7 4.7 0 0 1 0 6.6M15.3 8.7a4.7 4.7 0 0 1 0 6.6" />
      <path d="M5.9 5.9a8.7 8.7 0 0 1 0 12.2M18.1 5.9a8.7 8.7 0 0 1 0 12.2" />
    </svg>
  );
}

export function IcTv({ size = 18, ...p }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" {...base} {...p} aria-hidden="true">
      <rect x="3" y="7.5" width="18" height="12" rx="2.2" />
      <path d="M8.2 3.2 12 7l3.8-3.8" />
    </svg>
  );
}

export function IcTag({ size = 18, ...p }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" {...base} {...p} aria-hidden="true">
      <path d="M3 3h8.6L21 12.4l-8.6 8.6L3 11.4z" />
      <circle cx="7.8" cy="7.8" r="1.4" />
    </svg>
  );
}

export function IcSearch({ size = 18, ...p }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" {...base} {...p} aria-hidden="true">
      <circle cx="11" cy="11" r="7" />
      <path d="M16.2 16.2 21 21" />
    </svg>
  );
}

export function IcShuffle({ size = 18, ...p }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" {...base} {...p} aria-hidden="true">
      <path d="M3 7h4l10 10h4M3 17h4l10-10h4" />
      <path d="M18 4l3 3-3 3M18 14l3 3-3 3" />
    </svg>
  );
}

export function IcPlay({ size = 18, ...p }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" {...p} aria-hidden="true">
      <path d="M8.5 5.5v13l10.5-6.5z" fill="currentColor" />
    </svg>
  );
}

export function IcPause({ size = 18, ...p }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" {...p} aria-hidden="true">
      <rect x="7" y="5" width="3.4" height="14" rx="1" fill="currentColor" />
      <rect x="13.6" y="5" width="3.4" height="14" rx="1" fill="currentColor" />
    </svg>
  );
}

export function IcClose({ size = 18, ...p }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" {...base} {...p} aria-hidden="true">
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  );
}

export function IcVolume({ size = 18, ...p }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" {...base} {...p} aria-hidden="true">
      <path d="M4 9.5v5h3.5L12 18V6L7.5 9.5H4z" fill="currentColor" stroke="none" />
      <path d="M15.5 9a4.5 4.5 0 0 1 0 6M18 7a8 8 0 0 1 0 10" />
    </svg>
  );
}

export function IcVolumeOff({ size = 18, ...p }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" {...base} {...p} aria-hidden="true">
      <path d="M4 9.5v5h3.5L12 18V6L7.5 9.5H4z" fill="currentColor" stroke="none" />
      <path d="M16 9.5l5 5M21 9.5l-5 5" />
    </svg>
  );
}

export function IcChevron({ size = 18, ...p }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" {...base} {...p} aria-hidden="true">
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}

export function IcFullscreen({ size = 18, ...p }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" {...base} {...p} aria-hidden="true">
      <path d="M4 9V5.5A1.5 1.5 0 0 1 5.5 4H9M15 4h3.5A1.5 1.5 0 0 1 20 5.5V9M20 15v3.5a1.5 1.5 0 0 1-1.5 1.5H15M9 20H5.5A1.5 1.5 0 0 1 4 18.5V15" />
    </svg>
  );
}

export function IcFullscreenExit({ size = 18, ...p }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" {...base} {...p} aria-hidden="true">
      <path d="M9 4v3.5A1.5 1.5 0 0 1 7.5 9H4M20 9h-3.5A1.5 1.5 0 0 1 15 7.5V4M15 20v-3.5a1.5 1.5 0 0 1 1.5-1.5H20M4 15h3.5A1.5 1.5 0 0 1 9 16.5V20" />
    </svg>
  );
}
