import type { LonLat, TimelineKnot } from '../api/types';

const EARTH_RADIUS_MI = 3958.7613;

export function haversineMiles(a: LonLat, b: LonLat): number {
  const toRad = Math.PI / 180;
  const dLat = (b[1] - a[1]) * toRad;
  const dLon = (b[0] - a[0]) * toRad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * toRad) * Math.cos(b[1] * toRad) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_MI * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** A route line with the cumulative mile at every vertex. */
export interface MeasuredLine {
  coords: LonLat[];
  miles: Float64Array;
}

/**
 * Measure a line, scaled so its last vertex sits at `totalMiles`. The geometry the API sends is
 * simplified (slightly shorter than the road), while checkpoint and timeline miles are road miles;
 * scaling keeps them on the same ruler.
 */
export function measureLine(coords: LonLat[], totalMiles?: number): MeasuredLine {
  const miles = new Float64Array(coords.length);
  for (let i = 1; i < coords.length; i++) {
    miles[i] = miles[i - 1] + haversineMiles(coords[i - 1], coords[i]);
  }
  const length = miles[miles.length - 1];
  if (totalMiles !== undefined && length > 0) {
    const k = totalMiles / length;
    for (let i = 0; i < miles.length; i++) miles[i] *= k;
  }
  return { coords, miles };
}

/** Index of the last element <= value in an ascending array (0 when value is below the first). */
function floorIndex(values: ArrayLike<number>, value: number): number {
  let lo = 0;
  let hi = values.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (values[mid] <= value) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** The point `mile` miles along the line, clamped to its ends. */
export function pointAtMile(line: MeasuredLine, mile: number): LonLat {
  const { coords, miles } = line;
  const last = miles.length - 1;
  if (mile <= 0 || last === 0) return coords[0];
  if (mile >= miles[last]) return coords[last];
  const i = floorIndex(miles, mile);
  const span = miles[i + 1] - miles[i];
  const t = span > 0 ? (mile - miles[i]) / span : 0;
  return [lerp(coords[i][0], coords[i + 1][0], t), lerp(coords[i][1], coords[i + 1][1], t)];
}

/** The part of the line between two miles, including interpolated end points. */
export function sliceLine(line: MeasuredLine, fromMile: number, toMile: number): LonLat[] {
  const { coords, miles } = line;
  const out: LonLat[] = [pointAtMile(line, fromMile)];
  for (let i = floorIndex(miles, fromMile) + 1; i < coords.length && miles[i] < toMile; i++) {
    out.push(coords[i]);
  }
  out.push(pointAtMile(line, toMile));
  return out;
}

/**
 * Where the truck is (in road miles) at `unixSeconds`, from the planner's `[mile, time]` knots.
 * Stops appear as two knots with the same mile, so the truck stays put while parked.
 * Returns null before departure and after arrival.
 */
export function mileAtTime(timeline: TimelineKnot[], unixSeconds: number): number | null {
  if (timeline.length === 0) return null;
  const first = timeline[0];
  const last = timeline[timeline.length - 1];
  if (unixSeconds < first[1] || unixSeconds > last[1]) return null;
  let lo = 0;
  let hi = timeline.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (timeline[mid][1] <= unixSeconds) lo = mid;
    else hi = mid - 1;
  }
  if (lo === timeline.length - 1) return last[0];
  const [m0, t0] = timeline[lo];
  const [m1, t1] = timeline[lo + 1];
  return t1 > t0 ? lerp(m0, m1, (unixSeconds - t0) / (t1 - t0)) : m1;
}

/** [[minLon, minLat], [maxLon, maxLat]] of several lines. */
export function boundsOf(lines: LonLat[][]): [LonLat, LonLat] {
  let minLon = Infinity;
  let minLat = Infinity;
  let maxLon = -Infinity;
  let maxLat = -Infinity;
  for (const line of lines) {
    for (const [lon, lat] of line) {
      if (lon < minLon) minLon = lon;
      if (lat < minLat) minLat = lat;
      if (lon > maxLon) maxLon = lon;
      if (lat > maxLat) maxLat = lat;
    }
  }
  return [
    [minLon, minLat],
    [maxLon, maxLat],
  ];
}
