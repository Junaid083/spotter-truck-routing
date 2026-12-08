import { describe, expect, it } from 'vitest';
import type { Checkpoint } from '../api/types';
import { measureLine } from './geo';
import { riskSegments } from './routes';

describe('riskSegments', () => {
  const cp = (index: number, mile: number, risk: Checkpoint['risk']) => ({ index, mile, risk }) as Checkpoint;

  it('gives each checkpoint the road halfway to its neighbours', () => {
    const line = measureLine(
      [
        [0, 0],
        [1, 0],
      ],
      50,
    );
    const segs = riskSegments([cp(0, 0, 'LOW'), cp(1, 25, 'HIGH'), cp(2, 50, 'LOW')], line, 50);
    expect(segs.map((s) => s.risk)).toEqual(['LOW', 'HIGH', 'LOW']);
    expect(segs[1].path[0][0]).toBeCloseTo(0.25);
    expect(segs[1].path[segs[1].path.length - 1][0]).toBeCloseTo(0.75);
  });
});
