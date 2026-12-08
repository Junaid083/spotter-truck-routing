// Map marker icons as inline SVGs, so deck.gl's IconLayer can pack them without extra assets.

export interface MapIcon {
  id: string;
  url: string;
  width: number;
  height: number;
  anchorY: number;
}

function icon(id: string, svg: string, size: number, anchorY = size / 2): MapIcon {
  return {
    id,
    url: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
    width: size,
    height: size,
    anchorY,
  };
}

const NAVY = '#1f3a5f';

export const ORIGIN_ICON = icon(
  'origin',
  `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48">
    <circle cx="24" cy="24" r="17" fill="${NAVY}" stroke="#fff" stroke-width="5"/>
    <circle cx="24" cy="24" r="6" fill="#fff"/></svg>`,
  48,
);

export const DESTINATION_ICON = icon(
  'destination',
  `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48">
    <path d="M24 46 C24 46 7 29 7 18 a17 17 0 0 1 34 0 c0 11-17 28-17 28z" fill="${NAVY}" stroke="#fff" stroke-width="3"/>
    <path d="M18 10 v18 M18 11 h12 l-3 4 l3 4 h-12" fill="#fff" stroke="#fff" stroke-width="2.5" stroke-linejoin="round"/></svg>`,
  48,
  46,
);

/** 30-minute break: pause bars. */
export const BREAK_ICON = icon(
  'break',
  `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 40 40">
    <rect x="4" y="4" width="32" height="32" rx="9" fill="#fff" stroke="${NAVY}" stroke-width="3"/>
    <rect x="14" y="12" width="4" height="16" rx="1.5" fill="${NAVY}"/>
    <rect x="22" y="12" width="4" height="16" rx="1.5" fill="${NAVY}"/></svg>`,
  40,
);

/** 10-hour rest: crescent moon. */
export const REST_ICON = icon(
  'rest',
  `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 40 40">
    <rect x="4" y="4" width="32" height="32" rx="9" fill="${NAVY}" stroke="#fff" stroke-width="3"/>
    <path d="M24 11 a10 10 0 1 0 6 17 a8 8 0 1 1 -6 -17z" fill="#fff"/></svg>`,
  40,
);

function truckIcon(id: string, color: string): MapIcon {
  return icon(
    id,
    `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48">
      <circle cx="24" cy="24" r="20" fill="${color}" stroke="#fff" stroke-width="4"/>
      <rect x="10" y="16" width="17" height="12" rx="1.5" fill="#fff"/>
      <path d="M28 19 h6 l4 5 v4 h-10z" fill="#fff"/>
      <circle cx="16" cy="31" r="3" fill="#fff"/><circle cx="32" cy="31" r="3" fill="#fff"/></svg>`,
    48,
  );
}

/** The selected route's truck stands out; the others are muted like their routes. */
export const TRUCK_ICON = truckIcon('truck', NAVY);
export const TRUCK_MUTED_ICON = truckIcon('truck-muted', '#7d8796');
