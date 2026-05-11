'use client';
import styles from './index.module.css';
import { useMapControl } from '@/stores/mapControlStore';

/**
 * FOLLOW button — replaces the default Mapbox GeolocateControl icon
 * with a labeled, color-coded pill. Pulses neon-blue when the map is
 * auto-following the user's GPS dot; greys out when the user has
 * panned/zoomed by hand and follow has been broken.
 *
 * Tapping while greyed re-engages follow by calling the trigger
 * function MapCanvas registered in the map-control store.
 */
export function FollowButton() {
  const isFollowing = useMapControl((s) => s.isFollowing);
  const triggerFollow = useMapControl((s) => s.triggerFollow);

  function handleClick() {
    if (triggerFollow) triggerFollow();
  }

  // If there's no map registered yet (e.g. mid-mount or a partner-built
  // MapComponent that opted out), the button stays inert but visible.
  const enabled = isFollowing;

  return (
    <button
      type="button"
      className={styles.btn}
      onClick={handleClick}
      data-enabled={enabled ? 'true' : 'false'}
      aria-label={
        enabled
          ? 'Map is following your location. Tap to release.'
          : 'Tap to re-center the map on your location and follow.'
      }
      aria-pressed={enabled}
    >
      <svg
        className={styles.icon}
        viewBox="0 0 24 24"
        aria-hidden="true"
      >
        {/* Crosshair / locator target — bullseye with center dot */}
        <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="1.6" />
        <circle cx="12" cy="12" r="2.4" fill="currentColor" />
        <line x1="12" y1="1" x2="12" y2="5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        <line x1="12" y1="19" x2="12" y2="23" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        <line x1="1" y1="12" x2="5" y2="12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        <line x1="19" y1="12" x2="23" y2="12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
      <span className={styles.label}>FOLLOW</span>
    </button>
  );
}
