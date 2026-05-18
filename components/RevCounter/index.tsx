'use client';
import styles from './index.module.css';
import type { DriverScoreTier } from '@/stores/driverScoreStore';

/**
 * Circular rev-counter score indicator. A 270° arc sweeps from
 * lower-left up around the top to lower-right; the fill arc grows
 * from 0 (no fill) to 100 (full sweep), color-coded by tier. The
 * 85-100 range is permanently tinted red as the visible "redline."
 *
 * Tier color morph + arc fill use CSS transitions on `stroke` and
 * `stroke-dasharray`, so the gauge smoothly animates as the score
 * climbs and the tier crosses thresholds (rather than snapping).
 *
 * Tier-specific active animations punch the visual:
 *   parked   — gray, dim, score number drops to 55% opacity
 *   cruising — soft white, gentle glow
 *   driving  — neon cyan, slow pulse
 *   in_zone  — neon pink, faster pulse + width swell
 *   sending  — neon red, fast flash + outer halo bloom
 */

export type RevCounterProps = {
  tier: DriverScoreTier;
  score: number;
  onScoredRoad: boolean;
};

const TIER_LABEL: Record<DriverScoreTier, string> = {
  parked: 'PARKED',
  cruising: 'CRUISING',
  driving: 'DRIVING',
  in_zone: 'IN THE ZONE',
  sending: 'SENDING IT',
};

// SVG geometry — viewBox is 100×100 abstract units; the gauge renders
// at 72-76px on screen depending on the bottom-bar partition width.
const VBOX = 100;
const CENTER = 50;
const RADIUS = 38;

// Arc spans 270° starting at 135° (lower-left) and going clockwise
// through left → top → right to 45° (lower-right). The 90° gap sits
// at the bottom — classic tach silhouette.
const ARC_SPAN_DEG = 270;
const ARC_START_DEG = 135;

// Tier zone boundary scores — must mirror AppShell's tier thresholds.
const TIER_BOUNDARY_SCORES = [30, 65, 85];

function scoreToAngle(score: number): number {
  return ARC_START_DEG + (Math.max(0, Math.min(100, score)) / 100) * ARC_SPAN_DEG;
}

function polar(deg: number, r: number): { x: number; y: number } {
  const rad = (deg * Math.PI) / 180;
  return { x: CENTER + r * Math.cos(rad), y: CENTER + r * Math.sin(rad) };
}

export function RevCounter({ tier, score, onScoredRoad }: RevCounterProps) {
  // pathLength=100 lets us express stroke-dasharray in score-percent
  // units. The arc is 75 units long (270°/360° of circumference); the
  // gap is 25.
  const ARC_PCT = 75;
  const fillPct = (Math.max(0, Math.min(100, score)) / 100) * ARC_PCT;

  // Permanent redline hint — score 85→100 lit dim-red even when not
  // active so the user can see "this is where the redline starts."
  const redlineStart = polar(scoreToAngle(85), RADIUS);
  const redlineEnd = polar(scoreToAngle(100), RADIUS);
  const redlinePath = `M ${redlineStart.x.toFixed(2)} ${redlineStart.y.toFixed(2)} A ${RADIUS} ${RADIUS} 0 0 1 ${redlineEnd.x.toFixed(2)} ${redlineEnd.y.toFixed(2)}`;

  const ticks = TIER_BOUNDARY_SCORES.map((bs) => {
    const angle = scoreToAngle(bs);
    const inner = polar(angle, RADIUS - 5);
    const outer = polar(angle, RADIUS + 4);
    return { x1: inner.x, y1: inner.y, x2: outer.x, y2: outer.y, score: bs };
  });

  return (
    <div
      className={styles.gauge}
      data-tier={tier}
      role="status"
      aria-label={`Driver rating ${score}, ${tier}`}
    >
      <svg viewBox={`0 0 ${VBOX} ${VBOX}`} className={styles.svg} aria-hidden="true">
        {/* Background arc — the track the fill rides in */}
        <circle
          cx={CENTER}
          cy={CENTER}
          r={RADIUS}
          pathLength={100}
          className={styles.bgArc}
          strokeDasharray={`${ARC_PCT} ${100 - ARC_PCT}`}
          transform={`rotate(${ARC_START_DEG} ${CENTER} ${CENTER})`}
        />

        {/* Redline-zone hint (dim red), drawn under the fill arc */}
        <path d={redlinePath} className={styles.redlineHint} />

        {/* Filled arc — tier-colored, length proportional to score */}
        <circle
          cx={CENTER}
          cy={CENTER}
          r={RADIUS}
          pathLength={100}
          className={styles.fillArc}
          strokeDasharray={`${fillPct.toFixed(2)} 100`}
          transform={`rotate(${ARC_START_DEG} ${CENTER} ${CENTER})`}
        />

        {/* Tier boundary tick marks — small radial dashes */}
        {ticks.map((t) => (
          <line
            key={t.score}
            x1={t.x1}
            y1={t.y1}
            x2={t.x2}
            y2={t.y2}
            className={styles.tick}
          />
        ))}

        {/* ★ ON ROAD / FREE badge, top of the dial */}
        <text
          x={CENTER}
          y={26}
          textAnchor="middle"
          className={styles.scoredBadge}
          data-on={onScoredRoad}
        >
          {onScoredRoad ? '★ ON ROAD' : '— FREE'}
        </text>

        {/* Score in the dial center — follows --gauge-accent
         *  (neon-red in dark themes, royal blue in snow-day light
         *  theme), dimmed when parked. */}
        <text
          x={CENTER}
          y={CENTER + 2}
          textAnchor="middle"
          dominantBaseline="middle"
          className={styles.score}
        >
          {score}
        </text>

        {/* Tier label below score, color matches tier */}
        <text
          x={CENTER}
          y={78}
          textAnchor="middle"
          className={styles.tierLabel}
        >
          {TIER_LABEL[tier]}
        </text>
      </svg>
    </div>
  );
}
