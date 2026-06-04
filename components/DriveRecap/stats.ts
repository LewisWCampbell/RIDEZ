/**
 * Pure stat helpers for the drive recap. Takes a buffered TripRecord +
 * the current scored-roads set + the driver-score snapshot at end-of-
 * drive, returns a serializable `RecapStats` object the modal +
 * ShareCard both render from.
 *
 * All work here is read-only; nothing mutates the input record or any
 * store. The modal calls `computeRecapStats()` exactly once when the
 * drive ends and stashes the result on `driveRecapStore` until the
 * user dismisses.
 */

import type { TripRecord, TripSample } from '@/db/schema';
import type { RouteFeature } from '@/services/RoadIntelService';
import {
  parseLineStringWkt,
} from '@/services/RoadIntelService';
import {
  type ParsedRoute,
  snapToRoad,
} from '@/lib/snapToRoad';
import { haversine } from '@/lib/geo';

const SNAP_THRESHOLD_M = 30; // matches MapCanvas's snap radius

/**
 * "In motion" speed cutoff. Same 5 m/s (~11 mph) the driver-score
 * store uses for tier='parked', so the two systems agree about what
 * counts as "actually driving" vs. "at a light."
 */
export const IN_MOTION_SPEED_MPS = 5;

/** Minimum thresholds for the recap to be considered worth showing. */
export const MIN_IN_MOTION_SECONDS = 120; // 2 min
export const MIN_DISTANCE_METERS = 402; // 0.25 mi

export type RecapStats = {
  /** ISO timestamp when the drive started. */
  startedAtMs: number;
  /** ISO timestamp when the drive ended (last sample or trigger time). */
  endedAtMs: number;
  /** Total elapsed seconds end-start (includes idling). */
  durationSec: number;
  /** Seconds where speed exceeded IN_MOTION_SPEED_MPS. */
  inMotionSec: number;
  /** Total ground distance covered, metres. */
  distanceMeters: number;
  /** Highest single-sample GPS speed reading, m/s. */
  topSpeedMps: number;
  /** Highest single-sample horizontal-G magnitude (√(gx² + gy²)). */
  peakGMagnitude: number;
  /** Time-weighted average driver score (0-100). 0 if unrecorded. */
  avgScore: number;
  /** Cumulative seconds spent on a scored road. */
  secondsOnScoredRoads: number;
  /** Top scored road touched this drive — null when the user never
   *  hit one. Determined by total seconds-on-road across the drive,
   *  with highest `total_score` as the tie-breaker. */
  topRoad: {
    name: string;
    total_score: number;
    secondsOnRoad: number;
  } | null;
  /** Sub-sampled lat/lon polyline for the share card map preview.
   *  Keeps the share PNG self-contained — no Mapbox tiles required. */
  polyline: Array<[number, number]>;
  /** Whether the drive met both minimum thresholds. The lifecycle
   *  hook checks this before deciding to show the modal at all. */
  meetsMinimum: boolean;
};

export type DriverScoreSnapshot = {
  scoreSeconds: number;
  totalTripSeconds: number;
  secondsOnScoredRoads: number;
  topCornerG: number;
};

/**
 * Compute every recap stat in one pass over the trip's samples plus
 * one lookup per scored road. O(N + R·M) where N = sample count,
 * R = scored roads, M = avg coords per road. In practice samples are
 * ~1 Hz so an hour-long drive is 3,600 samples; runs in single-digit
 * milliseconds.
 */
