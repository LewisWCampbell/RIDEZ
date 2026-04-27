'use client';
import styles from './index.module.css';

export type SpeedGaugeProps = {
  /** Numeric speed value already converted to display units, or '—' */
  value: number | string;
  unit: string;
  /** Raw m/s value to determine if truly stationary vs. null */
  speedMps: number | null;
  gpsActive: boolean;
};

const MAX_MPH = 80;
const MAX_KMH = 130;

export function SpeedGauge({ value, unit, speedMps, gpsActive }: SpeedGaugeProps) {
  const isImperial = unit.toUpperCase() === 'MPH';
  const maxSpeed = isImperial ? MAX_MPH : MAX_KMH;

  const numericValue = typeof value === 'number' ? value : null;
  const isMoving = numericValue !== null && numericValue > 0;

  const barPct =
    numericValue !== null ? Math.min((numericValue / maxSpeed) * 100, 100) : 0;

  // Tick label positions
  const ticks = [
    { pct: 0, label: '0' },
    { pct: 50, label: String(Math.round(maxSpeed / 2)) },
    { pct: 100, label: String(maxSpeed) },
  ];

  // Show 'stationary' hint when GPS is active but no speed is available
  const hint = speedMps === null && gpsActive ? 'stationary' : null;

  return (
    <div className={styles.card}>
      <div className={styles.accentBar} />
      <div className={styles.inner}>
        <span className={styles.label}>SPEED</span>
        <div className={styles.valueRow}>
          <span
            className={styles.value}
            data-moving={isMoving}
            aria-live="polite"
          >
            {value}
          </span>
          <span className={styles.unit}>{unit.toUpperCase()}</span>
        </div>
        <div className={styles.hintSlot}>
          {hint && <span className={styles.hint}>{hint}</span>}
        </div>
        <div className={styles.barTrack}>
          <div
            className={styles.barFill}
            style={{ width: `${barPct}%` }}
          />
        </div>
        <div className={styles.ticks}>
          {ticks.map((t) => (
            <div
              key={t.pct}
              className={styles.tick}
              style={{ left: `${t.pct}%` }}
            >
              <div className={styles.tickMark} />
              <span className={styles.tickLabel}>{t.label}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
