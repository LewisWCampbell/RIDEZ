'use client';
import styles from './index.module.css';
import { useDriverScore } from '@/stores/driverScoreStore';
import { TierIndicator } from '@/components/TierIndicator';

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
  const maxG = useDriverScore((s) => s.maxG);
  const topCornerG = useDriverScore((s) => s.topCornerG);
  const gEvents = useDriverScore((s) => s.gEvents);
  const secondsOnScoredRoads = useDriverScore((s) => s.secondsOnScoredRoads);

  const labelByTier = {
    parked: 'PARKED',
    cruising: 'CRUISING',
    driving: 'DRIVING',
    in_zone: 'IN THE ZONE',
    sending: 'SENDING IT',
  } as const;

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
       * the bright-red rating. */}
      <div className={styles.grid}>
        <div
          className={styles.cell}
          data-color="red"
          title="Max G — highest single-instant lateral G this trip"
        >
          <span className={styles.k}>MAX G</span>
          <span className={styles.v}>{maxG.toFixed(2)}</span>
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
          title="G hits — number of moments lateral G crossed 0.5G (hard corners + hard brakes)"
        >
          <span className={styles.k}>HITS</span>
          <span className={styles.v}>{gEvents}</span>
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

      {/* Rating — big red number on the right, tier + scored badge framed
       * around it. The 5-segment LED ladder on the far right "lights up"
       * a different tier indicator with its own animation, like a tach
       * redline / dashboard idiot light. */}
      <div className={styles.rating}>
        <span className={styles.scoredBadge} data-on={onScoredRoad}>
          {onScoredRoad ? '★ ON ROAD' : '— FREE'}
        </span>
        <div className={styles.score}>{score}</div>
        <span className={styles.tierLabel}>{labelByTier[tier]}</span>
      </div>
      <TierIndicator tier={tier} />
    </div>
  );
}
