'use client';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import styles from './index.module.css';
import { useMapControl } from '@/stores/mapControlStore';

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
  // Four distinct outcome states:
  //   - idle:     pre-scan or after a successful live close (green theme)
  //   - cached:   live osmnx pull failed but the backend served stored
  //               roads from its DB cache — results are still good,
  //               just possibly stale (cyan theme, auto-dismiss)
  //   - empty:    backend was reached, returned 0 roads matching
  //               min_score (amber theme, auto-dismiss after a beat)
  //   - failed:   request actually broke (red theme, retry CTA)
  const [outcome, setOutcome] = useState<
    'idle' | 'cached' | 'empty' | 'failed'
  >('idle');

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
    // We distinguish live vs cache here so the user knows when
    // they're looking at fresh osmnx data vs the backend's stored
    // snapshot. Both are valid results; cache just means "the live
    // pull died but we had this on file from a previous scan".
    if (result?.status === 'ok' && result.synced && result.synced > 0) {
      const fromCache = result.source === 'cache';
      if (fromCache) {
        setOutcome('cached');
        setMessage(
          `+${result.synced} CACHED ROAD${result.synced === 1 ? '' : 'S'}`,
        );
      } else {
        setMessage(`+${result.synced} ROAD${result.synced === 1 ? '' : 'S'}`);
      }
      // Hold cache badge ~1 s longer than the live success flash so
      // the user has time to register that the result came from the
      // fallback path.
      const dismissMs = fromCache ? 3500 : 2500;
      window.setTimeout(() => {
        setScanPicker({ active: false });
        onClose?.();
      }, dismissMs);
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
      : outcome === 'cached'
        ? 'Live scan unavailable — showing stored results from a previous scan of this area.'
        : outcome === 'empty'
          ? 'No roads here scored above the fun threshold. Try a different area.'
          : 'Drag the map to centre the scan area · drag the handle to set radius';

  const overlay = (
    <div className={styles.wrap} role="dialog" aria-label="Scan area picker">
      <div className={styles.hint}>{hint}</div>
      <div className={styles.row} data-state={outcome}>
        <div className={styles.radiusBadge}>
          <span className={styles.radiusLabel}>RADIUS</span>
          <span className={styles.radiusValue}>{fmtRadius(radiusM)}</span>
        </div>
        <button
          type="button"
          className={styles.cancelBtn}
          onClick={handleCancel}
          disabled={scanning}
          aria-label="Cancel scan"
        >
          ✕
        </button>
        <button
          type="button"
          className={styles.confirmBtn}
          onClick={handleConfirm}
          disabled={scanning || outcome === 'empty'}
        >
          {confirmLabel}
        </button>
      </div>
    </div>
  );

  return createPortal(overlay, document.body);
}
