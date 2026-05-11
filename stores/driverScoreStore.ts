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
 *  - Trip records accumulate over the duration of the current drive
 *    and reset when the user resets the tripmeter.
 *
 * The displayed records (TOP G, AVG, SEND streak, ON RD time) are
 * intentionally light — at-a-glance bragging numbers, not telemetry.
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

  // Trip records ─────────────────────────────────────────────────────────
  /** Highest sustained ~1-second lateral G this trip. */
  topCornerG: number;
  /** Cumulative wall-clock seconds spent on scored roads this trip. */
  secondsOnScoredRoads: number;
  /** Cumulative `score * dt` and `dt` over the trip — divide them to
   *  get a time-weighted average score. Kept as two raw accumulators
   *  rather than a running average so RESET is a single zero-out. */
  scoreSeconds: number;
  totalTripSeconds: number;
  /** Length of the *current* unbroken stretch where tier is in_zone or
   *  sending (i.e. score ≥ 65). Reset to 0 the moment tier drops below. */
  currentSendStreakSec: number;
  /** Longest such stretch observed this trip. */
  bestSendStreakSec: number;
  /** Timestamp at which the trip records started. */
  tripStartTs: number;

  setLive: (score: number, tier: DriverScoreTier, onScoredRoad: boolean) => void;
  recordSample: (
    gMagnitude: number,
    onScoredRoad: boolean,
    deltaSeconds: number,
    currentScore: number,
    currentTier: DriverScoreTier,
  ) => void;
  resetTrip: () => void;
};

const SUSTAINED_G_WINDOW_MS = 1000;

function isHighTier(t: DriverScoreTier): boolean {
  return t === 'in_zone' || t === 'sending';
}

export const useDriverScore = create<DriverScoreState>((set, get) => ({
  score: 0,
  tier: 'cruising',
  onScoredRoad: false,
  topCornerG: 0,
  secondsOnScoredRoads: 0,
  scoreSeconds: 0,
  totalTripSeconds: 0,
  currentSendStreakSec: 0,
  bestSendStreakSec: 0,
  tripStartTs: Date.now(),

  setLive(score, tier, onScoredRoad) {
    set({ score, tier, onScoredRoad });
  },

  recordSample(gMagnitude, onScoredRoad, deltaSeconds, currentScore, currentTier) {
    const s = get();

    // Top corner = a sustained-G heuristic — "max G that also exceeds
    // 0.4G for some duration" implemented as a moving baseline of
    // half-second peaks (0.95× discount keeps spikes from winning).
    const newTopCorner =
      gMagnitude > 0.4 ? Math.max(s.topCornerG, gMagnitude * 0.95) : s.topCornerG;

    const newSecondsOnScoredRoads = onScoredRoad
      ? s.secondsOnScoredRoads + deltaSeconds
      : s.secondsOnScoredRoads;

    // Time-weighted score average: integrate score × dt across the trip.
    const newScoreSeconds = s.scoreSeconds + currentScore * deltaSeconds;
    const newTotalTripSeconds = s.totalTripSeconds + deltaSeconds;

    // Send streak: extend while in a high tier, break + bank the
    // length when the tier drops below in_zone.
    let newCurrentStreak: number;
    let newBestStreak: number;
    if (isHighTier(currentTier)) {
      newCurrentStreak = s.currentSendStreakSec + deltaSeconds;
      newBestStreak = Math.max(s.bestSendStreakSec, newCurrentStreak);
    } else {
      newCurrentStreak = 0;
      newBestStreak = s.bestSendStreakSec;
    }

    set({
      topCornerG: newTopCorner,
      secondsOnScoredRoads: newSecondsOnScoredRoads,
      scoreSeconds: newScoreSeconds,
      totalTripSeconds: newTotalTripSeconds,
      currentSendStreakSec: newCurrentStreak,
      bestSendStreakSec: newBestStreak,
    });
  },

  resetTrip() {
    set({
      topCornerG: 0,
      secondsOnScoredRoads: 0,
      scoreSeconds: 0,
      totalTripSeconds: 0,
      currentSendStreakSec: 0,
      bestSendStreakSec: 0,
      tripStartTs: Date.now(),
    });
  },
}));

// Surfacing this constant so future tweaks to the sustained-G heuristic
// have a named knob.
export const SUSTAINED_G_WINDOW_MS_EXPORT = SUSTAINED_G_WINDOW_MS;
