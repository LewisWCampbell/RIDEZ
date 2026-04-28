import { useEffect, useState } from 'react';
import styles from './index.module.css';
import { useTripmeter } from '@/stores/tripmeterStore';
import { UnitsService, type UnitSystem } from '@/services/UnitsService';

function formatDuration(ms: number): string {
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600)
    .toString()
    .padStart(2, '0');
  const m = Math.floor((total % 3600) / 60)
    .toString()
    .padStart(2, '0');
  const s = (total % 60).toString().padStart(2, '0');
  return `${h}:${m}:${s}`;
}

export function Tripmeter({ unitSystem }: { unitSystem: UnitSystem }) {
  const meters = useTripmeter((s) => s.meters);
  const startedAt = useTripmeter((s) => s.startedAt);
  const reset = useTripmeter((s) => s.reset);
  const [now, setNow] = useState(() => Date.now());
  const units = new UnitsService('en-US', unitSystem);
  const dist = units.formatDistance(meters);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  return (
    <div className={styles.bar} role="status" aria-label="Tripmeter">
      <div className={styles.scanStripe} aria-hidden="true" />
      <span className={`lbl ${styles.label}`}>TRIP</span>
      <span className={`mono ${styles.val}`}>
        {dist.value} {dist.unit}
      </span>
      <span className={styles.dot}>·</span>
      <span className={`mono ${styles.val}`}>{formatDuration(now - startedAt)}</span>
      <button className={`lbl ${styles.reset}`} onClick={reset}>
        RESET
      </button>
    </div>
  );
}
