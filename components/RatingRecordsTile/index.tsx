'use client';
import styles from './index.module.css';
import { useDriverScore } from '@/stores/driverScoreStore';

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
 * dominant element — large, bright red, always (regardless of tier; the
 * tier comes through in the small label and "sending" pulse). The four
 * trip records sit alongside in a 2×2 grid, each colored to match the
 * gauge they're sourced from:
 *   - MAX G   → red  (G-force gauge)
 *   - TOP     → red  (G-force gauge)
 *   - HITS    → pink (sending-tier moments)
 *   - ROADS   → pink (scored-road indicator / road banner)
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
      {/* Left column — records 2x2 grid */}
      <div className={styles.recordsCol}>
        <span className={styles.recordsHead}>RECORDS</span>
        <div className={styles.grid}>
          <div className={styles.cell} data-color="g">
            <span className={styles.k}>MAX G</span>
            <span className={styles.v}>{maxG.toFixed(2)}</span>
          </div>
          <div className={styles.cell} data-color="g">
            <span className={styles.k}>TOP</span>
            <span className={styles.v}>{topCornerG.toFixed(2)}</span>
          </div>
          <div className={styles.cell} data-color="pink">
            <span className={styles.k}>HITS</span>
            <span className={styles.v}>{gEvents}</span>
          </div>
          <div className={styles.cell} data-color="pink">
            <span className={styles.k}>ROADS</span>
            <span className={styles.v}>{formatSecondsCompact(secondsOnScoredRoads)}</span>
          </div>
        </div>
      </div>

      {/* Right column — big red rating dominates */}
      <div className={styles.ratingCol}>
        <div className={styles.ratingHead}>
          <span className={styles.label}>RATING</span>
          <span className={styles.scoredBadge} data-on={onScoredRoad}>
            {onScoredRoad ? '★ ON' : '— FREE'}
          </span>
        </div>
        <div className={styles.score}>{score}</div>
        <span className={styles.tierLabel}>{labelByTier[tier]}</span>
      </div>
    </div>
  );
}
