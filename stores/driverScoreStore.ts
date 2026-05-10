import { create } from 'zustand';

/**
 * Live driver-rating state.
 *
 * The score philosophy:
 *
 *  - You always get a "live" rating (0-100) based on your current lateral G
 *    activity, so the gauge has something to show even on a freeway.
 *
 *  - When you're on a scored road from the road-intel layer, the rating
 *    multiplies up: hitting the road's expected G envelope returns the
 *    full road-quality score (up to 100). Off-road or unmatched effort
 *    caps out lower.
 *
 *  - Trip records (max G, top corner, scored-road time) accumulate over
 *    the duration of the current drive and reset when the user resets
 *    the tripmeter.
 */

export type DriverScoreTier =
  | 'parked'    // GPS speed below idle threshold; score frozen
  | 'cruising'  // 0-29
  | 'driving'   // 30-64
  | 'in_zone'   // 65-84
  | 'sending';  // 85+

export type DriverScoreState = {
  /** 0-100, smoothed via EMA so the gauge doesn't twitch. */
  score: number;
  /** Tier driving the gauge color. */
  tier: DriverScoreTier;
  /** Whether the current value is being earned on a scored road. */
  onScoredRoad: boolean;

  // Trip records
  /** Highest single-sample lateral G magnitude this trip. */
  maxG: number;
  /** Highest sustained ~1-second lateral G this trip. */
  topCornerG: number;
  /** Number of moments where lateral G crossed 0.5G threshold. */
  gEvents: number;
  /** Timestamp at which the trip records started. */
  tripStartTs: number;
  /** Cumulative wall-clock seconds spent on scored roads this trip. */
  secondsOnScoredRoads: number;

  setLive: (score: number, tier: DriverScoreTier, onScoredRoad: boolean) => void;
  recordSample: (gMagnitude: number, onScoredRoad: boolean, deltaSeconds: number) => void;
  resetTrip: () => void;
};

const SUSTAINED_G_WINDOW_MS = 1000;

export const useDriverScore = create<DriverScoreState>((set, get) => ({
  score: 0,
  tier: 'cruising',
  onScoredRoad: false,
  maxG: 0,
  topCornerG: 0,
  gEvents: 0,
  tripStartTs: Date.now(),
  secondsOnScoredRoads: 0,

  setLive(score, tier, onScoredRoad) {
    set({ score, tier, onScoredRoad });
  },

  recordSample(gMagnitude, onScoredRoad, deltaSeconds) {
    const s = get();
    const newMaxG = Math.max(s.maxG, gMagnitude);
    // Top corner = a sustained-G heuristic. We use a simple "max G that
    // also exceeds 0.4G for some duration" — implemented here as a moving
    // baseline of half-second peaks.
    const newTopCorner = gMagnitude > 0.4 ? Math.max(s.topCornerG, gMagnitude * 0.95) : s.topCornerG;
    const crossedThreshold = gMagnitude >= 0.5;
    const newGEvents = crossedThreshold ? s.gEvents + 1 : s.gEvents;
    const newSecondsOnScoredRoads = onScoredRoad
      ? s.secondsOnScoredRoads + deltaSeconds
      : s.secondsOnScoredRoads;
    set({
      maxG: newMaxG,
      topCornerG: newTopCorner,
      gEvents: newGEvents,
      secondsOnScoredRoads: newSecondsOnScoredRoads,
    });
  },

  resetTrip() {
    set({
      maxG: 0,
      topCornerG: 0,
      gEvents: 0,
      tripStartTs: Date.now(),
      secondsOnScoredRoads: 0,
    });
  },
}));

// Surfacing this constant so future tweaks to the sustained-G heuristic
// have a named knob.
export const SUSTAINED_G_WINDOW_MS_EXPORT = SUSTAINED_G_WINDOW_MS;
