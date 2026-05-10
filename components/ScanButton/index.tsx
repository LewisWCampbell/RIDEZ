'use client';
import { useState } from 'react';
import styles from './index.module.css';
import { useMapControl } from '@/stores/mapControlStore';

/**
 * SCAN-THIS-AREA button. Calls the scan handler registered by MapCanvas
 * to trigger an on-demand sync of scored roads for the current map center.
 * Lives in the bottom bar; degrades to disabled if no scan handler is
 * registered (e.g. NEXT_PUBLIC_ROAD_INTEL_URL unset).
 */
export function ScanButton() {
  const scan = useMapControl((s) => s.scan);
  const [scanning, setScanning] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function handleClick() {
    if (!scan || scanning) return;
    setScanning(true);
    setMessage('SCANNING…');
    const result = await scan(3000);
    if (!result) {
      setMessage('NO MAP');
    } else if (result.status === 'ok' && result.synced && result.synced > 0) {
      setMessage(`+${result.synced} ROAD${result.synced === 1 ? '' : 'S'}`);
    } else if (result.status === 'ok') {
      setMessage('NO ROADS');
    } else if (result.status === 'skipped') {
      setMessage('COVERED');
    } else {
      setMessage('FAILED');
    }
    setScanning(false);
    window.setTimeout(() => setMessage(null), 4500);
  }

  const disabled = !scan || scanning;

  return (
    <button
      type="button"
      className={styles.btn}
      onClick={handleClick}
      disabled={disabled}
      aria-label="Scan this area for fun roads"
      data-state={scanning ? 'scanning' : message ? 'message' : 'idle'}
    >
      {scanning && <span className={styles.spinner} aria-hidden="true" />}
      <span className={styles.label}>{message ?? 'SCAN AREA'}</span>
    </button>
  );
}