export function computeRecapStats(
  trip: TripRecord,
  scoredRoads: RouteFeature[],
  driverScore: DriverScoreSnapshot,
  endedAtMs: number = Date.now(),
): RecapStats {
  const samples = trip.samples;
  const startedAtMs = trip.startTs;

  // ── Empty/null trip safety ─────────────────────────────────────
  if (samples.length === 0) {
    return {
      startedAtMs,
      endedAtMs,
      durationSec: Math.max(0, (endedAtMs - startedAtMs) / 1000),
      inMotionSec: 0,
      distanceMeters: 0,
      topSpeedMps: 0,
      peakGMagnitude: 0,
      avgScore: 0,
      secondsOnScoredRoads: 0,
      topRoad: null,
      polyline: [],
      meetsMinimum: false,
    };
  }

  // Pre-parse scored road geometries once — snapToRoad expects this.
  const parsedRoads: ParsedRoute[] = [];
  for (const r of scoredRoads) {
    const coords = parseLineStringWkt(r.geometry_wkt);
    if (coords && coords.length >= 2) {
      parsedRoads.push({ ...r, coords });
    }
  }

  // ── Single pass over samples ──────────────────────────────────
  let inMotionSec = 0;
  let distanceMeters = 0;
  let topSpeedMps = 0;
  let peakG = 0;
  // Road key = name + WKT prefix so two unnamed segments don't collapse.
  const secondsByRoad = new Map<
    string,
    { road: ParsedRoute; sec: number }
  >();

  let prev: TripSample | null = null;
  for (const s of samples) {
    if (prev !== null) {
      const dt = Math.max(0, (s.ts - prev.ts) / 1000);
      // Distance via haversine on every adjacent pair. Sub-second
      // samples → fine-grained polyline length, no need for ts-aware
      // integration.
      distanceMeters += haversine(prev.lat, prev.lon, s.lat, s.lon);

      // In-motion accumulator uses the *previous* sample's speed —
      // matches "the speed at which dt was traversed."
      if ((prev.speedMps ?? 0) >= IN_MOTION_SPEED_MPS) {
        inMotionSec += dt;
      }

      // Road snap on the current sample. Snap is moderately expensive
      // (parsed-road comparison) but happens at sample rate (~1 Hz)
      // for a few thousand samples, so still ~ms.
      if (parsedRoads.length > 0) {
        const snap = snapToRoad(s.lat, s.lon, parsedRoads, SNAP_THRESHOLD_M);
        if (snap) {
          const key =
            (snap.road.name ?? '') + '|' + snap.road.geometry_wkt.slice(0, 24);
          const existing = secondsByRoad.get(key);
          if (existing) {
            existing.sec += dt;
          } else {
            secondsByRoad.set(key, { road: snap.road, sec: dt });
          }
        }
      }
    }

    if (s.speedMps !== null && s.speedMps > topSpeedMps) {
      topSpeedMps = s.speedMps;
    }
    const gMag = Math.hypot(s.gx ?? 0, s.gy ?? 0);
    if (gMag > peakG) peakG = gMag;

    prev = s;
  }

  // ── Top road by time-spent, tie-break by score ─────────────────
  let topRoad: RecapStats['topRoad'] = null;
  for (const { road, sec } of secondsByRoad.values()) {
    if (sec < 5) continue; // dismiss flicker-passes
    if (
      topRoad === null ||
      sec > topRoad.secondsOnRoad ||
      (sec === topRoad.secondsOnRoad && road.total_score > topRoad.total_score)
    ) {
      topRoad = {
        name: road.name ?? 'Unnamed road',
        total_score: road.total_score,
        secondsOnRoad: sec,
      };
    }
  }

  // ── Polyline downsample for the share card ────────────────────
  // Cap at ~120 points — share card map preview doesn't need pixel-
  // perfect path resolution, and the canvas draw is cheaper this way.
  const TARGET_POLYLINE_POINTS = 120;
  const stride = Math.max(1, Math.ceil(samples.length / TARGET_POLYLINE_POINTS));
  const polyline: Array<[number, number]> = [];
  for (let i = 0; i < samples.length; i += stride) {
    const sample = samples[i];
    if (sample) polyline.push([sample.lon, sample.lat]);
  }
  // Always include the last point so the path closes cleanly.
  const last = samples.at(-1);
  if (last && (polyline.length === 0 || polyline.at(-1)?.[0] !== last.lon)) {
    polyline.push([last.lon, last.lat]);
  }

  const durationSec = Math.max(0, (endedAtMs - startedAtMs) / 1000);
  const avgScore =
    driverScore.totalTripSeconds > 0
      ? driverScore.scoreSeconds / driverScore.totalTripSeconds
      : 0;

  const meetsMinimum =
    inMotionSec >= MIN_IN_MOTION_SECONDS &&
    distanceMeters >= MIN_DISTANCE_METERS;

  return {
    startedAtMs,
    endedAtMs,
    durationSec,
    inMotionSec,
    distanceMeters,
    topSpeedMps,
    peakGMagnitude: peakG,
    avgScore,
    secondsOnScoredRoads: driverScore.secondsOnScoredRoads,
    topRoad,
    polyline,
    meetsMinimum,
  };
}

/** Format helpers used by both the modal + share card so the two
 * surfaces show identical strings. */

export function fmtDistance(meters: number, system: 'metric' | 'imperial'): string {
  if (system === 'imperial') {
    const miles = meters / 1609.344;
    if (miles < 0.1) return `${(meters * 3.281).toFixed(0)} ft`;
    return `${miles.toFixed(miles < 10 ? 1 : 0)} mi`;
  }
  if (meters < 1000) return `${meters.toFixed(0)} m`;
  const km = meters / 1000;
  return `${km.toFixed(km < 10 ? 1 : 0)} km`;
}

export function fmtSpeed(mps: number, system: 'metric' | 'imperial'): string {
  if (system === 'imperial') return `${(mps * 2.237).toFixed(0)} mph`;
  return `${(mps * 3.6).toFixed(0)} km/h`;
}

export function fmtDuration(sec: number): string {
  const total = Math.max(0, Math.round(sec));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
  if (m > 0) return `${m}m ${String(s).padStart(2, '0')}s`;
  return `${s}s`;
}

export function fmtG(g: number): string {
  return `${g.toFixed(2)}g`;
}

/**
 * Driver-score 0-100 → "8.5" (0-10 scale, one decimal). Mirrors
 * fmtScore in RoadIntelService so the recap matches the rest of
 * the HUD's scoring vocabulary.
 */
export function fmtScoreOneDecimal(score: number): string {
  const n = Math.max(0, Math.min(100, score));
  return (n / 10).toFixed(1);
}
