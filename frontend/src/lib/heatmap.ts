import type { HeatmapResponse } from '../api/types';
import { RISK_LEVELS } from './risk';

export type Metric = 'risk' | 'wind' | 'rain' | 'snow';

/** The slider covers 48 h from the departure hour, matching the backend's 49 hourly frames. */
export const HOURS_AHEAD = 48;

const HOUR_MS = 3_600_000;
const FORECAST_DAYS = 15; // backend planner.MAX_FORECAST_DAYS: trips must end within this

/**
 * Where the heatmap's 48 hours start, mirroring backend heatmap.window_start: the top of the hour of
 * max(now, departure), moved earlier if needed so the last frame stays inside the forecast range.
 */
export function windowStartMs(departure: string, nowMs: number): number {
  const departureMs = Date.parse(departure);
  const latest = nowMs + FORECAST_DAYS * 24 * HOUR_MS - HOURS_AHEAD * HOUR_MS;
  return Math.floor(Math.min(Math.max(nowMs, departureMs), latest) / HOUR_MS) * HOUR_MS;
}

export interface MetricInfo {
  key: Metric;
  label: string;
  unit: string;
  /** Lower bounds of Moderate, High, Severe and No Travel, from the assessment's rules. */
  thresholds: readonly [number, number, number, number];
  /** How to print a value of this metric. */
  format: (value: number) => string;
}

export const METRICS: Record<Metric, MetricInfo> = {
  risk: {
    key: 'risk',
    label: 'Risk',
    unit: '',
    thresholds: [1, 2, 3, 4],
    format: (v) => RISK_LEVELS[Math.round(v)]?.label ?? String(v),
  },
  wind: { key: 'wind', label: 'Wind', unit: 'mph', thresholds: [25, 35, 45, 55], format: (v) => `${Math.round(v)}` },
  rain: {
    key: 'rain',
    label: 'Rain',
    unit: 'in/hr',
    thresholds: [0.1, 0.25, 0.5, 1.0],
    format: (v) => v.toFixed(2),
  },
  snow: { key: 'snow', label: 'Snow', unit: 'in/hr', thresholds: [0.5, 1, 2, 3], format: (v) => v.toFixed(2) },
};

/**
 * Risk level (0 Low .. 4 No Travel) of one metric value, mirroring backend/trips/services/risk.py:
 * a value at a lower bound belongs to the higher level, except that rain and snow only become
 * No Travel strictly above 1.00 and 3.00 in/hr. Load rules are not applied (they only affect the
 * combined Risk metric, which comes from the backend already classified).
 */
export function levelOf(metric: Metric, value: number): number {
  if (metric === 'risk') return Math.max(0, Math.min(4, Math.round(value)));
  const [moderate, high, severe, noTravel] = METRICS[metric].thresholds;
  const strictTop = metric !== 'wind';
  if (strictTop ? value > noTravel : value >= noTravel) return 4;
  if (value >= severe) return 3;
  if (value >= high) return 2;
  if (value >= moderate) return 1;
  return 0;
}

/** Band labels from the metric's thresholds, e.g. wind: "<25", "25–35", ..., "≥55". */
export function bandLabels(metric: Metric): string[] {
  if (metric === 'risk') return RISK_LEVELS.map((l) => l.label);
  const { thresholds: t, format } = METRICS[metric];
  const f = (v: number) => (metric === 'wind' ? String(v) : format(v));
  // Wind is No Travel at >= 55; rain and snow only strictly above their top threshold.
  const top = metric === 'wind' ? `≥${f(t[3])}` : `>${f(t[3])}`;
  return [`<${f(t[0])}`, `${f(t[0])}–${f(t[1])}`, `${f(t[1])}–${f(t[2])}`, `${f(t[2])}–${f(t[3])}`, top];
}

/** Nearest forecast frame to a fractional hour offset, the way the backend picks forecast hours. */
export function frameIndex(hourOffset: number, hours: number): number {
  return Math.max(0, Math.min(hours - 1, Math.round(hourOffset)));
}

/** Per-metric values in natural units (mph, in/hr, risk score), still frame-major. */
export type MetricFrames = Record<Metric, Float32Array>;

export function decodeFrames(h: HeatmapResponse): MetricFrames {
  const scaled = (values: number[], k: number) => Float32Array.from(values, (v) => v * k);
  return {
    risk: Float32Array.from(h.risk),
    wind: Float32Array.from(h.wind_mph),
    rain: scaled(h.rain_in_hr_x100, 0.01),
    snow: scaled(h.snow_in_hr_x100, 0.01),
  };
}

