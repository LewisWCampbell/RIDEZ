'use client';
import styles from './index.module.css';
import { useNavigation } from '@/stores/navigationStore';
import { type UnitSystem } from '@/services/UnitsService';

export type NavigationBannerProps = {
  unitSystem: UnitSystem;
};

/**
 * Top-of-screen banner that shows the next turn-by-turn maneuver
 * and the distance to it, driven by `navigationStore`.
 *
 * Mounts ALWAYS (in BasicHud's tree) but returns null when there's
 * no active route — so it costs nothing during the normal driving
 * HUD and pops in only after the user taps NAVIGATE on a selected
 * road. The Tripmeter at the very top of the viewport stays
 * visible above this banner; we anchor below it.
 *
 * Three visual states:
 *   - active: current step's maneuver + distance to it. Cyan glow.
 *   - off-route: amber tint + "Off route" subhint. Banner content
 *     stays accurate (still showing the original next maneuver) so
 *     the user can rejoin if they realise they've drifted.
 *   - arrived: green flash with "Arrived" — the caller's responsibility
 *     to clear the route after the user acknowledges; v1 just shows
 *     it indefinitely with a ✕ to dismiss.
 *
 * Position-driven advancement happens in MapCanvas, which subscribes
 * to telemetry samples and calls navigationStore.updateProgress on
 * each one — see components/MapCanvas/index.tsx.
 */
export function NavigationBanner({ unitSystem }: NavigationBannerProps) {
  const activeRoute = useNavigation((s) => s.activeRoute);
  const currentStepIndex = useNavigation((s) => s.currentStepIndex);
  const distanceM = useNavigation((s) => s.distanceToNextManeuverM);
  const isOffRoute = useNavigation((s) => s.isOffRoute);
  const hasArrived = useNavigation((s) => s.hasArrived);
  const clearRoute = useNavigation((s) => s.clearRoute);

  if (!activeRoute) return null;
  const step = activeRoute.steps[currentStepIndex];
  if (!step) return null;

  const state: 'arrived' | 'off-route' | 'active' = hasArrived
    ? 'arrived'
    : isOffRoute
      ? 'off-route'
      : 'active';

  const distanceLabel = hasArrived
    ? 'Arrived'
    : distanceM === null
      ? 'Calculating…'
      : formatDistance(distanceM, unitSystem);

  // Pick an icon from the maneuver modifier so the user can read
  // the next turn at a glance even without the instruction text.
  const icon = iconForManeuver(step.maneuver.type, step.maneuver.modifier);

  return (
    <div
      className={styles.banner}
      data-state={state}
      role="status"
      aria-live="polite"
    >
      <span className={styles.icon} aria-hidden="true">
        {icon}
      </span>
      <div className={styles.text}>
        <div className={styles.distance}>{distanceLabel}</div>
        <div className={styles.instruction}>
          {hasArrived ? 'Arrived at destination' : step.maneuver.instruction}
        </div>
        {isOffRoute && !hasArrived && (
          <div className={styles.subhint}>Off route — rejoin to continue</div>
        )}
      </div>
      <button
        type="button"
        className={styles.dismiss}
        onClick={clearRoute}
        aria-label="Cancel navigation"
      >
        ✕
      </button>
    </div>
  );
}

/**
 * Distance pretty-printer matching the rest of the HUD's unit
 * conventions. Below 1 mile we show feet (or metres for SI users);
 * above, miles to one decimal. */
function formatDistance(metres: number, unitSystem: UnitSystem): string {
  if (unitSystem === 'metric') {
    if (metres < 1000) return `${Math.round(metres)} m`;
    return `${(metres / 1000).toFixed(1)} km`;
  }
  // imperial
  const feet = metres * 3.28084;
  const miles = metres / 1609.344;
  if (miles < 0.1) return `${Math.round(feet / 10) * 10} ft`;
  if (miles < 10) return `${miles.toFixed(1)} mi`;
  return `${Math.round(miles)} mi`;
}

/**
 * Mapbox maneuver type + modifier → a glyph that reads as
 * "the right kind of turn arrow" without needing an icon set.
 * Falls back to a generic ↑ for anything we don't enumerate. */
function iconForManeuver(type: string, modifier?: string): string {
  if (type === 'arrive') return '⚑';
  if (type === 'depart') return '◉';
  if (type === 'roundabout' || type === 'rotary' || type === 'exit roundabout' || type === 'exit rotary') {
    return '⟲';
  }
  switch (modifier) {
    case 'left':
      return '←';
    case 'right':
      return '→';
    case 'sharp left':
      return '↩';
    case 'sharp right':
      return '↪';
    case 'slight left':
      return '↖';
    case 'slight right':
      return '↗';
    case 'uturn':
      return '⤴';
    case 'straight':
    default:
      return '↑';
  }
}
