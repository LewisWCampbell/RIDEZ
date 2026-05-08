'use client';
import { useEffect, useReducer } from 'react';
import styles from './index.module.css';
import { useMotion } from '@/stores/motionStore';

export type LateralGGaugeProps = {
  /** Whether motion samples are currently flowing (controls "motion off" hint). */
  motionActive: boolean;
};

const MAX_G = 1.5;
const SIZE = 140;
const TRAIL_DURATION_MS = 2000; // last 2 seconds of motion history

type TrailPoint = { x: number; y: number; ts: number };

function trailReducer(state: TrailPoint[], action: { type: 'push'; point: TrailPoint } | { type: 'clear' }): TrailPoint[] {
  if (action.type === 'clear') return [];
  // Drop anything older than TRAIL_DURATION_MS, then append the new point.
  const cutoff = action.point.ts - TRAIL_DURATION_MS;
  const filtered = state.filter((p) => p.ts >= cutoff);
  filtered.push(action.point);
  return filtered;
}

export function LateralGGauge({ motionActive }: LateralGGaugeProps) {
  // Subscribe to the high-frequency motion store directly (not the 1Hz
  // telemetry sample). On iOS this updates at ~30Hz, so the dot tracks
  // device motion without GPS-tick latency.
  const sample = useMotion((s) => s.sample);
  const gx = sample?.gx ?? null;
  const gy = sample?.gy ?? null;

  const [trail, dispatch] = useReducer(trailReducer, []);

  useEffect(() => {
    if (gx !== null && gy !== null && sample) {
      dispatch({ type: 'push', point: { x: gx, y: gy, ts: sample.ts } });
    }
  }, [gx, gy, sample]);

  const cx = SIZE / 2;
  const cy = SIZE / 2;
  const scale = (SIZE / 2 - 8) / MAX_G; // 8px margin from edge

  const toX = (v: number) => cx + Math.max(-MAX_G, Math.min(MAX_G, v)) * scale;
  const toY = (v: number) => cy - Math.max(-MAX_G, Math.min(MAX_G, v)) * scale; // y flipped

  // Most recent point fades the strongest; oldest is nearly transparent.
  const trailLen = trail.length;

  return (
    <div className={styles.wrap}>
      <span className={styles.label}>G-FORCE</span>
      <svg className={styles.pad} viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden="true">
        {/* Concentric rings */}
        <circle cx={cx} cy={cy} r={(SIZE / 2 - 8) * (0.5 / MAX_G)} fill="none" stroke="var(--border)" strokeWidth="1" />
        <circle cx={cx} cy={cy} r={(SIZE / 2 - 8) * (1 / MAX_G)} fill="none" stroke="var(--border)" strokeWidth="1" />
        <circle cx={cx} cy={cy} r={SIZE / 2 - 8} fill="none" stroke="color-mix(in oklab, var(--border) 60%, transparent)" strokeWidth="1" />
        {/* Crosshair */}
        <line x1={cx} y1={8} x2={cx} y2={SIZE - 8} stroke="color-mix(in oklab, var(--border) 60%, transparent)" strokeWidth="1" />
        <line x1={8} y1={cy} x2={SIZE - 8} y2={cy} stroke="color-mix(in oklab, var(--border) 60%, transparent)" strokeWidth="1" />
        {/* Trail (older = more transparent) */}
        {trail.map((p, i) => (
          <circle
            key={p.ts}
            cx={toX(p.x)}
            cy={toY(p.y)}
            r="2"
            fill="var(--accent)"
            opacity={((i + 1) / trailLen) * 0.4}
          />
        ))}
        {/* Current dot */}
        {gx !== null && gy !== null && (
          <circle
            cx={toX(gx)}
            cy={toY(gy)}
            r="5"
            fill="var(--accent)"
            className={styles.currentDot}
          />
        )}
      </svg>
      <div className={styles.readout}>
        <span className={styles.coord}>X {gx !== null ? gx.toFixed(2) : '—'}</span>
        <span className={styles.coord}>Y {gy !== null ? gy.toFixed(2) : '—'}</span>
      </div>
      {!motionActive && <span className={styles.hint}>motion off</span>}
    </div>
  );
}
