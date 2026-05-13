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
  const [failed, setFailed] = useState(false);

  // SSR / portal-safety gate.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  if (!active || !mounted) return null;

  async function handleConfirm(): Promise<void> {
    if (!scan || scanning) return;
    setScanning(true);
    setMessage(null);
    setFailed(false);
    let result: Awaited<ReturnType<typeof scan>> | null = null;
    try {
      result = await scan(radiusM);
    } catch (e) {
      console.error('[ScanPicker] scan handler threw', e);
    }
    setScanning(false);

    // Successful scan with at least one road → flash the count and
    // auto-dismiss. Any other outcome (error, no roads, etc.) keeps
    // the picker open with a "Try again" Retry button so the user
    // doesn't have to redo the whole drag + confirm flow.
    if (result?.status === 'ok' && result.synced && result.synced > 0) {
      setMessage(`+${result.synced} ROAD${result.synced === 1 ? '' : 'S'}`);
      window.setTimeout(() => {
        setScanPicker({ active: false });
        onClose?.();
      }, 2500);
      return;
    }

    // Non-success outcomes — leave the picker open with a retry CTA.
    setFailed(true);
    if (!result) setMessage('NO MAP');
    else if (result.status === 'skipped') setMessage('COVERED');
    else if (result.status === 'ok') setMessage('NO ROADS');
    else if (result.status === 'error')
      setMessage('FAILED — try smaller radius');
    else setMessage('FAILED');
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
    : failed
      ? (message ?? 'RETRY')
      : (message ?? 'SCAN HERE');

  const overlay = (
    <div className={styles.wrap} role="dialog" aria-label="Scan area picker">
      <div className={styles.hint}>
        {failed
          ? 'Backend timed out. Try a smaller radius, or pan to a less-dense area and retry.'
          : 'Drag the map to centre the scan area · drag the handle to set radius'}
      </div>
      <div className={styles.row} data-state={failed ? 'failed' : 'idle'}>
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
          disabled={scanning}
        >
          {confirmLabel}
        </button>
      </div>
    </div>
  );

  return createPortal(overlay, document.body);
}
