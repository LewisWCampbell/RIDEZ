import { describe, expect, it } from 'vitest';
import {
  pointToSegmentMeters,
  minDistanceToPolylineMeters,
  snapToRoad,
  type ParsedRoute,
} from '@/lib/snapToRoad';

// Test points around a small synthetic LA-area polyline.
// Mulholland-ish: roughly E-W along 34.12 latitude.
const A: [number, number] = [-118.41, 34.12];
const B: [number, number] = [-118.40, 34.12]; // ~920m east of A

function route(name: string, score: number, coords: [number, number][]): ParsedRoute {
  return {
    name,
    total_score: score,
    curve_score: score - 5,
    elevation_score: score - 10,
    geometry_wkt: `LINESTRING(${coords.map((c) => c.join(' ')).join(', ')})`,
    coords,
  };
}

describe('pointToSegmentMeters', () => {
  it('returns 0 for a point exactly on segment endpoint A', () => {
    const d = pointToSegmentMeters(A[1], A[0], A[1], A[0], B[1], B[0]);
    expect(d).toBeLessThan(0.5);
  });

  it('returns 0 for a point exactly on segment endpoint B', () => {
    const d = pointToSegmentMeters(B[1], B[0], A[1], A[0], B[1], B[0]);
    expect(d).toBeLessThan(0.5);
  });

  it('returns perpendicular distance from point off segment midpoint', () => {
    // Midpoint of A→B, shifted ~50m north (delta lat ≈ 0.00045 deg)
    const midLat = 34.12 + 0.00045;
    const midLon = -118.405;
    const d = pointToSegmentMeters(midLat, midLon, A[1], A[0], B[1], B[0]);
    expect(d).toBeGreaterThan(40);
    expect(d).toBeLessThan(60);
  });

  it('returns distance to the nearer endpoint when projection falls outside segment', () => {
    // 100m west of A (off the western edge of the segment)
    const offLon = -118.41 - 0.0011; // ~100m at lat 34
    const d = pointToSegmentMeters(34.12, offLon, A[1], A[0], B[1], B[0]);
    expect(d).toBeGreaterThan(80);
    expect(d).toBeLessThan(120);
  });

  it('handles a degenerate (zero-length) segment as point-to-point', () => {
    const d = pointToSegmentMeters(34.121, -118.41, A[1], A[0], A[1], A[0]);
    // ~111m north of A
    expect(d).toBeGreaterThan(100);
    expect(d).toBeLessThan(120);
  });
});

describe('minDistanceToPolylineMeters', () => {
  it('returns Infinity for fewer than 2 coords', () => {
    expect(minDistanceToPolylineMeters(34.12, -118.41, [])).toBe(Infinity);
    expect(minDistanceToPolylineMeters(34.12, -118.41, [A])).toBe(Infinity);
  });

  it('finds the nearest segment when polyline has multiple legs', () => {
    // A→B→C: B at -118.40,34.12; C kinks north to -118.40,34.13
    const C: [number, number] = [-118.40, 34.13];
    // Point near the BC leg, ~30m east of midpoint
    const pLat = 34.125;
    const pLon = -118.40 + 0.00033; // ~30m east at lat 34
    const d = minDistanceToPolylineMeters(pLat, pLon, [A, B, C]);
    expect(d).toBeGreaterThan(20);
    expect(d).toBeLessThan(45);
  });

  it('returns 0 for a point exactly on a vertex', () => {
    expect(minDistanceToPolylineMeters(B[1], B[0], [A, B])).toBeLessThan(0.5);
  });
});

describe('snapToRoad', () => {
  it('returns null when no roads are within threshold', () => {
    const r = route('Mulholland', 88, [A, B]);
    // Point ~500m north — way outside the default 30m threshold
    const result = snapToRoad(34.125, -118.405, [r]);
    expect(result).toBeNull();
  });

  it('returns null for empty routes array', () => {
    expect(snapToRoad(34.12, -118.41, [])).toBeNull();
  });

  it('returns the road when point is within threshold', () => {
    const r = route('Mulholland', 88, [A, B]);
    // Point on the segment — within threshold
    const result = snapToRoad(34.12, -118.405, [r]);
    expect(result?.road.name).toBe('Mulholland');
    expect(result?.distanceMeters).toBeLessThan(5);
  });

  it('picks the nearer road when point is within threshold of multiple', () => {
    // Two parallel roads — one at lat 34.12, one at 34.125 (~555m north)
    const closer = route('Closer', 80, [
      [-118.41, 34.12001],
      [-118.40, 34.12001],
    ]);
    const farther = route('Farther', 95, [
      [-118.41, 34.125],
      [-118.40, 34.125],
    ]);
    // Point at 34.12 — much closer to "Closer"
    const result = snapToRoad(34.12, -118.405, [closer, farther], 200);
    expect(result?.road.name).toBe('Closer');
  });

  it('respects custom threshold', () => {
    const r = route('Mulholland', 88, [A, B]);
    // Point ~50m north of the segment
    const pLat = 34.12 + 0.00045;
    expect(snapToRoad(pLat, -118.405, [r], 30)).toBeNull(); // outside 30m
    expect(snapToRoad(pLat, -118.405, [r], 100)).not.toBeNull(); // inside 100m
  });

  it('reports the perpendicular distance', () => {
    const r = route('Mulholland', 88, [A, B]);
    const pLat = 34.12 + 0.00018; // ~20m north
    const result = snapToRoad(pLat, -118.405, [r]);
    expect(result).not.toBeNull();
    expect(result!.distanceMeters).toBeGreaterThan(15);
    expect(result!.distanceMeters).toBeLessThan(25);
  });
});
