'use client';
import styles from './index.module.css';
import { useMapControl } from '@/stores/mapControlStore';

/** Default radius the picker spawns at (metres). Kept small enough
 *  that the circle + drag handle fit inside the visible map at the
 *  default driving zoom — the user can always drag the handle out
 *  to expand the area. */
const DEFAULT_RADIUS_M = 1000;

export type ScanButtonProps = {
  /** Fires when the user taps the SCAN pill — host (BasicHud) uses
   *  this to slide the bottom HUD down so the picker overlay has
   *  room to render. */
  onPickerActivate?: () => void;
};

/**
 * SCAN-THIS-AREA button. Tapping it activates the map-side scan
 * picker (a draggable radius circle anchored to the map's centre).
 * The picker's confirm/cancel UI lives in <ScanPicker />; this
 * button just opens it and reflects the current state.
 */
export function ScanButton({ onPickerActivate }: ScanButtonProps = {}) {
  const scan = useMapControl((s) => s.scan);
  const pickerActive = useMapControl((s) => s.scanPicker.active);
  const setScanPicker = useMapControl((s) => s.setScanPicker);

  function handleClick(): void {
    if (!scan || pickerActive) return;
    setScanPicker({ active: true, radiusM: DEFAULT_RADIUS_M });
    onPickerActivate?.();
  }

  const disabled = !scan || pickerActive;

  return (
    <button
      type="button"
      className={styles.btn}
      onClick={handleClick}
      disabled={disabled}
      aria-label="Pick a scan area on the map"
      data-state={pickerActive ? 'picking' : 'idle'}
    >
      <svg
        className={styles.radar}
        viewBox="0 0 24 24"
        aria-hidden="true"
      >
        <defs>
          <radialGradient id="scan-radar-fade" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="currentColor" stopOpacity="0" />
            <stop offset="100%" stopColor="currentColor" stopOpacity="0.35" />
          </radialGradient>
        </defs>
        <circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" strokeWidth="1.2" opacity="0.65" />
        <circle cx="12" cy="12" r="6" fill="none" stroke="currentColor" strokeWidth="0.8" opacity="0.4" />
        <line x1="12" y1="2" x2="12" y2="22" stroke="currentColor" strokeWidth="0.4" opacity="0.25" />
        <line x1="2" y1="12" x2="22" y2="12" stroke="currentColor" strokeWidth="0.4" opacity="0.25" />
        <g className={styles.radarSweep}>
          <path d="M12,12 L12,2 A10,10 0 0,1 19.07,4.93 Z" fill="url(#scan-radar-fade)" />
          <line x1="12" y1="12" x2="12" y2="2" stroke="currentColor" strokeWidth="1.4" />
        </g>
        <circle cx="12" cy="12" r="1.4" fill="currentColor" />
      </svg>
      <span className={styles.label}>
        {pickerActive ? 'PICKING AREA…' : 'SCAN AREA'}
      </span>
    </button>
  );
}
