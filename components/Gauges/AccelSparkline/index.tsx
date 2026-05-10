'use client';
import { useEffect, useRef, useState } from 'react';
import styles from './index.module.css';
import { useTelemetry } from '@/stores/telemetryStore';

/**
 * Longitudinal acceleration sparkline.
 *
 * Derives accel from speed delta over the last 10 seconds of GPS samples
 * (so it works on iOS Safari which often hides motion-event longitudinal
 * accel). Positive values = accelerating, negative = braking.
 *
 * Renders a horizontal line chart with a center zero line. Bar to the
 * right shows the current value as a wide indicator.
 */

const WIDTH = 132;
const HEIGHT = 36;
const WINDOW_MS = 10_000;
// Vertical scaling: ±3 m/s² = full bar height. About 0.3G of accel/brake.
const MAX_ACCEL = 3;

type AccelPoint = { ts: number; aMs2: number };

export function AccelSparkline() {
  const sample = useTelemetry((s) => s.sample);
  const historyRef = useRef<{ ts: number; speedMps: number }[]>([]);
  const [points, setPoints] = useState<AccelPoint[]>([]);

  // Accumulate speed samples in the ref and recompute the accel sparkline
  // on each new sample. setPoints fires at most ~1Hz (GPS rate), so the
  // cascading-render concern the lint flags is negligible.
  useEffect(() => {
    if (!sample || sample.speedMps === null) return;
    const sampleTs = sample.ts;
    const hist = historyRef.current;
    hist.push({ ts: sampleTs, speedMps: sample.speedMps });
    while (hist.length > 0 && hist[0]!.ts < sampleTs - WINDOW_MS) hist.shift();

    const accelPoints: AccelPoint[] = [];
    for (let i = 1; i < hist.length; i++) {
      const a = hist[i - 1]!;
      const b = hist[i]!;
      const dt = (b.ts - a.ts) / 1000;
      if (dt > 0) {
        accelPoints.push({ ts: b.ts, aMs2: (b.speedMps - a.speedMps) / dt });
      }
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPoints(accelPoints);
  }, [sample]);

  // Time horizon for the X axis: anchor on the latest sample if available
  // (avoids calling Date.now() during render), falling back to "right now"
  // shaped from the last known sample timestamp.
  const latestTs = points[points.length - 1]?.ts ?? sample?.ts ?? 0;
  const cy = HEIGHT / 2;
  const toX = (ts: number) => ((ts - (latestTs - WINDOW_MS)) / WINDOW_MS) * WIDTH;
  const toY = (a: number) => cy - Math.max(-MAX_ACCEL, Math.min(MAX_ACCEL, a)) / MAX_ACCEL * (HEIGHT / 2 - 2);

  const path = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(p.ts).toFixed(1)} ${toY(p.aMs2).toFixed(1)}`)
    .join(' ');

  const last = points[points.length - 1];
  const lastA = last?.aMs2 ?? null;
  const tier =
    lastA === null ? 'idle' : lastA > 0.5 ? 'accel' : lastA < -0.5 ? 'brake' : 'idle';

  // Line + dot color follow the tier so the sparkline reads as a "live wire"
  // that flips between cyan (accel) and red (brake).
  const lineColor =
    tier === 'accel' ? 'var(--neon-cyan)' : tier === 'brake' ? 'var(--accent)' : 'var(--fg-2)';

  return (
    <div className={styles.tile} data-tier={tier}>
      <span className={styles.label}>ACCEL</span>
      <svg
        className={styles.chart}
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        {/* Zero line */}
        <line x1="0" y1={cy} x2={WIDTH} y2={cy} stroke="rgba(255,255,255,0.14)" strokeWidth="1" strokeDasharray="2 3" />
        {/* Sparkline */}
        {points.length > 1 && (
          <path
            d={path}
            fill="none"
            stroke={lineColor}
            strokeWidth="2"
            strokeLinejoin="round"
            strokeLinecap="round"
            style={{
              filter:
                tier === 'idle'
                  ? undefined
                  : `drop-shadow(0 0 4px ${lineColor})`,
            }}
          />
        )}
        {/* Current dot */}
        {last && (
          <circle
            cx={toX(last.ts)}
            cy={toY(last.aMs2)}
            r="3"
            fill={lineColor}
            style={
              tier === 'idle'
                ? undefined
                : { filter: `drop-shadow(0 0 4px ${lineColor})` }
            }
          />
        )}
      </svg>
      <div className={styles.readout}>
        {lastA === null ? '—' : `${lastA >= 0 ? '+' : ''}${lastA.toFixed(1)} m/s²`}
      </div>
    </div>
  );
}
