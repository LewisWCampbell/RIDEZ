'use client';
import styles from './index.module.css';
import { useDriverScore } from '@/stores/driverScoreStore';
import { RevCounter } from '@/components/RevCounter';

function formatSecondsCompact(total: number): string {
  if (total < 60) return `${Math.floor(total)}s`;
  const m = Math.floor(total / 60);
  const s = Math.floor(total % 60);
  if (m < 60) return `${m}m ${s}s`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m`;
}

/**
 * Combined rating + trip-records tile. The current driver rating is the
 * dominant element — large, bright red, anchored on the right. The four
 * trip records sit alongside on the left in a 2×2 grid, each colored to
 * match the gauge they're sourced from:
 *   - MAX G   → red  (G-force gauge)
 *   - TOP     → red  (G-force gauge)
 *   - HITS    → pink (sending-tier moments)
 *   - ROADS   → pink (scored-road indicator / road banner)
 *
 * No internal divider line — a single border + a continuous background
 * gradient (black on the left, soft red wash on the right) ties the two
 * sections together so they read as one panel, not two tiles glued
 * together.
 */
export function RatingRecordsTile() {
  const score = useDriverScore((s) => s.score);
  const tier = useDriverScore((s) => s.tier);
  const onScoredRoad = useDriverScore((s) => s.onScoredRoad);
  const topCornerG = useDriverScore((s) => s.topCornerG);
  const secondsOnScoredRoads = useDriverScore((s) => s.secondsOnScoredRoads);
  const scoreSeconds = useDriverScore((s) => s.scoreSeconds);
  const totalTripSeconds = useDriverScore((s) => s.totalTripSeconds);
  const bestSendStreakSec = useDriverScore((s) => s.bestSendStreakSec);

  // Time-weighted average score over the trip. Bail to "—" until there's
  // at least a second of data — otherwise the divide gives a noisy
  // value from the first few motion samples.
  const scoreAvg =
    totalTripSeconds >= 1 ? Math.round(scoreSeconds / totalTripSeconds) : null;

  return (
    <div
      className={styles.tile}
      data-tier={tier}
      role="status"
      aria-label="Driver rating and trip records"
    >
      {/* Records — vertical stack of 4 stats, each on a colored row so
       * the rating + records read as one legend. The 4 hues — red,
       * amber, pink, cyan — give each stat its own visual identity at
       * a glance, and the unified black tile background ties them to
       * the rev-counter on the right. */}
      <div className={styles.grid}>
        <div
          className={styles.cell}
          data-color="red"
          title="Average driver score over this trip (time-weighted across the whole drive)"
        >
          <span className={styles.k}>AVG</span>
          <span className={styles.v}>{scoreAvg ?? '—'}</span>
        </div>
        <div
          className={styles.cell}
          data-color="amber"
          title="Top G — best sustained (~1s) cornering G this trip"
        >
          <span className={styles.k}>TOP G</span>
          <span className={styles.v}>{topCornerG.toFixed(2)}</span>
        </div>
        <div
          className={styles.cell}
          data-color="pink"
          title="Send streak — longest sustained run in IN ZONE or SENDING tier this trip"
        >
          <span className={styles.k}>SEND</span>
          <span className={styles.v}>{formatSecondsCompact(bestSendStreakSec)}</span>
        </div>
        <div
          className={styles.cell}
          data-color="cyan"
          title="On-road time — total seconds spent driving on scored mapped roads"
        >
          <span className={styles.k}>ON RD</span>
          <span className={styles.v}>{formatSecondsCompact(secondsOnScoredRoads)}</span>
        </div>
      </div>

      {/* Rev-counter score gauge — circular tach with redline at 85+,
       * fill color morphs by tier, score in the dial center. */}
      <RevCounter tier={tier} score={score} onScoredRoad={onScoredRoad} />
    </div>
  );
}
