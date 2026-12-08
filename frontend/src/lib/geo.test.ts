import { describe, expect, it } from 'vitest';
import type { LonLat, TimelineKnot } from '../api/types';
import { boundsOf, haversineMiles, measureLine, mileAtTime, pointAtMile, sliceLine } from './geo';

describe('mileAtTime', () => {
  // Drive 0 -> 100 mi in 2 h, park for 30 min (two knots at mile 100), then 100 -> 150 mi in 1 h.
  const t0 = 1_800_000_000;
  const timeline: TimelineKnot[] = [
    [0, t0],
    [100, t0 + 7200],
    [100, t0 + 9000],
    [150, t0 + 12600],
  ];

  it('is null before departure and after arrival', () => {
    expect(mileAtTime(timeline, t0 - 1)).toBeNull();
    expect(mileAtTime(timeline, t0 + 12601)).toBeNull();
    expect(mileAtTime([], t0)).toBeNull();
  });

  it('interpolates while driving', () => {
    expect(mileAtTime(timeline, t0)).toBe(0);
    expect(mileAtTime(timeline, t0 + 3600)).toBeCloseTo(50);
    expect(mileAtTime(timeline, t0 + 9000 + 1800)).toBeCloseTo(125);
  });

  it('stays put during a stop', () => {
    expect(mileAtTime(timeline, t0 + 7200)).toBe(100);
    expect(mileAtTime(timeline, t0 + 8000)).toBe(100);
    expect(mileAtTime(timeline, t0 + 9000)).toBe(100);
  });

  it('reaches the destination exactly at arrival', () => {
    expect(mileAtTime(timeline, t0 + 12600)).toBe(150);
  });
});

describe('measured lines', () => {
  const line: LonLat[] = [
    [0, 0],
    [1, 0],
    [2, 0],
  ];

  it('measures great-circle miles', () => {
    expect(haversineMiles([0, 0], [1, 0])).toBeCloseTo(69.09, 1);
  });

  it('scales to the road distance so API miles line up with the drawn line', () => {
    const m = measureLine(line, 200);
    expect(Array.from(m.miles)).toEqual([0, 100, 200]);
  });

  it('finds points by mile and clamps at the ends', () => {
    const m = measureLine(line, 200);
    expect(pointAtMile(m, 50)).toEqual([0.5, 0]);
    expect(pointAtMile(m, 150)).toEqual([1.5, 0]);
    expect(pointAtMile(m, -5)).toEqual([0, 0]);
    expect(pointAtMile(m, 999)).toEqual([2, 0]);
  });

  it('slices between two miles, keeping interior vertices', () => {
    const m = measureLine(line, 200);
    expect(sliceLine(m, 50, 150)).toEqual([
      [0.5, 0],
      [1, 0],
      [1.5, 0],
    ]);
    expect(sliceLine(m, 10, 20)).toEqual([
      [0.1, 0],
      [0.2, 0],
    ]);
  });

  it('computes bounds over several lines', () => {
    expect(
      boundsOf([
        [
          [-105, 39],
          [-100, 41],
        ],
        [[-111, 40]],
      ]),
    ).toEqual([
      [-111, 39],
      [-100, 41],
    ]);
  });
});
