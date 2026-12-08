import { describe, expect, it } from 'vitest';
import type { HeatmapResponse } from '../api/types';
import {
  bandLabels,
  buildSampler,
  colorOf,
  decodeFrames,
  frameIndex,
  frameValues,
  levelOf,
  renderFrame,
} from './heatmap';
import { RISK_LEVELS } from './risk';

describe('levelOf (mirrors backend risk.py)', () => {
  it('classifies wind with >= at every threshold', () => {
    expect([24.9, 25, 34.9, 35, 45, 54.9, 55].map((v) => levelOf('wind', v))).toEqual([0, 1, 1, 2, 3, 3, 4]);
  });

  it('classifies rain with No Travel only strictly above 1.00 in/hr', () => {
    expect([0.09, 0.1, 0.25, 0.5, 1.0, 1.01].map((v) => levelOf('rain', v))).toEqual([0, 1, 2, 3, 3, 4]);
  });

  it('classifies snow with No Travel only strictly above 3.0 in/hr', () => {
    expect([0.4, 0.5, 1, 2, 3, 3.1].map((v) => levelOf('snow', v))).toEqual([0, 1, 2, 3, 3, 4]);
  });

  it('rounds interpolated risk scores to the nearest level', () => {
    expect([0, 0.49, 0.5, 2.6, 4, 9].map((v) => levelOf('risk', v))).toEqual([0, 0, 1, 3, 4, 4]);
  });
});

describe('colorOf', () => {
  it('uses the shared risk colours', () => {
    expect(colorOf('wind', 40).slice(0, 3)).toEqual(RISK_LEVELS[2].rgb);
    expect(colorOf('rain', 2).slice(0, 3)).toEqual(RISK_LEVELS[4].rgb);
  });

  it('keeps calm values faint and does not rescale per frame', () => {
    const calm = colorOf('wind', 0)[3];
    const breezy = colorOf('wind', 20)[3];
    const moderate = colorOf('wind', 25)[3];
    expect(calm).toBeLessThan(0.1);
    expect(breezy).toBeGreaterThan(calm);
    expect(breezy).toBeLessThan(moderate);
  });
});

describe('frames', () => {
  it('picks the nearest hour and clamps to the frame range', () => {
    expect(frameIndex(0, 49)).toBe(0);
    expect(frameIndex(2.49, 49)).toBe(2);
    expect(frameIndex(2.5, 49)).toBe(3);
    expect(frameIndex(-3, 49)).toBe(0);
    expect(frameIndex(60, 49)).toBe(48);
  });

  it('slices frame-major arrays without copying', () => {
    // 3 points x 2 hours: hour 1 holds 10, 11, 12.
    const values = Float32Array.from([0, 1, 2, 10, 11, 12]);
    const frame = frameValues(values, 1, 3);
    expect(Array.from(frame)).toEqual([10, 11, 12]);
    expect(frame.buffer).toBe(values.buffer);
  });

  it('decodes hundredths of an inch into in/hr', () => {
    const response = {
      risk: [1],
      wind_mph: [30],
      rain_in_hr_x100: [25],
      snow_in_hr_x100: [150],
    } as HeatmapResponse;
    const f = decodeFrames(response);
    expect(f.risk[0]).toBe(1);
    expect(f.wind[0]).toBe(30);
    expect(f.rain[0]).toBeCloseTo(0.25);
    expect(f.snow[0]).toBeCloseTo(1.5);
  });
});

describe('raster', () => {
  // A 2 x 1 grid at 0.5 degree spacing: points at (-100, 40) and (-99.5, 40).
  const points = [-100, 40, -99.5, 40];
  const sampler = buildSampler(points, 2, 0.5);

  it('pads one empty cell around the grid and centres cells on points', () => {
    const [west, south, east, north] = sampler.bounds;
    expect(west).toBeCloseTo(-100.75);
    expect(east).toBeCloseTo(-98.75);
    expect(south).toBeCloseTo(39.25);
    expect(north).toBeCloseTo(40.75);
    expect(sampler.width / sampler.height).toBeCloseTo(4 / 3);
  });

  it('paints a point with its own colour at full coverage', () => {
    const out = new Uint8ClampedArray(sampler.width * sampler.height * 4);
    renderFrame(sampler, Float32Array.from([40, 40]), 'wind', out);
    const scale = sampler.width / 4;
    // Centre pixel of the first point's cell (column 1, row 1 of the padded grid).
    const x = Math.floor(1.5 * scale);
    const y = Math.floor(1.5 * scale);
    const o = (y * sampler.width + x) * 4;
    expect(Array.from(out.slice(o, o + 3))).toEqual(RISK_LEVELS[2].rgb);
    expect(out[o + 3]).toBeGreaterThan(140);
    // The padding corner is empty.
    expect(out[3]).toBe(0);
  });
});

describe('bandLabels', () => {
  it('labels the spec thresholds', () => {
    expect(bandLabels('wind')).toEqual(['<25', '25–35', '35–45', '45–55', '≥55']);
    expect(bandLabels('rain')).toEqual(['<0.10', '0.10–0.25', '0.25–0.50', '0.50–1.00', '>1.00']);
    expect(bandLabels('snow')).toEqual(['<0.50', '0.50–1.00', '1.00–2.00', '2.00–3.00', '>3.00']);
    expect(bandLabels('risk')).toEqual(['Low', 'Moderate', 'High', 'Severe', 'No Travel']);
  });
});
