'use client';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import styles from './index.module.css';
import {
  useMapControl,
  MIN_RADIUS_M,
  MAX_RADIUS_M,
} from '@/stores/mapControlStore';

export type ScanPickerProps = {
  /** Fires when the user dismisses the picker (cancel OR after a
   *  successful confirm). BasicHud uses this to slide the HUD back
   *  up and clear the picker overlay. */
  onClose?: () => void;
};

/**
 * Floating confirm/cancel overlay for the scan-picker. Anchored to
 * the bottom-centre of the viewport (above where the slid-down bar
 * peeks), portal'd to document.body so the bar's transform doesn't
 * trap it. Shows the live radius (driven by the map-side handle
 * drag) and runs the fun-finder on CONFIRM.
 */
export function ScanPicker({ onClose }: ScanPickerProps = {}) {
  const active = useMapControl((s) => s.scanPicker.active);
  const radiusM = useMapControl((s) => s.scanPicker.radiusM);
  const scan = useMapControl((s) => s.scan);
  const setScanPicker = useMapControl((s) => s.setScanPicker);

  const [scanning, setScanning] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  // Three distinct outcome states from the user's POV — the
  // backend's DB-cache fallback is deliberately *not* surfaced;
  // a user just wants "the roads in my radius", they don't need
  // to know whether those came from a fresh osmnx pull or a
  // stored snapshot. We keep the `source` field in the data
  // layer (and in console logs) for our own debugging, but the
  // UI treats live + cache identically:
  //   - idle:     pre-scan or after a successful close (green theme)
  //   - empty:    backend was reached, returned 0 roads matching
  //               min_score (amber theme, auto-dismiss after a beat)
  //   - failed:   request actually broke — both live AND cache
  //               miss, or transport error (red theme, retry CTA)
  const [outcome, setOutcome] = useState<'idle' | 'empty' | 'failed'>('idle');

  // SSR / portal-safety gate.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  if (!active || !mounted) return null;

  async function handleConfirm(): Promise<void> {
    if (!scan || scanning) return;
    setScanning(true);
    setMessage(null);
    setOutcome('idle');
    let result: Awaited<ReturnType<typeof scan>> | null = null;
    try {
      result = await scan(radiusM);
    } catch (e) {
      console.error('[ScanPicker] scan handler threw', e);
    }
    setScanning(false);

    // ── Success with at least one road — flash + auto-dismiss ────
    //
    // Live and cache success look identical from the user's
    // perspective — they asked for roads in their radius and got
    // them. The source distinction is recorded in console logs +
    // available in the data layer for our own debugging, but the
    // user shouldn't have to think about whether the result came
    // from a fresh osmnx pull or a stored snapshot.
    if (result?.status === 'ok' && result.synced && result.synced > 0) {
      setMessage(`+${result.synced} ROAD${result.synced === 1 ? '' : 'S'}`);
      window.setTimeout(() => {
        setScanPicker({ active: false });
        onClose?.();
      }, 2500);
      return;
    }

    // ── Backend reached, but no roads matched the min-score floor.
    //    This is NOT a failure — the user's area just doesn't have
    //    fun roads on file. Show a soft amber message and auto-
    //    dismiss; no retry CTA (a retry won't change the answer).
    if (result?.status === 'ok' && (!result.synced || result.synced === 0)) {
      setOutcome('empty');
      setMessage('No fun roads here');
      window.setTimeout(() => {
        setScanPicker({ active: false });
        onClose?.();
      }, 3500);
      return;
    }

    // ── Actual failure — request broke (network / 5xx / timeout).
    //    Keep the picker open with a red retry button so the user
    //    can try again without redoing the drag + confirm flow.
    setOutcome('failed');
    if (!result) setMessage('NO MAP REF');
    else if (result.status === 'skipped') setMessage('COVERED');
    else if (result.status === 'error') setMessage('SCAN FAILED');
    else setMessage('SCAN FAILED');
  }

  function handleCancel(): void {
    if (scanning) return;
    setScanPicker({ active: false });
    onClose?.();
  }

  // Backend speaks metres (the radius_m query param), but the user
  // sees miles since that matches the rest of the HUD. One decimal
  // up to 1 mi for tighter sub-mile precision, then full miles.
  const fmtRadius = (m: number): string => {
    const miles = m / 1609.344;
    if (miles < 1) return `${miles.toFixed(2)} mi`;
    if (miles < 10) return `${miles.toFixed(1)} mi`;
    return `${Math.round(miles)} mi`;
  };

  const confirmLabel = scanning
    ? 'SCANNING…'
    : outcome === 'failed'
      ? (message ?? 'RETRY')
      : (message ?? 'SCAN HERE');

  const hint =
    outcome === 'failed'
      ? 'Request didn’t make it through. Try a smaller radius or a different spot, then retry.'
      : outcome === 'empty'
        ? 'No roads here scored above the fun threshold. Try a different area.'
        : 'Drag the map to centre the scan area · slide to set radius';

  // Slider step — 50 m gives ~158 stops across the
  // 160-8047 m range. Fine enough that the circle grows
  // smoothly, coarse enough that the camera's fitBounds
  // doesn't try to animate to every floating-point change
  // and end up looking jittery. The map zoom animates with
  // a 180 ms duration on each store update (see MapCanvas's
  // fitToCircle), which is short enough to feel continuous
  // with the slider drag but not so short that frequent
  // changes pile up. */
  const RADIUS_SLIDER_STEP_M = 50;

  function handleRadiusInput(e: React.ChangeEvent<HTMLInputElement>): void {
    // Slider acts directly on the shared store — MapCanvas's
    // subscriber redraws the on-map circle and refits the camera
    // zoom on every change, so the user sees the circle grow +
    // the map scale change in lockstep with the slider's motion.
    const next = Number(e.target.value);
    if (Number.isFinite(next)) {
      setScanPicker({ radiusM: next });
    }
  }

  // Picker UI is two surfaces, both portal'd to body:
  //
  //   1. .hintPill   — long thin horizontal pill at top-left,
  //                     UNDER the status pills + Spotify row.
  //                     Carries the context-aware hint copy
  //                     (idle / failed / empty).
  //
  //   2. .rightStack — vertical stack anchored to the right edge,
  //                     vertically centred. Contains:
  //                       - .verticalSliderWrap (tall narrow
  //                          slider pill with MAX/MIN labels)
  //                       - .actionWrap (small compact horizontal
  //                          pill below the slider: radius readout
  //                          + SCAN button + ✕ cancel)
  //                     Both pills share the same right edge and
  //                     stack vertically with a small gap — they
  //                     read as a coordinated pair on the right
  //                     side, leaving the rest of the map clear.
  //
  // All pills share state-aware tinting via `data-state` — failed
  // gets a red theme, empty gets amber, idle stays neon green.
  const overlay = (
    <>
      <div
        className={styles.hintPill}
        data-state={outcome}
        role="status"
        aria-live="polite"
      >
        {hint}
      </div>

      <div
        className={styles.rightStack}
        role="dialog"
        aria-label="Scan area picker"
      >
        <div className={styles.verticalSliderWrap} data-state={outcome}>
          <span className={styles.sliderEndLabel} aria-hidden="true">
            {fmtRadius(MAX_RADIUS_M)}
          </span>
          <input
            type="range"
            className={styles.radiusSlider}
            min={MIN_RADIUS_M}
            max={MAX_RADIUS_M}
            step={RADIUS_SLIDER_STEP_M}
            value={radiusM}
            onChange={handleRadiusInput}
            disabled={scanning}
            // Firefox's older non-standard attribute for vertical
            // range inputs. Modern browsers ignore it and use the
            // CSS writing-mode rule instead, but harmless to
            // include for compat.
            // @ts-expect-error — `orient` is non-standard HTML attr
            orient="vertical"
            aria-label="Scan radius"
            aria-orientation="vertical"
            aria-valuemin={MIN_RADIUS_M}
            aria-valuemax={MAX_RADIUS_M}
            aria-valuenow={radiusM}
            aria-valuetext={fmtRadius(radiusM)}
          />
          <span className={styles.sliderEndLabel} aria-hidden="true">
            {fmtRadius(MIN_RADIUS_M)}
          </span>
        </div>

        <div className={styles.actionWrap} data-state={outcome}>
          <span className={styles.radiusValue}>{fmtRadius(radiusM)}</span>
          <button
            type="button"
            className={styles.confirmBtn}
            onClick={handleConfirm}
            disabled={scanning || outcome === 'empty'}
          >
            {confirmLabel}
          </button>
          <button
            type="button"
            className={styles.cancelBtn}
            onClick={handleCancel}
            disabled={scanning}
            aria-label="Cancel scan"
          >
            ✕
          </button>
        </div>
      </div>
    </>
  );

  return createPortal(overlay, document.body);
}
