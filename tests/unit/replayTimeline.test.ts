import { describe, expect, it } from 'vitest';
import { buildTimeline } from '@/services/replay/timeline';
import type { TripSample } from '@/db/schema';

/** Build a straight west→east line of samples (lon 0..N-1, lat 0), with
 *  an optional high-G spike at one index to exercise the time-warp. */
function lineSamples(
  n: number,
  opts: { gAtIndex?: number; gValue?: number; speedMps?: number } = {},
): TripSample[] {
  const out: TripSample[] = [];
  for (let i = 0; i < n; i++) {
    out.push({
      ts: i * 1000,
      lat: 0,
      lon: i,
      accuracy: 5,
      speedMps: opts.speedMps ?? 10,
      headingDeg: 90,
      altitudeM: null,
      gx: i === opts.gAtIndex ? (opts.gValue ?? 9) : 0,
      gy: 0,
      gz: null,
    });
  }
  return out;
}

describe('buildTimeline', () => {
  it('returns null for fewer than two positioned samples', () => {
    expect(buildTimeline([])).toBeNull();
    expect(buildTimeline(lineSamples(1))).toBeNull();
  });

  it('produces the requested frame count', () => {
    const tl = buildTimeline(lineSamples(11), { frameCount: 50 });
    expect(tl).not.toBeNull();
    expect(tl!.frames).toHaveLength(50);
  });

  it('anchors the first and last frames to the drive endpoints', () => {
    const tl = buildTimeline(lineSamples(11), { frameCount: 101 })!;
    expect(tl.frames[0]!.lon).toBeCloseTo(0, 5);
    expect(tl.frames[100]!.lon).toBeCloseTo(10, 5);
  });

  it('uniform compression (gGain 0) puts the midpoint at the middle', () => {
    const tl = buildTimeline(lineSamples(11), { frameCount: 101, gGain: 0 })!;
    expect(tl.frames[50]!.lon).toBeGreaterThan(4.5);
    expect(tl.frames[50]!.lon).toBeLessThan(5.5);
  });

  it('G-aware warp lingers on an early corner (midpoint lags behind)', () => {
    // High-G spike near the START of the drive. With the warp, the clip
    // spends more time getting through the early corner, so the
    // half-way frame hasn't progressed as far down the road as uniform.
    const samples = lineSamples(11, { gAtIndex: 2, gValue: 9.8 });
    const uniform = buildTimeline(samples, { frameCount: 101, gGain: 0 })!;
    const warped = buildTimeline(samples, { frameCount: 101, gGain: 6 })!;
    expect(uniform.frames[50]!.lon).toBeGreaterThan(4.5);
    expect(warped.frames[50]!.lon).toBeLessThan(4);
    expect(warped.frames[50]!.lon).toBeLessThan(uniform.frames[50]!.lon);
  });

  it('degrades to uniform when there is no motion data', () => {
    // No G anywhere → every segment weighs the same → uniform.
    const tl = buildTimeline(lineSamples(11), { frameCount: 101, gGain: 6 })!;
    expect(tl.frames[50]!.lon).toBeGreaterThan(4.5);
    expect(tl.frames[50]!.lon).toBeLessThan(5.5);
  });

  it('reports peak G and top speed over the drive', () => {
    const samples = lineSamples(6, { gAtIndex: 3, gValue: 8 });
    samples[4]!.speedMps = 42;
    const tl = buildTimeline(samples)!;
    expect(tl.peakG).toBeCloseTo(8, 5);
    expect(tl.topSpeedMps).toBe(42);
  });

  it('handles a degenerate single-point drive without throwing', () => {
    const dup: TripSample[] = [
      { ts: 0, lat: 1, lon: 1, accuracy: 5, speedMps: 0, headingDeg: 0, altitudeM: null, gx: 0, gy: 0, gz: null },
      { ts: 1000, lat: 1, lon: 1, accuracy: 5, speedMps: 0, headingDeg: 0, altitudeM: null, gx: 0, gy: 0, gz: null },
    ];
    const tl = buildTimeline(dup, { frameCount: 10 });
    expect(tl).not.toBeNull();
    expect(tl!.frames).toHaveLength(10);
    expect(tl!.frames[0]!.lon).toBeCloseTo(1, 5);
  });
});
