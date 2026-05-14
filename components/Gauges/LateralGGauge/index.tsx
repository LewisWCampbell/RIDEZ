'use client';
import { useEffect, useReducer, useRef, useState } from 'react';
import styles from './index.module.css';
import { useMotion } from '@/stores/motionStore';
import { useTripmeter } from '@/stores/tripmeterStore';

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

// X/Y readout updates every READOUT_INTERVAL_MS. Slow enough to read,
// fast enough to feel live. The pad / dot / trail still update at the
// device's native rate (~30Hz on iOS).
const READOUT_INTERVAL_MS = 250;

export function LateralGGauge({ motionActive }: LateralGGaugeProps) {
  // Subscribe to the high-frequency motion store directly (not the 1Hz
  // telemetry sample). On iOS this updates at ~30Hz, so the dot tracks
  // device motion without GPS-tick latency.
  const sample = useMotion((s) => s.sample);
  const gx = sample?.gx ?? null;
  const gy = sample?.gy ?? null;

  // Throttled values used only for the X/Y text readout, so the digits
  // don't flicker 30 times a second.
  const [readout, setReadout] = useState<{ gx: number | null; gy: number | null }>({ gx: null, gy: null });
  useEffect(() => {
    const id = setInterval(() => {
      const latest = useMotion.getState().sample;
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setReadout({ gx: latest?.gx ?? null, gy: latest?.gy ?? null });
    }, READOUT_INTERVAL_MS);
    return () => clearInterval(id);
  }, []);

  const [trail, dispatch] = useReducer(trailReducer, []);

  // Session-wide lateral-G peaks. Refs avoid an extra re-render on every
  // sample; we mirror to state only when a new high-water mark is set so
  // the SVG re-renders. Peaks persist for the whole session — refresh
  // the page to clear them.
  const peakNegRef = useRef(0);
  const peakPosRef = useRef(0);
  const [peakNeg, setPeakNeg] = useState(0);
  const [peakPos, setPeakPos] = useState(0);

  useEffect(() => {
    if (gx !== null && gy !== null && sample) {
      dispatch({ type: 'push', point: { x: gx, y: gy, ts: sample.ts } });
    }
    if (gx !== null) {
      if (gx < peakNegRef.current) {
        peakNegRef.current = gx;
        setPeakNeg(gx);
      }
      if (gx > peakPosRef.current) {
        peakPosRef.current = gx;
        setPeakPos(gx);
      }
    }
  }, [gx, gy, sample]);

  // Global trip reset hook — the RESET button in the top bar bumps
  // tripmeterStore.startedAt; everything else that should be cleared
  // (peaks, motion trail) listens for that and zeroes itself, so RESET
  // truly resets every gauge's accumulated bounds — not just trip
  // distance and the driver-score records.
  const tripStartedAt = useTripmeter((s) => s.startedAt);
  useEffect(() => {
    peakNegRef.current = 0;
    peakPosRef.current = 0;
    setPeakNeg(0);
    setPeakPos(0);
    dispatch({ type: 'clear' });
  }, [tripStartedAt]);

  const cx = SIZE / 2;
  const cy = SIZE / 2;
  const scale = (SIZE / 2 - 8) / MAX_G; // 8px margin from edge

  const toX = (v: number) => cx + Math.max(-MAX_G, Math.min(MAX_G, v)) * scale;
  const toY = (v: number) => cy - Math.max(-MAX_G, Math.min(MAX_G, v)) * scale; // y flipped

  // Most recent point fades the strongest; oldest is nearly transparent.
  const trailLen = trail.length;

  // Lateral-G bar geometry — separate horizontal indicator that
  // shows ONLY the X (lateral / side-to-side) component, clamped to
  // MAX_G. Bar viewBox is 100 wide so we can pin tick marks at
  // round percentages. Fill grows from the center toward the side
  // matching the lateral direction: cornering left → fill grows left,
  // cornering right → fill grows right.
  const LAT_BAR_W = 100;
  const lateralFillPct =
    gx === null ? 0 : Math.max(-1, Math.min(1, gx / MAX_G));
  const lateralFillX = LAT_BAR_W / 2 + (lateralFillPct * LAT_BAR_W) / 2;
  const lateralFillStart = Math.min(LAT_BAR_W / 2, lateralFillX);
  const lateralFillWidth = Math.abs(lateralFillX - LAT_BAR_W / 2);

  // Peak marker x-positions on the bar (clamped to MAX_G).
  const peakNegPct = Math.max(-1, peakNeg / MAX_G);
  const peakPosPct = Math.min(1, peakPos / MAX_G);
  const peakNegX = LAT_BAR_W / 2 + (peakNegPct * LAT_BAR_W) / 2;
  const peakPosX = LAT_BAR_W / 2 + (peakPosPct * LAT_BAR_W) / 2;

  return (
    <div className={styles.wrap}>
      <span className={styles.label}>G-FORCE</span>
      <div className={styles.body}>
        <svg className={styles.pad} viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden="true">
          {/* Concentric rings — red-tinted so the gauge reads as a single
              red unit instead of a gray grid with red dots on top. */}
          <circle cx={cx} cy={cy} r={(SIZE / 2 - 8) * (0.5 / MAX_G)} fill="none" stroke="color-mix(in oklab, var(--gauge-accent) 35%, transparent)" strokeWidth="1" />
          <circle cx={cx} cy={cy} r={(SIZE / 2 - 8) * (1 / MAX_G)} fill="none" stroke="color-mix(in oklab, var(--gauge-accent) 45%, transparent)" strokeWidth="1" />
          <circle cx={cx} cy={cy} r={SIZE / 2 - 8} fill="none" stroke="color-mix(in oklab, var(--gauge-accent) 60%, transparent)" strokeWidth="1.2" />
          {/* Crosshair */}
          <line x1={cx} y1={8} x2={cx} y2={SIZE - 8} stroke="color-mix(in oklab, var(--gauge-accent) 25%, transparent)" strokeWidth="1" />
          <line x1={8} y1={cy} x2={SIZE - 8} y2={cy} stroke="color-mix(in oklab, var(--gauge-accent) 25%, transparent)" strokeWidth="1" />
          {/* Trail (older = more transparent) */}
          {trail.map((p, i) => (
            <circle
              key={p.ts}
              cx={toX(p.x)}
              cy={toY(p.y)}
              r="2"
              fill="var(--gauge-accent)"
              opacity={((i + 1) / trailLen) * 0.4}
            />
          ))}
          {/* Current dot */}
          {gx !== null && gy !== null && (
            <circle
              cx={toX(gx)}
              cy={toY(gy)}
              r="5"
              fill="var(--gauge-accent)"
              className={styles.currentDot}
            />
          )}
        </svg>
        <div className={styles.readout}>
          <span className={styles.coord}>X {readout.gx !== null ? readout.gx.toFixed(2) : '—'}</span>
          <span className={styles.coord}>Y {readout.gy !== null ? readout.gy.toFixed(2) : '—'}</span>
          {!motionActive && <span className={styles.hint}>motion off</span>}
        </div>
      </div>

      {/* Dedicated lateral-G bar — racing-telemetry style. Fill grows
          from center toward the side matching the cornering direction
          (left = lateral-G negative, right = positive). The 2D pad
          above shows both axes; this isolates lateral so cornering
          intensity reads at a glance without parsing the dot's X
          position on the pad. */}
      <svg
        className={styles.lateralBar}
        viewBox={`0 0 ${LAT_BAR_W} 10`}
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        {/* Baseline — full-width track */}
        <line
          x1={0}
          y1={5}
          x2={LAT_BAR_W}
          y2={5}
          stroke="color-mix(in oklab, var(--gauge-accent) 22%, transparent)"
          strokeWidth={1}
        />
        {/* Inner ticks at ±0.5G (33% of the way to the edge — MAX_G is 1.5) */}
        <line x1={LAT_BAR_W * 0.333} y1={3} x2={LAT_BAR_W * 0.333} y2={7} stroke="color-mix(in oklab, var(--gauge-accent) 30%, transparent)" strokeWidth={0.8} />
        <line x1={LAT_BAR_W * 0.667} y1={3} x2={LAT_BAR_W * 0.667} y2={7} stroke="color-mix(in oklab, var(--gauge-accent) 30%, transparent)" strokeWidth={0.8} />
        {/* Center tick — 0G */}
        <line
          x1={LAT_BAR_W / 2}
          y1={1}
          x2={LAT_BAR_W / 2}
          y2={9}
          stroke="color-mix(in oklab, var(--gauge-accent) 55%, transparent)"
          strokeWidth={1}
        />
        {/* Peak markers — high-water marks on each side. Full-bar
            height so they read as the boldest verticals on the bar.
            Bright color + slight glow makes them pop above the fainter
            inner ticks. */}
        {peakNeg < -0.05 && (
          <line
            x1={peakNegX}
            y1={0}
            x2={peakNegX}
            y2={10}
            stroke="color-mix(in oklab, var(--gauge-accent) 95%, white)"
            strokeWidth={1.6}
            opacity={0.95}
          />
        )}
        {peakPos > 0.05 && (
          <line
            x1={peakPosX}
            y1={0}
            x2={peakPosX}
            y2={10}
            stroke="color-mix(in oklab, var(--gauge-accent) 95%, white)"
            strokeWidth={1.6}
            opacity={0.95}
          />
        )}
        {/* Fill rect — origin at center, extends toward current lateral */}
        {gx !== null && Math.abs(gx) > 0.02 && (
          <rect
            x={lateralFillStart}
            y={2.5}
            width={lateralFillWidth}
            height={5}
            fill="var(--gauge-accent)"
            opacity={0.85}
          />
        )}
      </svg>

      {/* Peak readouts — the actual maximum lateral-G recorded on each
          side this session. The watermarks on the bar above show WHERE
          the peak landed; these numbers show HOW MUCH. Tap the row to
          clear and start a fresh peak hunt. */}
      <button
        type="button"
        className={styles.peakRow}
        onClick={() => {
          peakNegRef.current = 0;
          peakPosRef.current = 0;
          setPeakNeg(0);
          setPeakPos(0);
        }}
        aria-label="Clear lateral-G peak readings"
      >
        <span className={styles.peakL}>
          L {peakNeg < -0.05 ? `${Math.abs(peakNeg).toFixed(2)}` : '—'}
        </span>
        <span className={styles.peakR}>
          {peakPos > 0.05 ? `${peakPos.toFixed(2)}` : '—'} R
        </span>
      </button>
    </div>
  );
}
