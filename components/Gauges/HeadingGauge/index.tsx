'use client';
import styles from './index.module.css';

export type HeadingGaugeProps = {
  headingDeg: number | null;
  gpsActive: boolean;
};

function getCardinal(deg: number): string {
  const cardinals: string[] = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const idx = ((Math.round(deg / 45) % 8) + 8) % 8;
  return cardinals[idx] ?? 'N';
}

export function HeadingGauge({ headingDeg, gpsActive }: HeadingGaugeProps) {
  const hasHeading = headingDeg !== null;
  const cardinal = hasHeading ? getCardinal(headingDeg!) : '—';
  const degrees = hasHeading ? `${Math.round(headingDeg!)}°` : '—';
  const rotation = hasHeading ? headingDeg! : 0;

  const hint = !hasHeading && gpsActive ? 'iOS hides heading' : null;

  // Bearing marks around the compass at 45° increments
  const marks = ['N', 'E', 'S', 'W'] as const;
  const markAngles: number[] = [0, 90, 180, 270];

  return (
    <div className={styles.card}>
      <div className={styles.accentBar} />
      <div className={styles.inner}>
        <span className={styles.label}>HEADING</span>
        <div className={styles.body}>
          {/* Left: SVG compass rose */}
          <div className={styles.compassWrap}>
            <svg
              className={styles.compass}
              viewBox="0 0 64 64"
              width="44"
              height="44"
              aria-hidden="true"
            >
              <defs>
                <radialGradient id="compassBg" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="var(--bg-3)" />
                  <stop offset="100%" stopColor="var(--bg-2)" />
                </radialGradient>
              </defs>
              {/* Outer ring */}
              <circle
                cx="32"
                cy="32"
                r="30"
                fill="none"
                stroke="var(--border)"
                strokeWidth="1"
              />
              {/* Inner ring — radial gradient fill */}
              <circle
                cx="32"
                cy="32"
                r="24"
                fill="url(#compassBg)"
                stroke="var(--border)"
                strokeWidth="0.5"
              />
              {/* Tick marks at every 45° */}
              {[0, 45, 90, 135, 180, 225, 270, 315].map((angle) => {
                const rad = ((angle - 90) * Math.PI) / 180;
                const inner = 24;
                const outer = 30;
                return (
                  <line
                    key={angle}
                    x1={32 + inner * Math.cos(rad)}
                    y1={32 + inner * Math.sin(rad)}
                    x2={32 + outer * Math.cos(rad)}
                    y2={32 + outer * Math.sin(rad)}
                    stroke="var(--border)"
                    strokeWidth="1"
                  />
                );
              })}
              {/* Cardinal labels */}
              {marks.map((m, i) => {
                const angle = markAngles[i] ?? 0;
                const rad = ((angle - 90) * Math.PI) / 180;
                const r = 18;
                return (
                  <text
                    key={m}
                    x={32 + r * Math.cos(rad)}
                    y={32 + r * Math.sin(rad) + 3}
                    textAnchor="middle"
                    fontSize="7"
                    fontFamily="var(--font-mono)"
                    fill={m === 'N' ? 'var(--gauge-accent)' : 'var(--fg-3)'}
                    letterSpacing="0"
                  >
                    {m}
                  </text>
                );
              })}
              {/* Rotating pointer */}
              <g
                style={{
                  transformOrigin: '32px 32px',
                  transform: `rotate(${rotation}deg)`,
                  transition: hasHeading ? 'transform 0.4s ease-out' : 'none',
                  opacity: hasHeading ? 1 : 0.3,
                }}
              >
                {/* North-pointing needle — follows --gauge-accent so it
                    matches the rest of the gauge tint (red in dark
                    themes, royal blue in light) */}
                <path
                  d="M32,11 Q29.5,21 29,32 L35,32 Q34.5,21 32,11 Z"
                  fill="var(--gauge-accent)"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
                {/* South-pointing needle (dim) */}
                <path
                  d="M32,53 Q29.5,43 29,32 L35,32 Q34.5,43 32,53 Z"
                  fill="var(--fg-3)"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              </g>
              {/* Center dot */}
              <circle cx="32" cy="32" r="2" fill="var(--bg-2)" stroke="var(--border)" strokeWidth="0.5" />
            </svg>
          </div>

          {/* Right: numeric readout */}
          <div className={styles.readout}>
            <span className={styles.cardinal}>{cardinal}</span>
            <span className={styles.degrees}>{degrees}</span>
            <div className={styles.hintSlot}>
              {hint && <span className={styles.hint}>{hint}</span>}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
