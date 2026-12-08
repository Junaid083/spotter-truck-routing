import type { Place } from '../api/types';

export const MAX_LOAD_LB = 80_000; // US federal gross weight limit without a permit
const MAX_DAYS_AHEAD = 14; // the backend's forecast window

type Field = 'origin' | 'destination' | 'departure' | 'load';
export type TripErrors = Partial<Record<Field, string>>;

export interface TripValues {
  origin: Place | null;
  destination: Place | null;
  departure: string;
  load: string;
}

export function validate(v: TripValues, now = Date.now()): TripErrors {
  const errors: TripErrors = {};
  if (!v.origin) errors.origin = 'Choose a starting place from the list.';
  if (!v.destination) errors.destination = 'Choose a destination from the list.';
  if (
    v.origin &&
    v.destination &&
    Math.abs(v.origin.lat - v.destination.lat) < 1e-3 &&
    Math.abs(v.origin.lon - v.destination.lon) < 1e-3
  ) {
    errors.destination = 'Destination is the same place as the origin.';
  }
  const departure = new Date(v.departure).getTime();
  if (!v.departure || Number.isNaN(departure)) errors.departure = 'Enter a departure date and time.';
  else if (departure < now - 60 * 60 * 1000) errors.departure = 'Departure is in the past.';
  else if (departure > now + MAX_DAYS_AHEAD * 24 * 60 * 60 * 1000) {
    errors.departure = `Departure must be within ${MAX_DAYS_AHEAD} days (forecast range).`;
  }
  const load = Number(v.load);
  if (v.load.trim() === '' || !Number.isFinite(load)) errors.load = 'Enter the load weight in pounds.';
  else if (load < 0 || load > MAX_LOAD_LB) errors.load = `Load must be between 0 and ${MAX_LOAD_LB.toLocaleString()} lb.`;
  return errors;
}

