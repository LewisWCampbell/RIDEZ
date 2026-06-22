/**
 * Builds the replay TIMELINE from a trip's raw samples — the G-aware
 * time-warp that makes the clip linger on corners and fast-forward the
 * straights.
 *
 * The idea: resample the drive into a fixed number of uniform-time
 * frames, but distribute those frames so that high-G stretches (the
 * corners that earned the road its score) occupy MORE of the clip's
 * timeline than dull straights. Playing the frames at a constant rate
 * then "feels" like slow-mo through the bends and fast-forward down the
 * straights — without any per-frame speed math at draw time.
 *
 * How the warp works:
 *   1. Per sample, compute horizontal-G magnitude  g = √(gx² + gy²).
 *   2. Normalise to the drive's own peak so every drive uses the full
 *      slow↔fast range regardless of how hard it was driven.
 *   3. Weight each segment between samples  w = 1 + GAIN·nG.  A corner
 *      (nG≈1) weighs (1+GAIN)× a straight (nG≈0), so it claims that
 *      many times more clip-time.
 *   4. Cumulative weight → normalised "warped time" tᵢ ∈ [0,1].
 *   5. For each of M uniform-time frames, find where its target time
 *      falls in the tᵢ ladder and lerp the sample fields there.
 *
 * Pure: no DOM, no stores. Fully unit-testable.
 */

import type { TripSample } from '@/db/schema';

/** One resampled, uniform-time step of the replay. */
export type ReplayFrame = {
  lon: number;
  lat: number;
  /** Interpolated GPS speed at this frame, m/s (0 when unknown). */
  speedMps: number;
  /** Interpolated horizontal-G magnitude at this frame (0 when unknown). */
  gMag: number;
};

export type ReplayTimeline = {
  /** Uniform-time frames, length = `frameCount`. frames[0] is the start
   *  of the drive, frames[last] the end. */
  frames: ReplayFrame[];
  bounds: { minLon: number; maxLon: number; minLat: number; maxLat: number };
  /** Peak values over the whole drive — handy for gauge scaling. */
  topSpeedMps: number;
  peakG: number;
  /** Suggested wall-clock playback length for the clip, ms. */
  durationMs: number;
};

export type BuildTimelineOptions = {
  /** How many uniform-time frames to resample into. More = smoother
   *  but heavier to render. 180 ≈ plenty for a ~9 s clip. */
  frameCount?: number;
  /** Corner emphasis. 0 = uniform compression (no warp); higher =
   *  more slow-mo through corners. 3 is a punchy-but-natural default. */
  gGain?: number;
  /** Override the suggested clip duration, ms. */
  durationMs?: number;
};

const DEFAULT_FRAMES = 180;
const DEFAULT_G_GAIN = 3;
const DEFAULT_DURATION_MS = 9000;

/**
 * @returns the timeline, or `null` when there isn't enough positional
 * data to draw a route (fewer than 2 samples with finite coordinates).
 * Callers fall back to the static recap hero in that case.
 */
export function buildTimeline(
  samples: ReadonlyArray<TripSample>,
  opts: BuildTimelineOptions = {},
): ReplayTimeline | null {
  const frameCount = Math.max(2, opts.frameCount ?? DEFAULT_FRAMES);
  const gGain = Math.max(0, opts.gGain ?? DEFAULT_G_GAIN);
  const durationMs = opts.durationMs ?? DEFAULT_DURATION_MS;

  // Keep only samples with usable coordinates.
  const pts = samples.filter(
    (s) => Number.isFinite(s.lat) && Number.isFinite(s.lon),
  );
  if (pts.length < 2) return null;

  // ── Per-sample derived fields + peaks ───────────────────────────
  const gMag = pts.map((s) => Math.hypot(s.gx ?? 0, s.gy ?? 0));
  const speed = pts.map((s) => Math.max(0, s.speedMps ?? 0));
  let peakG = 0;
  let topSpeedMps = 0;
  let minLon = Infinity;
  let maxLon = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]!;
    if (gMag[i]! > peakG) peakG = gMag[i]!;
    if (speed[i]! > topSpeedMps) topSpeedMps = speed[i]!;
    if (p.lon < minLon) minLon = p.lon;
    if (p.lon > maxLon) maxLon = p.lon;
    if (p.lat < minLat) minLat = p.lat;
    if (p.lat > maxLat) maxLat = p.lat;
  }

  // ── Warped-time ladder ──────────────────────────────────────────
  // Normalise G to the drive's own peak; when the drive had no motion
  // data at all (peakG 0) every weight collapses to 1 → uniform
  // compression, which is the correct graceful degradation.
  const norm = peakG > 0 ? 1 / peakG : 0;
  // cumWeight[i] = total warped-time elapsed up to sample i.
  const cumWeight: number[] = new Array(pts.length);
  cumWeight[0] = 0;
  for (let i = 1; i < pts.length; i++) {
    // Segment weight uses the average normalised-G of its endpoints so a
    // single spiky sample doesn't dominate.
    const segG = ((gMag[i]! + gMag[i - 1]!) * norm) / 2;
    const w = 1 + gGain * segG;
    cumWeight[i] = cumWeight[i - 1]! + w;
  }
  const totalWeight = cumWeight[pts.length - 1]!;
  // Degenerate (all samples identical timestamp/position) → totalWeight
  // could be 0; guard so the ladder is still strictly usable.
  const tLadder = cumWeight.map((c) =>
    totalWeight > 0 ? c / totalWeight : 0,
  );

  // ── Resample into uniform-time frames ───────────────────────────
  const frames: ReplayFrame[] = new Array(frameCount);
  let cursor = 0; // index into tLadder, advances monotonically
  for (let m = 0; m < frameCount; m++) {
    const targetT = m / (frameCount - 1); // 0 … 1
    // Advance cursor until tLadder[cursor+1] >= targetT.
    while (
      cursor < pts.length - 2 &&
      tLadder[cursor + 1]! < targetT
    ) {
      cursor++;
    }
    const t0 = tLadder[cursor]!;
    const t1 = tLadder[cursor + 1]!;
    const span = t1 - t0;
    const frac = span > 0 ? (targetT - t0) / span : 0;
    const a = pts[cursor]!;
    const b = pts[cursor + 1]!;
    const clampedFrac = frac < 0 ? 0 : frac > 1 ? 1 : frac;
    frames[m] = {
      lon: a.lon + (b.lon - a.lon) * clampedFrac,
      lat: a.lat + (b.lat - a.lat) * clampedFrac,
      speedMps: speed[cursor]! + (speed[cursor + 1]! - speed[cursor]!) * clampedFrac,
      gMag: gMag[cursor]! + (gMag[cursor + 1]! - gMag[cursor]!) * clampedFrac,
    };
  }

  return {
    frames,
    bounds: { minLon, maxLon, minLat, maxLat },
    topSpeedMps,
    peakG,
    durationMs,
  };
}
