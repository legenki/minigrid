import { describe, expect, it } from 'vitest';
import {
  computeCableCost,
  pointToPolylineDistance,
  routeCable,
  samplePolyline,
} from '../src/sim/routing';

describe('routing', () => {
  it('generates orthogonal + 45-degree chamfered polyline with breaker on stub', () => {
    const start = { x: 568, y: 152 };
    const end = { x: 720, y: 360 };
    const res = routeCable(start, end, 0);

    expect(res.points.length).toBeGreaterThanOrEqual(4);
    expect(res.points[0]).toEqual(start);
    expect(res.points[res.points.length - 1]).toEqual(end);
    expect(res.breakerPos).toEqual({ x: 568, y: 178 });
    expect(res.lengthPx).toBeGreaterThan(200);

    // Every segment should be horizontal, vertical, or 45-degree diagonal
    for (let i = 1; i < res.points.length; i++) {
      const dx = Math.abs(res.points[i].x - res.points[i - 1].x);
      const dy = Math.abs(res.points[i].y - res.points[i - 1].y);
      const isOrtho = dx <= 1 || dy <= 1;
      const is45 = Math.abs(dx - dy) <= 2;
      expect(isOrtho || is45).toBe(true);
    }
  });

  it('computes 1.5x cable cost for 32A over 16A', () => {
    const c16 = computeCableCost(200, 16);
    const c32 = computeCableCost(200, 32);
    expect(c16).toBe(50);
    expect(c32).toBe(75);
  });

  it('calculates polyline distance and samples midpoint accurately', () => {
    const pts = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
    ];
    expect(pointToPolylineDistance({ x: 50, y: 5 }, pts)).toBeCloseTo(5, 3);
    expect(samplePolyline(pts, 0.5)).toEqual({ x: 100, y: 0 });
  });
});
