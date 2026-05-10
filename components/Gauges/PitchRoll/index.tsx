'use client';
import { useEffect, useState } from 'react';
import styles from './index.module.css';
import { useOrientation } from '@/stores/orientationStore';

const SIZE = 56;
const READOUT_INTERVAL_MS = 250;

/**
 * DeviceOrientationEvent's beta/gamma are reported relative to the device's
 * hardware reference frame, not the user-visible screen orientation. When
 * the phone is rotated to landscape the user expects "tilt forward" to
 * still pitch the horizon, but the sensor axis they're now tilting around
 * has changed. Remap so pitch/roll always match the screen's "up" axis.
 */
function remapForOrientation(
  beta: number | null,
  gamma: number | null,
  angle: number,
): { pitch: number | null; roll: number | null } {
  if (beta === null || gamma === null) return { pitch: beta, roll: gamma };
  switch (angle) {
    case 90:
      // Landscape, rotated counter-clockwise (top-of-phone is now to the right)
      return { pitch: gamma, roll: -beta };
    case -90:
    case 270:
      // Landscape, rotated clockwise (top-of-phone is now to the left)
      return { pitch: -gamma, roll: beta };
    case 180:
      // Upside-down portrait
      return { pitch: -beta, roll: -gamma };
    case 0:
    default:
      return { pitch: beta, roll: gamma };
  }
}

function getOrientationAngle(): number {
  if (typeof window === 'undefined') return 0;
  const screenOrientation = window.screen?.orientation;
  if (screenOrientation && typeof screenOrientation.angle === 'number') {
    return screenOrientation.angle;
  }
  // iOS Safari legacy fallback (deprecated but still emitted)
  const legacy = (window as unknown as { orientation?: number }).orientation;
  if (typeof legacy === 'number') return legacy;
  return 0;
}

/**
 * Artificial-horizon style pitch/roll indicator using DeviceOrientation
 * data. Reads beta (pitch) + gamma (roll), draws a horizon line that
 * tilts and shifts within a fixed circular viewport.
 */
export function PitchRoll() {
  const sample = useOrientation((s) => s.sample);

  // Track screen orientation so beta/gamma get remapped when the user
  // rotates the device. screen.orientation fires `change` events when
  // available; orientationchange is the legacy iOS event.
  const [orientationAngle, setOrientationAngle] = useState(() =>
    typeof window === 'undefined' ? 0 : getOrientationAngle(),
  );
  useEffect(() => {
    const handler = () => setOrientationAngle(getOrientationAngle());
    window.addEventListener('orientationchange', handler);
    const screenOrientation = window.screen?.orientation;
    screenOrientation?.addEventListener?.('change', handler);
    return () => {
      window.removeEventListener('orientationchange', handler);
      screenOrientation?.removeEventListener?.('change', handler);
    };
  }, []);

  const live = remapForOrientation(sample?.beta ?? null, sample?.gamma ?? null, orientationAngle);
  const beta = live.pitch;
  const gamma = live.roll;

  // Throttled values used only for the P/R text readout — the dial itself
  // continues to update at the device's native rate.
  const [readout, setReadout] = useState<{ beta: number | null; gamma: number | null }>({ beta: null, gamma: null });
  useEffect(() => {
    const id = setInterval(() => {
      const latest = useOrientation.getState().sample;
      const remapped = remapForOrientation(
        latest?.beta ?? null,
        latest?.gamma ?? null,
        getOrientationAngle(),
      );
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setReadout({ beta: remapped.pitch, gamma: remapped.roll });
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
