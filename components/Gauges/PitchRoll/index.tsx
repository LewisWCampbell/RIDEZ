'use client';
import { useEffect, useRef, useState } from 'react';
import styles from './index.module.css';
import { useOrientation } from '@/stores/orientationStore';

const SIZE = 56;
const READOUT_INTERVAL_MS = 250;

// Pitch tape geometry — vertical strip beside the horizon dial that shows
// the user's pitch as a moving scale. Visible window at neutral covers
// ±60°; tape data extends FAR beyond any plausible pitch (±360°) and the
// translate is unclamped so the visible window always lands on labeled
// content — no dark/blackout zones at extreme tilts, no "pegged tape"
// frozen state past 120°.
const TAPE_W = 24;
const TAPE_H = 56;
const TAPE_VISIBLE_DEG = 60;
const TAPE_PIX_PER_DEG = TAPE_H / 2 / TAPE_VISIBLE_DEG;
const TAPE_TICK_DEGS: number[] = (() => {
  const arr: number[] = [];
  for (let d = -360; d <= 360; d += 10) arr.push(d);
  return arr;
})();
// Number labels render every 20° all the way to ±180°. Earlier we capped
// labels at ±80° on the theory extreme pitch digits were "noise", but
// the absence of labels in the upper/lower window past 60° actually
// reads as a dark blackout zone — labels everywhere keeps the tape
// readable at any tilt.
const TAPE_LABEL_STEP = 20;
const TAPE_LABEL_MAX_DEG = 180;

