'use client';
import { useEffect, useRef, useState } from 'react';
import styles from './index.module.css';
import { useTripmeter } from '@/stores/tripmeterStore';
import { useTelemetry } from '@/stores/telemetryStore';
import { useDriverScore } from '@/stores/driverScoreStore';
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

// ── Embedded acceleration sparkline ────────────────────────────────
// Lives in the top bar (used to be a separate corner gauge). Computes
// longitudinal accel from speed deltas in the GPS sample stream.
const SPARK_WIDTH = 200;
const SPARK_HEIGHT = 22;
const SPARK_WINDOW_MS = 10_000;
const MAX_ACCEL_MS2 = 3;

type SpeedPt = { ts: number; speedMps: number };
type AccelPt = { ts: number; aMs2: number };

export function Tripmeter({
  unitSystem,
  hidden = false,
}: {
  unitSystem: UnitSystem;
  /**
   * When true, the bar fades out via CSS opacity transition but
   * the component stays mounted — preserving trip distance, accel
   * sparkline history, and the per-second timer state. Used by
   * BasicHud to clear the top of the screen while the scan picker
   * is open without losing any of the live readouts.
   */
  hidden?: boolean;
}) {
  const meters = useTripmeter((s) => s.meters);
  const startedAt = useTripmeter((s) => s.startedAt);
  const resetTripmeter = useTripmeter((s) => s.reset);
  const resetDriverScore = useDriverScore((s) => s.resetTrip);
  const sample = useTelemetry((s) => s.sample);

  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  // Acceleration sparkline state — speed-history ref + computed accel points
  const speedHistRef = useRef<SpeedPt[]>([]);
  const [accelPoints, setAccelPoints] = useState<AccelPt[]>([]);

  useEffect(() => {
    if (!sample || sample.speedMps === null) return;
    const sampleTs = sample.ts;
    const hist = speedHistRef.current;
    hist.push({ ts: sampleTs, speedMps: sample.speedMps });
    while (hist.length > 0 && hist[0]!.ts < sampleTs - SPARK_WINDOW_MS) hist.shift();

    const computed: AccelPt[] = [];
    for (let i = 1; i < hist.length; i++) {
      const a = hist[i - 1]!;
      const b = hist[i]!;
      const dt = (b.ts - a.ts) / 1000;
      if (dt > 0) {
        computed.push({ ts: b.ts, aMs2: (b.speedMps - a.speedMps) / dt });
      }
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setAccelPoints(computed);
  }, [sample]);

  const units = new UnitsService('en-US', unitSystem);
  const dist = units.formatDistance(meters);

  // Sparkline geometry
  const latestTs = accelPoints[accelPoints.length - 1]?.ts ?? sample?.ts ?? 0;
  const sparkCy = SPARK_HEIGHT / 2;
  const toSparkX = (ts: number) =>
    ((ts - (latestTs - SPARK_WINDOW_MS)) / SPARK_WINDOW_MS) * SPARK_WIDTH;
  const toSparkY = (a: number) =>
    sparkCy -
    Math.max(-MAX_ACCEL_MS2, Math.min(MAX_ACCEL_MS2, a)) /
      MAX_ACCEL_MS2 *
      (SPARK_HEIGHT / 2 - 1);
  const sparkPath = accelPoints
    .map(
      (p, i) =>
        `${i === 0 ? 'M' : 'L'} ${toSparkX(p.ts).toFixed(1)} ${toSparkY(p.aMs2).toFixed(1)}`,
    )
    .join(' ');

  const lastA = accelPoints[accelPoints.length - 1]?.aMs2 ?? null;
  const sparkTier =
    lastA === null ? 'idle' : lastA > 0.5 ? 'accel' : lastA < -0.5 ? 'brake' : 'idle';
  const sparkColor =
    sparkTier === 'accel'
      ? 'var(--neon-cyan)'
      : sparkTier === 'brake'
        ? 'var(--accent)'
        : 'var(--fg-3)';

  function handleReset() {
    resetTripmeter();
    resetDriverScore();
    // Clear the embedded acceleration sparkline's local rolling
    // window so RESET also visibly wipes the bar's gauge content —
    // not just trip distance / time / records.
    speedHistRef.current = [];
    setAccelPoints([]);
  }

  return (
    <div
      className={styles.bar}
      role="status"
      aria-label="Tripmeter and acceleration"
      data-hidden={hidden ? 'true' : undefined}
      aria-hidden={hidden ? 'true' : undefined}
    >
      <span className={`lbl ${styles.label}`}>TRIP</span>
      <span className={`mono ${styles.val}`}>
        {dist.value} {dist.unit}
      </span>
      <span className={styles.dot}>·</span>
      <span className={`mono ${styles.val}`}>
        {formatDuration(now - startedAt)}
      </span>

      <div
        className={styles.sparkSlot}
        data-tier={sparkTier}
        role="img"
        aria-label="Acceleration over the last 10 seconds"
      >
        <span className={styles.sparkLabel}>ACCEL</span>
        <svg
          className={styles.spark}
          viewBox={`0 0 ${SPARK_WIDTH} ${SPARK_HEIGHT}`}
          preserveAspectRatio="none"
        >
          <line
            x1="0"
            y1={sparkCy}
            x2={SPARK_WIDTH}
            y2={sparkCy}
            stroke="rgba(255,255,255,0.12)"
            strokeWidth="1"
            strokeDasharray="2 3"
          />
          {accelPoints.length > 1 && (
            <path
              d={sparkPath}
              fill="none"
              stroke={sparkColor}
              strokeWidth="1.5"
              strokeLinejoin="round"
              strokeLinecap="round"
              style={
                sparkTier === 'idle'
                  ? undefined
                  : { filter: `drop-shadow(0 0 3px ${sparkColor})` }
              }
            />
          )}
        </svg>
        <span className={styles.sparkReadout}>
          {lastA === null ? '—' : `${lastA >= 0 ? '+' : ''}${lastA.toFixed(1)}`}
        </span>
      </div>

      <button className={`lbl ${styles.reset}`} onClick={handleReset}>
        RESET
      </button>
    </div>
  );
}
