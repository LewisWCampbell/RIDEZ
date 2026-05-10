'use client';
import styles from './index.module.css';
import type { DriverScoreTier } from '@/stores/driverScoreStore';

/**
 * Tier indicator — a vertical 5-segment LED ladder, in the style of a
 * car-dash tach + redline. Reads bottom-to-top:
 *
 *   PARK → CRUISE → DRIVE → ZONE → SEND
 *
 * The active tier's LED is fully lit and runs a tier-specific animation:
 *
 *   parked   — slow 3s breath (low activity / asleep)
 *   cruising — gentle 2.4s pulse
 *   driving  — 1.4s pulse + cyan glow swell
 *   in_zone  — 0.7s rapid pulse, pink
 *   sending  — 0.35s flash + the whole ladder ripples upward
 *              (red rev-limiter chase)
 *
 * Below-active LEDs are lit at half brightness in their own colors
 * ("you've passed through these tiers"). Above-active LEDs are dim
 * outlines ("potential to climb"). Crossing-guard logic — only one
 * symbol is "really" lit, with everything else acting as supporting
 * cast.
 */

const TIER_RANK: DriverScoreTier[] = ['parked', 'cruising', 'driving', 'in_zone', 'sending'];

function rankIndex(t: DriverScoreTier): number {
  return TIER_RANK.indexOf(t);
}

export function TierIndicator({ tier }: { tier: DriverScoreTier }) {
  const activeIdx = rankIndex(tier);

  return (
    <div
      className={styles.ladder}
      data-tier={tier}
      role="presentation"
      aria-label={`Tier indicator: ${tier}`}
    >
      {/* Render top→bottom (sending at top, parked at bottom) so the
       * "redline" sits above the cooler tiers. We iterate the array
       * reversed for visual order. */}
      {[...TIER_RANK].reverse().map((rank) => {
        const idx = rankIndex(rank);
        const state =
          idx === activeIdx ? 'active' : idx < activeIdx ? 'passed' : 'future';
        return (
          <div
            key={rank}
            className={styles.led}
            data-rank={rank}
            data-state={state}
            aria-hidden="true"
          />
        );
      })}
    </div>
  );
}
