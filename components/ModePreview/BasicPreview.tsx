import styles from './ModePreview.module.css';

/**
 * Entry-screen preview of the BASIC driving HUD. A lightweight CSS/SVG
 * mock (not a screenshot) that mirrors the REAL HUD's current layout
 * so the opening menu shows what the app actually looks like now:
 *
 *   - top status row    → BASIC · LIVE mode pill + GPS/MOTION/WAKE chips
 *   - map-dominant body  → street grid with one highlighted scored road
 *                          (themed --gauge-accent), the user position
 *                          dot, a faint scan-radius ring, and the
 *                          docked TOP ROADS tile top-left
 *   - bottom gauge bar   → big speed readout + compass + lateral-G pad
 *                          + driver-score donut, all in --gauge-accent
 *
 * Everything keys off theme tokens (--gauge-accent flips red↔blue with
 * the theme) so the preview matches whichever theme the entry screen
 * is showing.
 */
export function BasicPreview() {
  return (
    <div className={styles.preview} data-variant="basic">
      {/* ── Top status row ─────────────────────────────────────── */}
      <div className={styles.hudStatusRow}>
        <span className={styles.hudModePill}>BASIC · LIVE</span>
        <span className={styles.hudChip} data-on="true">GPS</span>
        <span className={styles.hudChip} data-on="true">MOTION</span>
        <span className={styles.hudChip}>WAKE</span>
      </div>

      {/* ── Map-dominant body ──────────────────────────────────── */}
      <div className={styles.hudMap}>
        <svg
          viewBox="0 0 240 120"
          className={styles.hudMapSvg}
          preserveAspectRatio="xMidYMid slice"
          aria-hidden="true"
        >
          {/* Street grid — faint background network */}
          <g stroke="var(--border)" strokeWidth="2" fill="none" opacity="0.7">
            <path d="M -10 30 H 250" />
            <path d="M -10 64 H 250" />
            <path d="M -10 98 H 250" />
            <path d="M 40 -10 V 130" />
            <path d="M 96 -10 V 130" />
            <path d="M 152 -10 V 130" />
            <path d="M 208 -10 V 130" />
          </g>

          {/* Highlighted scored road — themed gauge accent, the
              "you scanned this" road. Slight glow via a second
              wider, lower-opacity stroke underneath. */}
          <path
            d="M 20 100 Q 70 70 96 64 Q 140 55 210 24"
            stroke="var(--gauge-accent)"
            strokeWidth="7"
            fill="none"
            strokeLinecap="round"
            opacity="0.25"
          />
          <path
            d="M 20 100 Q 70 70 96 64 Q 140 55 210 24"
            stroke="var(--gauge-accent)"
            strokeWidth="3"
            fill="none"
            strokeLinecap="round"
          />

          {/* Faint scan-radius ring centred on the user */}
          <circle
            cx="96"
            cy="64"
            r="34"
            fill="none"
            stroke="var(--gauge-accent)"
            strokeWidth="1"
            strokeDasharray="4 4"
            opacity="0.5"
          />

          {/* User position dot + heading wedge */}
          <circle cx="96" cy="64" r="5" fill="var(--gauge-accent)" />
          <circle
            cx="96"
            cy="64"
            r="9"
            fill="none"
            stroke="var(--gauge-accent)"
            strokeWidth="1.5"
            opacity="0.5"
          />
        </svg>

        {/* Docked TOP ROADS tile (top-left), with the brand stripe —
            mirrors where the real results menu now lives. */}
        <div className={styles.hudTopRoads} aria-hidden="true">
          <span className={styles.hudTopRoadsStripe} />
          <span className={styles.hudTopRoadsTitle}>TOP ROADS</span>
          <span className={styles.hudTopRoadsRow}>
            <span className={styles.hudTopRoadsName}>Mulholland Dr</span>
            <span className={styles.hudTopRoadsScore}>★ 9.2</span>
          </span>
        </div>
      </div>

      {/* ── Bottom gauge bar ───────────────────────────────────── */}
      <div className={styles.hudGaugeBar}>
        {/* Speed */}
        <div className={styles.hudSpeed}>
          <span className={styles.hudSpeedNum}>84</span>
          <span className={styles.hudSpeedUnit}>MPH</span>
        </div>

        {/* Compass dial */}
        <svg viewBox="0 0 40 40" className={styles.hudGauge} aria-hidden="true">
          <circle
            cx="20"
            cy="20"
            r="17"
            fill="none"
            stroke="var(--border)"
            strokeWidth="2"
          />
          <polygon points="20,6 16,22 24,22" fill="var(--gauge-accent)" />
          <polygon points="20,34 16,22 24,22" fill="var(--fg-3)" />
          <text
            x="20"
            y="13"
            className={styles.hudGaugeTick}
            textAnchor="middle"
          >
            N
          </text>
        </svg>

        {/* Lateral-G pad */}
        <svg viewBox="0 0 40 40" className={styles.hudGauge} aria-hidden="true">
          <circle
            cx="20"
            cy="20"
            r="17"
            fill="none"
            stroke="var(--border)"
            strokeWidth="2"
          />
          <line
            x1="20"
            y1="6"
            x2="20"
            y2="34"
            stroke="var(--border)"
            strokeWidth="1"
            opacity="0.6"
          />
          <line
            x1="6"
            y1="20"
            x2="34"
            y2="20"
            stroke="var(--border)"
            strokeWidth="1"
            opacity="0.6"
          />
          <circle cx="27" cy="16" r="3.5" fill="var(--gauge-accent)" />
        </svg>

        {/* Driver-score donut */}
        <svg viewBox="0 0 40 40" className={styles.hudGauge} aria-hidden="true">
          <circle
            cx="20"
            cy="20"
            r="15"
            fill="none"
            stroke="var(--border)"
            strokeWidth="4"
          />
          <circle
            cx="20"
            cy="20"
            r="15"
            fill="none"
            stroke="var(--gauge-accent)"
            strokeWidth="4"
            strokeLinecap="round"
            strokeDasharray="72 94"
            transform="rotate(-90 20 20)"
          />
          <text
            x="20"
            y="24"
            className={styles.hudGaugeScore}
            textAnchor="middle"
          >
            8.4
          </text>
        </svg>
      </div>
    </div>
  );
}