/** The values of one frame, as a view into the frame-major array (no copy). */
export function frameValues(values: Float32Array, frame: number, count: number): Float32Array {
  return values.subarray(frame * count, (frame + 1) * count);
}

export function maxOf(values: Float32Array): number {
  let max = 0;
  for (let i = 0; i < values.length; i++) if (values[i] > max) max = values[i];
  return max;
}

/**
 * How to turn the API's sparse point grid into a smooth raster. Grid points sit at multiples of
 * `spacing_deg` but only inside the route corridor, so the grid has holes around it.
 *
 * Values are upsampled with Catmull-Rom splines, which pass exactly through every grid value (so
 * a peak is never smoothed away) yet give round contours instead of blocky cells. Opacity fades
 * with how much of a pixel the corridor covers, so the field ends softly at the corridor's edge.
 */
export interface RasterSampler {
  width: number;
  height: number;
  /** [west, south, east, north] of the image, in degrees. */
  bounds: [number, number, number, number];
  /** Grid size in nodes, including one empty node of padding on every side. */
  cols: number;
  rows: number;
  /** API point index at each grid node (row-major, south row first), or -1 where there is none. */
  nodes: Int32Array;
  /** Per image column / row: first of 4 grid nodes and their 4 spline weights. */
  xBase: Int32Array;
  xWeights: Float32Array;
  yBase: Int32Array;
  yWeights: Float32Array;
  /** 0..1 per pixel: how much of it lies inside the corridor. */
  coverage: Float32Array;
}

const TARGET_WIDTH_PX = 512;
const MAX_PIXELS = 300_000;

function catmullRom(t: number): [number, number, number, number] {
  const t2 = t * t;
  const t3 = t2 * t;
  return [(-t + 2 * t2 - t3) / 2, (2 - 5 * t2 + 3 * t3) / 2, (t + 4 * t2 - 3 * t3) / 2, (-t2 + t3) / 2];
}

