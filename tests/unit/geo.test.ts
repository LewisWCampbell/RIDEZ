import { describe, expect, it } from 'vitest';
import { haversine, bearing, isInForwardCone } from '@/lib/geo';

describe('haversine', () => {
  it('is zero for identical points', () => {
    expect(haversine(40.7128, -74.006, 40.7128, -74.006)).toBeCloseTo(0, 1);
  });

  it('matches a known distance (NYC to LA)', () => {
    // Approx 3,936 km
    const m = haversine(40.7128, -74.006, 34.0522, -118.2437);
    expect(m).toBeGreaterThan(3_900_000);
    expect(m).toBeLessThan(3_970_000);
  });
});

describe('bearing', () => {
  it('is 0 for due north', () => {
    expect(bearing(0, 0, 1, 0)).toBeCloseTo(0, 1);
  });
  it('is 90 for due east', () => {
    expect(bearing(0, 0, 0, 1)).toBeCloseTo(90, 1);
  });
  it('is 180 for due south', () => {
    expect(bearing(1, 0, 0, 0)).toBeCloseTo(180, 1);
  });
  it('is 270 for due west', () => {
    expect(bearing(0, 1, 0, 0)).toBeCloseTo(270, 1);
  });
});

describe('isInForwardCone', () => {
  // From (0,0) heading north, a point at (0.001, 0) is dead ahead.
  it('accepts a point straight ahead', () => {
    expect(isInForwardCone({ lat: 0, lon: 0, headingDeg: 0 }, 0.001, 0, 30)).toBe(true);
  });

  it('rejects a point behind', () => {
    expect(isInForwardCone({ lat: 0, lon: 0, headingDeg: 0 }, -0.001, 0, 30)).toBe(false);
  });

  it('respects the cone half-angle', () => {
    // 60° east of north — outside a 30° half-angle cone, inside a 90° one.
    expect(isInForwardCone({ lat: 0, lon: 0, headingDeg: 0 }, 0.0005, 0.0009, 30)).toBe(false);
    expect(isInForwardCone({ lat: 0, lon: 0, headingDeg: 0 }, 0.0005, 0.0009, 90)).toBe(true);
  });
});