// Auto-calibration: when the phone has been still for this long with low
// variance in beta/gamma, treat that as the user's natural mounted/holding
// pose (windshield mount, hand, dash cradle, whatever) and use it as zero.
const CALIB_WINDOW_MS = 2000;
const CALIB_VARIANCE_MAX = 1.5; // degrees² — std dev under ~1.2° = "still"
const CALIB_MIN_SAMPLES = 20;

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
    const handler = () => {
      setOrientationAngle(getOrientationAngle());
      // Rotating the device invalidates any zero we captured at the
      // previous angle — let auto-calibration re-fire.
      setCalibration(null);
      stillSamplesRef.current = [];
    };
    window.addEventListener('orientationchange', handler);
    const screenOrientation = window.screen?.orientation;
    screenOrientation?.addEventListener?.('change', handler);
    return () => {
      window.removeEventListener('orientationchange', handler);
      screenOrientation?.removeEventListener?.('change', handler);
    };
  }, []);

  // Calibration: zero offset captured when phone has been still for
  // CALIB_WINDOW_MS. Reapplied on every render so subsequent tilt is
  // measured relative to the mount/hold pose, not flat-on-a-table.
  const [calibration, setCalibration] = useState<{ pitch: number; roll: number } | null>(null);
  const stillSamplesRef = useRef<{ pitch: number; roll: number; ts: number }[]>([]);

  const live = remapForOrientation(sample?.beta ?? null, sample?.gamma ?? null, orientationAngle);

  useEffect(() => {
    if (!sample || live.pitch === null || live.roll === null) return;
    if (calibration) return; // already calibrated; tap to clear
    const buf = stillSamplesRef.current;
    buf.push({ pitch: live.pitch, roll: live.roll, ts: sample.ts });
    const cutoff = sample.ts - CALIB_WINDOW_MS;
    while (buf.length > 0 && buf[0]!.ts < cutoff) buf.shift();
    if (buf.length < CALIB_MIN_SAMPLES) return;
    // Variance over the rolling window
    const meanP = buf.reduce((a, b) => a + b.pitch, 0) / buf.length;
    const meanR = buf.reduce((a, b) => a + b.roll, 0) / buf.length;
    const varP = buf.reduce((a, b) => a + (b.pitch - meanP) ** 2, 0) / buf.length;
    const varR = buf.reduce((a, b) => a + (b.roll - meanR) ** 2, 0) / buf.length;
    if (varP < CALIB_VARIANCE_MAX && varR < CALIB_VARIANCE_MAX) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setCalibration({ pitch: meanP, roll: meanR });
    }
  }, [sample, calibration, live.pitch, live.roll]);

  // Apply the calibration offset so beta=0, gamma=0 means "as mounted".
  const beta = live.pitch === null ? null : (calibration ? live.pitch - calibration.pitch : live.pitch);
  const gamma = live.roll === null ? null : (calibration ? live.roll - calibration.roll : live.roll);

  function handleRecalibrate() {
    setCalibration(null);
    stillSamplesRef.current = [];
  }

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
      // Apply calibration to the throttled readout too so the digits match
      // whatever the dial is showing.
      const calibratedP =
        remapped.pitch === null
          ? null
          : calibration
            ? remapped.pitch - calibration.pitch
            : remapped.pitch;
      const calibratedR =
        remapped.roll === null
          ? null
          : calibration
            ? remapped.roll - calibration.roll
            : remapped.roll;
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setReadout({ beta: calibratedP, gamma: calibratedR });
    }, READOUT_INTERVAL_MS);
    return () => clearInterval(id);
  }, [calibration]);

  const center = SIZE / 2;
  const radius = SIZE / 2 - 2;

  // The dial only reacts to roll now; pitch lives entirely in the
  // separate pitch tape on the right side of the tile.
  const rollDeg = gamma ?? 0;

  // Keep the last non-null beta/gamma so the visuals "freeze" rather
  // than snap-to-center + dim when the orientation event briefly
  // emits null (iOS does this during screen rotations and when the
  // sensor briefly drops out). Without this hold, the user perceives
  // a "blackout flash" — the tape's translate resets to 0 + opacity
  // drops to 30% — every time beta is momentarily unavailable. */
  const lastBetaRef = useRef<number | null>(null);
  const lastGammaRef = useRef<number | null>(null);
  if (beta !== null && Number.isFinite(beta)) lastBetaRef.current = beta;
  if (gamma !== null && Number.isFinite(gamma)) lastGammaRef.current = gamma;
  // Always resolve to a finite number. Falling back to 0 (rather than
  // leaving null) means the tape never gets the special-cased
  // opacity-dimmed / snap-to-center treatment that produced the
  // earlier blackout flash.
  const effectiveBeta =
    beta !== null && Number.isFinite(beta)
      ? beta
      : lastBetaRef.current ?? 0;
  const effectiveRoll =
    gamma !== null && Number.isFinite(gamma)
      ? gamma
      : lastGammaRef.current ?? 0;

  return (
    <div
      className={styles.tile}
      onClick={handleRecalibrate}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') handleRecalibrate();
      }}
      aria-label={
        calibration
          ? 'Horizon calibrated. Tap to recalibrate at current orientation.'
          : 'Horizon: hold the phone still for 2 seconds to auto-calibrate.'
      }
      data-calibrated={calibration ? 'true' : 'false'}
    >
      <span className={styles.label}>
        HORIZON {calibration ? <span className={styles.calBadge}>★</span> : <span className={styles.calBadge} data-pending="true">…</span>}
      </span>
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

        {/* Sky / ground horizon plane — clipped to circle, rotated by roll
            only. Pitch is shown by the pitch tape, not by translating the
            horizon line up/down. Uses effectiveRoll so the dial holds
            its last position during transient sensor null states. */}
        <g
          clipPath="url(#pitchroll-clip)"
          transform={`rotate(${-effectiveRoll} ${center} ${center})`}
        >
          {/* Sky — bumped tint 18%→45% so it's clearly visible even when
              the dial is rotated 180° (sky lands at the bottom) and the
              ~black --bg-3 base would otherwise look like a blackout. */}
          <rect
            x={-SIZE}
            y={-SIZE}
            width={SIZE * 3}
            height={SIZE * 1.5}
            fill="color-mix(in oklab, var(--neon-cyan) 45%, #0a1218)"
          />
          {/* Ground — bumped tint 22%→45% for the same reason; at extreme
              rolls the ground rotates over to the top half of the dial,
              so its color needs to read clearly there too. */}
          <rect
            x={-SIZE}
            y={SIZE / 2}
            width={SIZE * 3}
            height={SIZE * 1.5}
            fill="color-mix(in oklab, var(--accent) 45%, #1a0a08)"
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

      {/* Vertical pitch tape — second gauge in the same tile.
          Shows the calibrated pitch as a moving ladder; the center
          arrows are fixed and the numbered ticks scroll past them. */}
      <svg
        className={styles.pitchTape}
        viewBox={`0 0 ${TAPE_W} ${TAPE_H}`}
        aria-hidden="true"
        role="presentation"
      >
        <defs>
          <clipPath id="pitchtape-clip">
            <rect x={0} y={0} width={TAPE_W} height={TAPE_H} rx={2} />
          </clipPath>
        </defs>

        {/* Background */}
        <rect width={TAPE_W} height={TAPE_H} rx={2} fill="var(--bg-3)" />

        {/* Tape group — translated vertically by current pitch.
            Positive beta (nose up) shifts the tape DOWN so the +N° label
            slides toward the fixed center indicator.
            No translate clamp: the ticks extend ±360° so the visible
            window always lands on labeled content, no matter how far
            the user tilts. No opacity dim either — effectiveBeta is
            always finite (last-good or 0), so the tape never goes
            ghosted. */}
        <g
          clipPath="url(#pitchtape-clip)"
          transform={`translate(0 ${effectiveBeta * TAPE_PIX_PER_DEG})`}
        >
          {TAPE_TICK_DEGS.map((deg) => {
            const y = TAPE_H / 2 - deg * TAPE_PIX_PER_DEG;
            const isLabeled =
              deg !== 0 &&
              deg % TAPE_LABEL_STEP === 0 &&
              Math.abs(deg) <= TAPE_LABEL_MAX_DEG;
            const isMajor = isLabeled;
            const isPositive = deg > 0;
            return (
              <g key={deg}>
                <line
                  x1={isMajor ? 2 : 4}
                  x2={isMajor ? 12 : 8}
                  y1={y}
                  y2={y}
                  stroke="var(--warn)"
                  strokeWidth={isMajor ? 1 : 0.7}
                  opacity={isMajor ? 0.9 : 0.55}
                />
                {isLabeled && (
                  <text
                    x={TAPE_W - 2}
                    y={y + 2}
                    fontSize="5.5"
                    fill="var(--warn)"
                    textAnchor="end"
                    fontFamily="var(--font-mono)"
                    fontWeight={800}
                  >
                    {isPositive ? `+${deg}` : `${deg}`}
                  </text>
                )}
              </g>
            );
          })}
        </g>

        {/* Fixed center indicator — gauge-accent arrows pointing at the
            current pitch value on the moving tape. Follows --gauge-accent
            (red in dark themes, royal blue in light) for consistency
            with the rest of the gauge tint. */}
        <line x1={0} x2={TAPE_W} y1={TAPE_H / 2} y2={TAPE_H / 2} stroke="var(--gauge-accent)" strokeWidth={1.2} />
        <polygon
          points={`0,${TAPE_H / 2 - 3} 4,${TAPE_H / 2} 0,${TAPE_H / 2 + 3}`}
          fill="var(--gauge-accent)"
        />
        <polygon
          points={`${TAPE_W},${TAPE_H / 2 - 3} ${TAPE_W - 4},${TAPE_H / 2} ${TAPE_W},${TAPE_H / 2 + 3}`}
          fill="var(--gauge-accent)"
        />
      </svg>

      <div className={styles.readout}>
        <span>P {readout.beta !== null ? Math.round(readout.beta) : '—'}°</span>
        <span>R {readout.gamma !== null ? Math.round(readout.gamma) : '—'}°</span>
      </div>
      </div>
    </div>
  );
}
