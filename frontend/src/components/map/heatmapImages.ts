import {
  buildSampler,
  decodeFrames,
  frameValues,
  renderFrame,
  type Metric,
  type MetricFrames,
  type RasterSampler,
} from '../../lib/heatmap';
import type { HeatmapResponse } from '../../api/types';

/**
 * Painting a frame takes about 1.5-3.5 ms (90k-135k px), too slow to repeat on every slider tick,
 * so the cache holds a full pass of one metric (49 frames): at 4 bytes a pixel that is ~18-26 MB,
 * at most ~59 MB for the largest raster buildSampler allows. Switching metric evicts the old one.
 */
type IdleHandle = { cancel: () => void };

/** Run `work` when the browser is idle (falls back to a timeout where requestIdleCallback is missing). */
function whenIdle(work: (deadline: { timeRemaining: () => number }) => void): IdleHandle {
  if (typeof requestIdleCallback === 'function') {
    const id = requestIdleCallback(work, { timeout: 200 });
    return { cancel: () => cancelIdleCallback(id) };
  }
  const id = setTimeout(() => work({ timeRemaining: () => 8 }), 16);
  return { cancel: () => clearTimeout(id) };
}

/** Heatmap frames decoded once, painted to images on demand. */
export class HeatmapImages {
  readonly startMs: number;
  readonly hours: number;
  readonly count: number;
  readonly frames: MetricFrames;
  readonly sampler: RasterSampler;
  private cache = new Map<string, ImageData>();
  private pending: IdleHandle | null = null;

  constructor(response: HeatmapResponse) {
    this.startMs = Date.parse(response.start);
    this.hours = response.hours;
    this.count = response.count;
    this.frames = decodeFrames(response);
    this.sampler = buildSampler(response.points, response.count, response.spacing_deg);
  }

  values(metric: Metric, frame: number): Float32Array {
    return frameValues(this.frames[metric], frame, this.count);
  }

  image(metric: Metric, frame: number): ImageData {
    const key = `${metric}:${frame}`;
    let img = this.cache.get(key);
    if (img) {
      // Re-insert so the Map's order doubles as least-recently-used order.
      this.cache.delete(key);
    } else {
      img = new ImageData(this.sampler.width, this.sampler.height);
      renderFrame(this.sampler, this.values(metric, frame), metric, img.data);
      if (this.cache.size >= this.hours) this.cache.delete(this.cache.keys().next().value!);
    }
    this.cache.set(key, img);
    return img;
  }

  /**
   * Paint every frame of `metric` in idle time, starting at `fromFrame` and wrapping around, so Play
   * and scrubbing find them cached. Replaces any earlier prerender; `cancel()` stops it.
   */
  prerender(metric: Metric, fromFrame: number) {
    this.cancel();
    let done = 0;
    const step = (deadline: { timeRemaining: () => number }) => {
      // At least one frame per callback, then more while a frame (up to ~3.5 ms) still fits.
      do {
        const frame = (fromFrame + done) % this.hours;
        if (!this.cache.has(`${metric}:${frame}`)) {
          const img = new ImageData(this.sampler.width, this.sampler.height);
          renderFrame(this.sampler, this.values(metric, frame), metric, img.data);
          if (this.cache.size >= this.hours) this.cache.delete(this.cache.keys().next().value!);
          this.cache.set(`${metric}:${frame}`, img);
        }
        done++;
      } while (done < this.hours && deadline.timeRemaining() > 4);
      this.pending = done < this.hours ? whenIdle(step) : null;
    };
    this.pending = whenIdle(step);
  }

  cancel() {
    this.pending?.cancel();
    this.pending = null;
  }
}
