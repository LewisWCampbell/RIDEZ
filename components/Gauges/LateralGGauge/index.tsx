'use client';
import styles from './index.module.css';

export type LateralGGaugeProps = {
  gx: number | null;
  motionActive: boolean;
};

const MAX_G = 1.5; // ±1.5g maps to bar edges

export function LateralGGauge({ gx, motionActive }: LateralGGaugeProps) {
  const hasValue = gx !== null && gx !== undefined;
  const gxText = hasValue ? `${gx! >= 0 ? '+' : ''}${gx!.toFixed(2)} g` : '—';

  // Dot position: 50% + clamp(gx / MAX_G, -1, 1) * 45%
  const clampedRatio = hasValue ? Math.max(-1, Math.min(1, gx! / MAX_G)) : 0;
  const dotPct = 50 + clampedRatio * 45;

  const isActive = hasValue && motionActive;
  const hint = !hasValue && !motionActive ? 'motion off' : null;

  return (
    <div className={styles.card}>
      <div className={styles.accentBar} />
      <div className={styles.inner}>
        <span className={styles.label}>LATERAL G</span>

        <div className={styles.barWrap}>
          {/* Scale lines at -MAX_G, 0, +MAX_G */}
          <div className={styles.barTrack} data-dimmed={!isActive}>
            {/* Center tick line */}
            <div className={styles.centerTick} />
            {/* Moving dot */}
            <div
              className={styles.dot}
              style={{ left: `${dotPct}%` }}
              data-active={isActive}
            />
          </div>
        </div>

        <div className={styles.scaleRow}>
          <span className={styles.scaleLabel}>L</span>
          <span className={styles.scaleLabel}>R</span>
        </div>

        <div className={styles.numericRow}>
          <span className={styles.numericValue} data-active={isActive}>
            {gxText}
          </span>
          <div className={styles.hintSlot}>
            {hint && <span className={styles.hint}>{hint}</span>}
          </div>
        </div>
      </div>
    </div>
  );
}
