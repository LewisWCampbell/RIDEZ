'use client';
import styles from './index.module.css';
import { useDriverScore } from '@/stores/driverScoreStore';

/**
 * Live driver-rating gauge. Renders a glass tile with the current 0-100
 * score, a color tier, and a small badge indicating whether the user is
 * on a scored road (and therefore eligible for the full point ceiling).
 */
export function DriverRating() {
  const score = useDriverScore((s) => s.score);
  const tier = useDriverScore((s) => s.tier);
  const onScoredRoad = useDriverScore((s) => s.onScoredRoad);

  const labelByTier = {
    cruising: 'CRUISING',
    driving: 'DRIVING',
    in_zone: 'IN THE ZONE',
    sending: 'SENDING IT',
  } as const;

  return (
    <div className={styles.tile} data-tier={tier}>
      <span className={styles.label}>RATING</span>
      <div className={styles.value}>{score}</div>
      <span className={styles.tierLabel}>{labelByTier[tier]}</span>
      <div className={styles.scoredBadge} data-on={onScoredRoad}>
        {onScoredRoad ? '★ ON ROAD' : '— FREE DRIVE'}
      </div>
    </div>
  );
}
