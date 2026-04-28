'use client';
import { useEffect, useReducer } from 'react';
import styles from './index.module.css';

export type LateralGGaugeProps = {
  gx: number | null;
  gy: number | null;
  motionActive: boolean;
};

const HISTORY_LEN = 30;
const MAX_G = 1.5;
const SIZE = 140;

type Point = { x: number; y: number };

function historyReducer(state: Point[], action: { type: 'push'; point: Point } | { type: 'clear' }): Point[] {
  if (action.type === 'clear') return [];
  const next = [...state, action.point];
  return next.length > HISTORY_LEN ? next.slice(next.length - HISTORY_LEN) : next;
}

export function LateralGGauge({ gx, gy, motionActive }: LateralGGaugeProps) {
  const [history, dispatch] = useReducer(historyReducer, []);

  useEffect(() => {
    if (gx !== null && gy !== null) {
      dispatch({ type: 'push', point: { x: gx, y: gy } });
    }
  }, [gx, gy]);

  const cx = SIZE / 2;
  const cy = SIZE / 2;
  const scale = (SIZE / 2 - 8) / MAX_G; // 8px margin from edge

  const toX = (v: number) => cx + Math.max(-MAX_G, Math.min(MAX_G, v)) * scale;
  const toY = (v: number) => cy - Math.max(-MAX_G, Math.min(MAX_G, v)) * scale; // y flipped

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
        {/* Trail */}
        {history.map((p, i) => (
          <circle
            key={i}
            cx={toX(p.x)}
            cy={toY(p.y)}
            r="2"
            fill="var(--accent)"
            opacity={(i + 1) / history.length * 0.4}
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