/** Cubic B-spline: smoother than Catmull-Rom and never overshoots, but doesn't pass through nodes. */
function bSpline(t: number): [number, number, number, number] {
  const t2 = t * t;
  const t3 = t2 * t;
  const u = 1 - t;
  return [(u * u * u) / 6, (3 * t3 - 6 * t2 + 4) / 6, (-3 * t3 + 3 * t2 + 3 * t + 1) / 6, t3 / 6];
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** Spline taps for each output pixel along one axis of `nodes` grid nodes upsampled by `scale`. */
function axisTaps(pixels: number, nodes: number, scale: number, flip: boolean) {
  const base = new Int32Array(pixels);
  const weights = new Float32Array(pixels * 4);
  const smooth = new Float32Array(pixels * 4);
  for (let k = 0; k < pixels; k++) {
    const g = (k + 0.5) / scale - 0.5;
    const p = flip ? nodes - 1 - g : g; // image rows run north to south, grid rows south to north
    const i = Math.floor(p);
    base[k] = i - 1;
    weights.set(catmullRom(p - i), k * 4);
    smooth.set(bSpline(p - i), k * 4);
  }
  return { base, weights, smooth };
}

/** Separable 4x4 filter of a cols x rows grid into a width x height image. */
function upsample(
  grid: Float32Array,
  cols: number,
  rows: number,
  x: { base: Int32Array; w: Float32Array },
  y: { base: Int32Array; w: Float32Array },
): Float32Array {
  const width = x.base.length;
  const height = y.base.length;
  const clampCol = (c: number) => (c < 0 ? 0 : c >= cols ? cols - 1 : c);
  const clampRow = (r: number) => (r < 0 ? 0 : r >= rows ? rows - 1 : r);
  const across = new Float32Array(rows * width);
  for (let r = 0; r < rows; r++) {
    for (let px = 0; px < width; px++) {
      let v = 0;
      for (let k = 0; k < 4; k++) v += x.w[px * 4 + k] * grid[r * cols + clampCol(x.base[px] + k)];
      across[r * width + px] = v;
    }
  }
  const out = new Float32Array(width * height);
  for (let py = 0; py < height; py++) {
    for (let px = 0; px < width; px++) {
      let v = 0;
      for (let k = 0; k < 4; k++) v += y.w[py * 4 + k] * across[clampRow(y.base[py] + k) * width + px];
      out[py * width + px] = v;
    }
  }
  return out;
}

export function buildSampler(points: ArrayLike<number>, count: number, spacing: number): RasterSampler {
  let minLon = Infinity;
  let minLat = Infinity;
  for (let p = 0; p < count; p++) {
    minLon = Math.min(minLon, points[2 * p]);
    minLat = Math.min(minLat, points[2 * p + 1]);
  }
  const col = (p: number) => Math.round((points[2 * p] - minLon) / spacing) + 1;
  const row = (p: number) => Math.round((points[2 * p + 1] - minLat) / spacing) + 1;
  let cols = 0;
  let rows = 0;
  for (let p = 0; p < count; p++) {
    cols = Math.max(cols, col(p) + 2);
    rows = Math.max(rows, row(p) + 2);
  }
  const nodes = new Int32Array(cols * rows).fill(-1);
  for (let p = 0; p < count; p++) nodes[row(p) * cols + col(p)] = p;

  let scale = Math.max(2, Math.floor(TARGET_WIDTH_PX / cols));
  while (scale > 1 && cols * rows * scale * scale > MAX_PIXELS) scale--;
  const width = cols * scale;
  const height = rows * scale;
  const x = axisTaps(width, cols, scale, false);
  const y = axisTaps(height, rows, scale, true);

  // Coverage: the node mask smoothed with a B-spline, so the corridor edge is round, not stepped.
  const mask = Float32Array.from(nodes, (n) => (n >= 0 ? 1 : 0));
  const smoothMask = upsample(mask, cols, rows, { base: x.base, w: x.smooth }, { base: y.base, w: y.smooth });
  const coverage = smoothMask.map((m) => smoothstep(0.3, 0.6, m));

  const west = minLon - 1.5 * spacing;
  const south = minLat - 1.5 * spacing;
  return {
    width,
    height,
    bounds: [west, south, west + cols * spacing, south + rows * spacing],
    cols,
    rows,
    nodes,
    xBase: x.base,
    xWeights: x.weights,
    yBase: y.base,
    yWeights: y.weights,
    coverage,
  };
}

/**
 * Grid values with the holes outside the corridor filled from their neighbours (two rings deep,
 * the reach of the spline), so the spline has data to work with right up to the corridor edge.
 */
function filledGrid(s: RasterSampler, values: Float32Array): Float32Array {
  const { cols, rows, nodes } = s;
  const grid = new Float32Array(cols * rows);
  let known = new Uint8Array(cols * rows);
  for (let i = 0; i < nodes.length; i++) {
    if (nodes[i] >= 0) {
      grid[i] = values[nodes[i]];
      known[i] = 1;
    }
  }
  for (let ring = 0; ring < 2; ring++) {
    const next = known.slice();
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c;
        if (known[i]) continue;
        let sum = 0;
        let n = 0;
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            const rr = r + dr;
            const cc = c + dc;
            if (rr < 0 || cc < 0 || rr >= rows || cc >= cols || !known[rr * cols + cc]) continue;
            sum += grid[rr * cols + cc];
            n++;
          }
        }
        if (n > 0) {
          grid[i] = sum / n;
          next[i] = 1;
        }
      }
    }
    known = next;
  }
  return grid;
}

/** Opacity per level: Low stays faint so a calm frame looks calm. */
const LEVEL_ALPHA = [0, 0.55, 0.62, 0.7, 0.78];
const LOW_ALPHA_MIN = 0.08;
const LOW_ALPHA_MAX = 0.3;
const RISK_LOW_ALPHA = 0.16;

/** Colour of one value: risk-level colour, with Low fading in toward the Moderate threshold. */
export function colorOf(metric: Metric, value: number): [number, number, number, number] {
  const level = levelOf(metric, value);
  const [r, g, b] = RISK_LEVELS[level].rgb;
  if (level > 0) return [r, g, b, LEVEL_ALPHA[level]];
  if (metric === 'risk') return [r, g, b, RISK_LOW_ALPHA];
  const t = Math.max(0, Math.min(1, value / METRICS[metric].thresholds[0]));
  return [r, g, b, LOW_ALPHA_MIN + (LOW_ALPHA_MAX - LOW_ALPHA_MIN) * t];
}

const AA_OFFSETS = [-0.375, -0.125, 0.125, 0.375];

/**
 * Everything `colorOf` needs for one metric, precomputed so painting a pixel allocates nothing:
 * the level thresholds and, per level, RGB and opacity (level 0's opacity is the ramp's start).
 */
interface ColorTable {
  metric: Metric;
  /** Lower bounds of levels 1..4; for risk, unused (levels come from rounding). */
  t0: number;
  t1: number;
  t2: number;
  t3: number;
  /** Rain and snow are No Travel only strictly above the top threshold. */
  strictTop: boolean;
  /** 5 levels x [r, g, b, alpha]. */
  rgba: Float64Array;
}

