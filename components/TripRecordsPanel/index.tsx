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
 * Compact always-visible records panel — sits in the bottom-right corner
 * of the map next to the pitch/roll dial. Read-only; the tripmeter's
 * RESET button clears these records along with distance + time.
 */
export function TripRecordsPanel() {
  const maxG = useDriverScore((s) => s.maxG);
  const topCornerG = useDriverScore((s) => s.topCornerG);
  const gEvents = useDriverScore((s) => s.gEvents);
  const secondsOnScoredRoads = useDriverScore((s) => s.secondsOnScoredRoads);

  return (
    <div className={styles.panel} role="status" aria-label="Trip records">
      <span className={styles.heading}>RECORDS</span>
      <div className={styles.row}>
        <span className={styles.k}>MAX G</span>
        <span className={styles.v}>{maxG.toFixed(2)}</span>
      </div>
      <div className={styles.row}>
        <span className={styles.k}>TOP</span>
        <span className={styles.v}>{topCornerG.toFixed(2)}</span>
      </div>
      <div className={styles.row}>
        <span className={styles.k}>HITS</span>
        <span className={styles.v}>{gEvents}</span>
      </div>
      <div className={styles.row}>
        <span className={styles.k}>ROADS</span>
        <span className={styles.v}>{formatSecondsCompact(secondsOnScoredRoads)}</span>
      </div>
    </div>
  );
}
