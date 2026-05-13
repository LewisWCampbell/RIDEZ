'use client';
import { useState } from 'react';
import styles from './index.module.css';
import { useMapControl } from '@/stores/mapControlStore';

/**
 * SCAN-THIS-AREA button. Calls the scan handler registered by MapCanvas
 * to trigger an on-demand fun-finder pull around the map's current
 * center. Rendered as a pill stacked beneath the SearchBar at the top
 * of the HUD; degrades to disabled if no scan handler is registered
 * (e.g. NEXT_PUBLIC_ROAD_INTEL_URL unset).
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
        {/* Concentric range rings */}
        <circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" strokeWidth="1.2" opacity="0.65" />
        <circle cx="12" cy="12" r="6" fill="none" stroke="currentColor" strokeWidth="0.8" opacity="0.4" />
        {/* Crosshair */}
        <line x1="12" y1="2" x2="12" y2="22" stroke="currentColor" strokeWidth="0.4" opacity="0.25" />
        <line x1="2" y1="12" x2="22" y2="12" stroke="currentColor" strokeWidth="0.4" opacity="0.25" />
        {/* Rotating sweep — wedge for tail, line for the leading edge */}
        <g className={styles.radarSweep}>
          <path d="M12,12 L12,2 A10,10 0 0,1 19.07,4.93 Z" fill="url(#scan-radar-fade)" />
          <line x1="12" y1="12" x2="12" y2="2" stroke="currentColor" strokeWidth="1.4" />
        </g>
        {/* Center dot */}
        <circle cx="12" cy="12" r="1.4" fill="currentColor" />
      </svg>
      <span className={styles.label}>{message ?? 'SCAN AREA'}</span>
    </button>
  );
}
