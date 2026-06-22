import { describe, expect, it } from 'vitest';
import { palette, makeProjector } from '@/services/replay/shared';

describe('palette', () => {
  it('uses the red accent in dark, blue in light', () => {
    expect(palette('dark').accent).toBe('#ff1a35');
    expect(palette('light').accent).toBe('#2563eb');
  });
});

describe('makeProjector', () => {
  it('returns null for fewer than two points', () => {
    expect(makeProjector([], { x: 0, y: 0, w: 100, h: 100 })).toBeNull();
    expect(makeProjector([[0, 0]], { x: 0, y: 0, w: 100, h: 100 })).toBeNull();
  });

  it('maps every point inside the target rect', () => {
    const proj = makeProjector(
      [
        [0, 0],
        [10, 10],
        [5, 2],
      ],
      { x: 0, y: 0, w: 200, h: 200 },
    );
    expect(proj).not.toBeNull();
    for (const [lon, lat] of [
      [0, 0],
      [10, 10],
      [5, 2],
    ] as Array<[number, number]>) {
      const p = proj!.project(lon, lat);
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.x).toBeLessThanOrEqual(200);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeLessThanOrEqual(200);
    }
  });

  it('inverts latitude (north maps to a smaller y)', () => {
    const proj = makeProjector(
      [
        [0, 0],
        [0, 10],
      ],
      { x: 0, y: 0, w: 100, h: 100 },
    )!;
    const south = proj.project(0, 0);
    const north = proj.project(0, 10);
    expect(north.y).toBeLessThan(south.y);
  });
});