const COLOR_TABLES = {} as Record<Metric, ColorTable>;

function colorTable(metric: Metric): ColorTable {
  let table = COLOR_TABLES[metric];
  if (!table) {
    const [t0, t1, t2, t3] = METRICS[metric].thresholds;
    const rgba = new Float64Array(20);
    RISK_LEVELS.forEach(({ rgb }, level) => {
      // Level 0's opacity is the start of the fade-in ramp (risk: flat), finished per pixel.
      const alpha = level > 0 ? LEVEL_ALPHA[level] : metric === 'risk' ? RISK_LOW_ALPHA : LOW_ALPHA_MIN;
      rgba.set([...rgb, alpha], level * 4);
    });
    table = { metric, t0, t1, t2, t3, strictTop: metric !== 'wind', rgba };
    COLOR_TABLES[metric] = table;
  }
  return table;
}

/**
 * Paint one pixel: the colour of `v` averaged over the value range `fw` it spans (anti-aliased band
 * edges), scaled by corridor `cover`. Same result as averaging `colorOf` at each AA offset.
 */
function paintPixel(t: ColorTable, v: number, fw: number, cover: number, out: Uint8ClampedArray, o: number) {
  const { rgba } = t;
  const risk = t.metric === 'risk';
  let r = 0;
  let g = 0;
  let bl = 0;
  let al = 0;
  for (let k = 0; k < 4; k++) {
    const x = v + AA_OFFSETS[k] * fw;
    let level: number;
    if (risk) level = Math.max(0, Math.min(4, Math.round(x)));
    else if (t.strictTop ? x > t.t3 : x >= t.t3) level = 4;
    else if (x >= t.t2) level = 3;
    else if (x >= t.t1) level = 2;
    else if (x >= t.t0) level = 1;
    else level = 0;
    const j = level * 4;
    let ca = rgba[j + 3];
    if (level === 0 && !risk) ca = LOW_ALPHA_MIN + (LOW_ALPHA_MAX - LOW_ALPHA_MIN) * Math.max(0, Math.min(1, x / t.t0));
    r += rgba[j] * ca;
    g += rgba[j + 1] * ca;
    bl += rgba[j + 2] * ca;
    al += ca;
  }
  out[o] = r / al;
  out[o + 1] = g / al;
  out[o + 2] = bl / al;
  out[o + 3] = Math.round((255 * al * cover) / AA_OFFSETS.length);
}

/** Paint one frame into an RGBA buffer of `sampler.width * sampler.height * 4` bytes. */
export function renderFrame(s: RasterSampler, values: Float32Array, metric: Metric, out: Uint8ClampedArray) {
  const { cols, rows, width, height, xBase, yBase, coverage } = s;
  const grid = filledGrid(s, values);
  const field = upsample(grid, cols, rows, { base: xBase, w: s.xWeights }, { base: yBase, w: s.yWeights });
  const clampCol = (c: number) => (c < 0 ? 0 : c >= cols ? cols - 1 : c);
  const clampRow = (r: number) => (r < 0 ? 0 : r >= rows ? rows - 1 : r);
  const table = colorTable(metric);

  out.fill(0);
  for (let py = 0; py < height; py++) {
    const r1 = clampRow(yBase[py] + 1);
    const r2 = clampRow(yBase[py] + 2);
    for (let px = 0; px < width; px++) {
      const cover = coverage[py * width + px];
      if (cover === 0) continue;
      // Clamp to the surrounding four nodes' range: splines overshoot next to sharp changes.
      const c1 = clampCol(xBase[px] + 1);
      const c2 = clampCol(xBase[px] + 2);
      const a = grid[r1 * cols + c1];
      const b = grid[r1 * cols + c2];
      const c = grid[r2 * cols + c1];
      const d = grid[r2 * cols + c2];
      const i = py * width + px;
      const lo = a < b ? (a < c ? (a < d ? a : d) : c < d ? c : d) : b < c ? (b < d ? b : d) : c < d ? c : d;
      const hi = a > b ? (a > c ? (a > d ? a : d) : c > d ? c : d) : b > c ? (b > d ? b : d) : c > d ? c : d;
      const f = field[i];
      const v = f < lo ? lo : f > hi ? hi : f;
      // Anti-alias band edges: average the colour over the value range this pixel spans
      // (the local gradient, like a shader's fwidth), so contours aren't stair-stepped.
      const fw = Math.abs(field[px + 1 < width ? i + 1 : i - 1] - f) + Math.abs(field[py + 1 < height ? i + width : i - width] - f);
      paintPixel(table, v, fw, cover, out, i * 4);
    }
  }
}
