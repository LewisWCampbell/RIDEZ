'use client';
import { useEffect, useState } from 'react';
import styles from './index.module.css';
import { useOrientation } from '@/stores/orientationStore';

const SIZE = 56;
const READOUT_INTERVAL_MS = 250;

/**
 * Artificial-horizon style pitch/roll indicator using DeviceOrientation
 * data. Reads beta (pitch) + gamma (roll), draws a horizon line that
 * tilts and shifts within a fixed circular viewport.
 */
export function PitchRoll() {
  const sample = useOrientation((s) => s.sample);
  const beta = sample?.beta ?? null; // pitch, [-180, 180]
  const gamma = sample?.gamma ?? null; // roll, [-90, 90]

  // Throttled values used only for the P/R text readout — the dial itself
  // continues to update at the device's native rate.
  const [readout, setReadout] = useState<{ beta: number | null; gamma: number | null }>({ beta: null, gamma: null });
  useEffect(() => {
    const id = setInterval(() => {
      const latest = useOrientation.getState().sample;
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setReadout({ beta: latest?.beta ?? null, gamma: latest?.gamma ?? null });
    }, READOUT_INTERVAL_MS);
    return () => clearInterval(id);
  }, []);

  const center = SIZE / 2;
  const radius = SIZE / 2 - 2;

  // Pitch shifts the horizon line up/down. Map ±45° → ±18px (about half
  // the radius), clamped so extreme tilt doesn't push it off the viewport.
  const pitchShiftPx = beta === null ? 0 : Math.max(-radius, Math.min(radius, (beta / 45) * 18));

  // Roll rotates the horizon line. gamma in [-90, 90].
  const rollDeg = gamma ?? 0;

  return (
    <div className={styles.tile}>
      <span className={styles.label}>HORIZON</span>
      <div className={styles.body}>
      <svg
        className={styles.dial}
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        aria-hidden="true"
        role="presentation"
      >
        <defs>
          <clipPath id="pitchroll-clip">
            <circle cx={center} cy={center} r={radius} />
          </clipPath>
        </defs>

        {/* Outer dial ring */}
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="var(--bg-3)"
          stroke="rgba(255, 255, 255, 0.18)"
          strokeWidth="1"
        />

        {/* Sky / ground horizon plane — clipped to circle, rotated by roll,
            translated by pitch */}
        <g
          clipPath="url(#pitchroll-clip)"
          transform={`rotate(${-rollDeg} ${center} ${center}) translate(0 ${pitchShiftPx})`}
        >
          {/* Sky */}
          <rect
            x={-SIZE}
            y={-SIZE}
            width={SIZE * 3}
            height={SIZE * 1.5}
            fill="color-mix(in oklab, var(--neon-cyan) 18%, var(--bg-3))"
          />
          {/* Ground */}
          <rect
            x={-SIZE}
            y={SIZE / 2}
            width={SIZE * 3}
            height={SIZE * 1.5}
            fill="color-mix(in oklab, var(--accent) 22%, var(--bg-3))"
          />
          {/* Horizon line */}
          <line
            x1={-SIZE}
            x2={SIZE * 2}
            y1={SIZE / 2}
            y2={SIZE / 2}
            stroke="var(--fg)"
            strokeWidth="1"
          />
        </g>

        {/* Fixed crosshair / aircraft mark — does NOT rotate or translate */}
        <line x1={center - 12} y1={center} x2={center - 4} y2={center} stroke="var(--fg)" strokeWidth="2" />
        <line x1={center + 4} y1={center} x2={center + 12} y2={center} stroke="var(--fg)" strokeWidth="2" />
        <circle cx={center} cy={center} r="1.5" fill="var(--fg)" />

        {/* Outer roll tick marks at 0/30/60/90 */}
        {[-60, -30, 0, 30, 60].map((deg) => {
          const rad = ((deg - 90) * Math.PI) / 180;
          const inner = radius - 4;
          const outer = radius;
          return (
            <line
              key={deg}
              x1={center + Math.cos(rad) * inner}
              y1={center + Math.sin(rad) * inner}
              x2={center + Math.cos(rad) * outer}
              y2={center + Math.sin(rad) * outer}
              stroke="rgba(255, 255, 255, 0.4)"
              strokeWidth={deg === 0 ? 2 : 1}
            />
          );
        })}
      </svg>
      <div className={styles.readout}>
        <span>P {readout.beta !== null ? Math.round(readout.beta) : '—'}°</span>
        <span>R {readout.gamma !== null ? Math.round(readout.gamma) : '—'}°</span>
      </div>
      </div>
    </div>
  );
}
