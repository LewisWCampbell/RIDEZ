/**
 * Given a point (lat, lon) and a list of pre-parsed scored roads, find the
 * road that point is closest to — provided it's within `thresholdMeters`.
 *
 * Returns null when no road is within threshold (e.g. user is on a residential
 * street that isn't in the scored set, or driving cross-country between roads).
 *
 * Distance math uses a local equirectangular approximation: for the radii of
 * roads we deal with (a few km), the error vs proper geodesic distance is
 * < 0.1% — well within the 30m tolerance we care about.
 */

import type { RouteFeature } from '@/services/RoadIntelService';

/** A RouteFeature with its WKT geometry already parsed to [lon, lat] pairs. */
export type ParsedRoute = RouteFeature & {
  coords: [number, number][];
};

export type SnapResult = {
  road: ParsedRoute;
  distanceMeters: number;
};

const M_PER_DEG_LAT = 111_320;

/**
 * Convert a (lat, lon) pair to local meters relative to an origin (lat, lon).
 * Returns { dx, dy } in meters where +y = north, +x = east.
 */
function toLocalMeters(
  originLat: number,
  originLon: number,
  lat: number,
  lon: number,
): { dx: number; dy: number } {
  const dy = (lat - originLat) * M_PER_DEG_LAT;
  const meanLat = (lat + originLat) / 2;
  const mPerDegLon = M_PER_DEG_LAT * Math.cos((meanLat * Math.PI) / 180);
  const dx = (lon - originLon) * mPerDegLon;
  return { dx, dy };
}

/**
 * Distance in meters from point P to the line segment AB.
 * Uses local equirectangular projection anchored at A.
 */
export function pointToSegmentMeters(
  pLat: number,
  pLon: number,
  aLat: number,
  aLon: number,
  bLat: number,
  bLon: number,
): number {
  const ab = toLocalMeters(aLat, aLon, bLat, bLon);
  const ap = toLocalMeters(aLat, aLon, pLat, pLon);
  const lenSq = ab.dx * ab.dx + ab.dy * ab.dy;
  if (lenSq === 0) {
    return Math.hypot(ap.dx, ap.dy);
  }
  // Project AP onto AB; clamp to segment [0, 1]
  const t = Math.max(0, Math.min(1, (ap.dx * ab.dx + ap.dy * ab.dy) / lenSq));
  const closestX = ab.dx * t;
  const closestY = ab.dy * t;
  return Math.hypot(ap.dx - closestX, ap.dy - closestY);
}

/**
 * Minimum distance in meters from a point to a polyline (sequence of
 * [lon, lat] pairs). Returns Infinity for an empty or single-point polyline.
 */
export function minDistanceToPolylineMeters(
  pLat: number,
  pLon: number,
  coords: [number, number][],
): number {
  if (coords.length < 2) return Infinity;
  let best = Infinity;
  for (let i = 0; i < coords.length - 1; i += 1) {
    const a = coords[i]!;
    const b = coords[i + 1]!;
    const d = pointToSegmentMeters(pLat, pLon, a[1], a[0], b[1], b[0]);
    if (d < best) best = d;
  }
  return best;
}

/**
 * Find the nearest scored road to the given point, if any are within threshold.
 *
 * @param thresholdMeters  Maximum perpendicular distance from any road segment
 *                         to consider the user "on" that road. Default 30m
 *                         which works well for city / canyon driving on a
 *                         consumer GPS (typical accuracy ~5–15m).
 */
export function snapToRoad(
  lat: number,
  lon: number,
  routes: ParsedRoute[],
  thresholdMeters = 30,
): SnapResult | null {
  let best: SnapResult | null = null;
  for (const road of routes) {
    const d = minDistanceToPolylineMeters(lat, lon, road.coords);
    if (d > thresholdMeters) continue;
    if (!best || d < best.distanceMeters) {
      best = { road, distanceMeters: d };
    }
  }
  return best;
}
