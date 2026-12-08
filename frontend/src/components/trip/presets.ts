import type { Place } from '../../api/types';

export interface Preset {
  origin: Place;
  destination: Place;
}

/** One-click demo trips with fixed coordinates (no geocoding needed). */
export const PRESETS: readonly Preset[] = [
  {
    origin: { label: 'Denver, CO', lat: 39.7392, lon: -104.9849 },
    destination: { label: 'Salt Lake City, UT', lat: 40.7608, lon: -111.891 },
  },
  {
    origin: { label: 'Cheyenne, WY', lat: 41.14, lon: -104.8202 },
    destination: { label: 'Omaha, NE', lat: 41.2565, lon: -95.9345 },
  },
  {
    origin: { label: 'Chicago, IL', lat: 41.8781, lon: -87.6298 },
    destination: { label: 'Dallas, TX', lat: 32.7767, lon: -96.797 },
  },
];

export function presetLabel(p: Preset): string {
  const short = (place: Place) => place.label.split(',')[0];
  return `${short(p.origin)} → ${short(p.destination)}`;
}
