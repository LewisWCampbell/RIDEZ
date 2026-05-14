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
const ARC_RADIUS = 90;
const ARC_CIRCUMFERENCE = Math.PI * ARC_RADIUS; // half circle

export function SpeedGauge({ value, unit, speedMps, gpsActive }: SpeedGaugeProps) {
  const isImperial = unit.toUpperCase() === 'MPH';
  const maxSpeed = isImperial ? MAX_MPH : MAX_KMH;

  const numericValue = typeof value === 'number' ? value : null;
  const isMoving = numericValue !== null && numericValue > 0;

  const fillPct =
    numericValue !== null ? Math.min((numericValue / maxSpeed) * 100, 100) : 0;
  const dashOffset = ARC_CIRCUMFERENCE * (1 - fillPct / 100);

  // Show 'stationary' hint when GPS is active but no speed is available
  const hint = speedMps === null && gpsActive ? 'stationary' : null;

  return (
    <div className={styles.card}>
      <div className={styles.inner}>
        <span className={styles.label}>SPEED</span>
        <div className={styles.tachWrap}>
          <svg className={styles.tach} viewBox="0 0 200 110" aria-hidden="true">
            <defs>
              <linearGradient id="speedGrad" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="var(--gauge-accent)" />
                <stop offset="50%" stopColor="var(--gauge-accent)" />
                <stop offset="100%" stopColor="var(--gauge-accent)" />
              </linearGradient>
            </defs>
            {/* Track */}
            <path
              d="M 10 100 A 90 90 0 0 1 190 100"
              stroke="var(--bg-3)"
              strokeWidth="6"
              fill="none"
            />
            {/* Fill */}
            <path
              d="M 10 100 A 90 90 0 0 1 190 100"
              stroke="url(#speedGrad)"
              strokeWidth="6"
              fill="none"
              strokeDasharray={ARC_CIRCUMFERENCE}
              strokeDashoffset={dashOffset}
              strokeLinecap="round"
              className={styles.tachFill}
            />
          </svg>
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
        </div>
        <div className={styles.hintSlot}>
          {hint && <span className={styles.hint}>{hint}</span>}
        </div>
      </div>
    </div>
  );
}
