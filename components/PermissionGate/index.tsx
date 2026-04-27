'use client';
import { useState } from 'react';
import styles from './index.module.css';

export type PermissionResult = {
  motion: 'granted' | 'denied' | 'unsupported';
  location: 'granted' | 'denied' | 'unavailable' | 'timeout';
};

export type PermissionGateProps = {
  onGranted: () => void;
  /** Bypass the gate — used when the user clicks "Continue anyway" */
  onBypass?: () => void;
  /** Returns per-sensor permission results so the gate can show targeted errors */
  requestPermissions: () => Promise<PermissionResult>;
  children: React.ReactNode;
};

export function PermissionGate({ onGranted, onBypass, requestPermissions, children }: PermissionGateProps) {
  const [state, setState] = useState<'idle' | 'granted' | 'denied'>('idle');
  const [result, setResult] = useState<PermissionResult | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleClick() {
    setBusy(true);
    const r = await requestPermissions();
    setResult(r);
    setBusy(false);
    const motionOk = r.motion === 'granted' || r.motion === 'unsupported';
    const locationOk = r.location === 'granted';
    if (motionOk && locationOk) {
      setState('granted');
      onGranted();
    } else {
      setState('denied');
    }
  }

  if (state === 'granted') return <>{children}</>;

  return (
    <div className={styles.overlay}>
      <div className={styles.card}>
        <h1 className={styles.title}>RIDEZ needs your phone&apos;s sensors</h1>
        <p className={styles.body}>
          To show speed, heading, and G-force on the HUD, we need access to your location and motion sensors.
          Nothing leaves your device.
        </p>
        {state === 'denied' && result && (
          <div className={styles.errors}>
            {result.location !== 'granted' && (
              <div className={styles.errorRow} data-severity="high">
                <span className={styles.errorLabel}>LOCATION</span>
                <span className={styles.errorMsg}>
                  {result.location === 'denied' && 'Permission denied. Reset in iOS Settings (steps below).'}
                  {result.location === 'unavailable' && 'GPS unavailable. Check Location Services is on system-wide.'}
                  {result.location === 'timeout' && 'Timed out. Try again or move outdoors for better signal.'}
                </span>
              </div>
            )}
            {result.motion === 'denied' && (
              <div className={styles.errorRow} data-severity="high">
                <span className={styles.errorLabel}>MOTION</span>
                <span className={styles.errorMsg}>
                  Permission denied. Re-grant via Safari → &quot;AA&quot; menu in URL bar → Website Settings → Motion &amp; Orientation: Allow.
                </span>
              </div>
            )}
            <details className={styles.iosHelp}>
              <summary>iOS reset instructions</summary>
              <ol>
                <li>Settings → Privacy &amp; Security → Location Services → Safari Websites</li>
                <li>Find ridez-nine.vercel.app → set to &quot;While Using&quot; or &quot;Ask Next Time&quot;</li>
                <li>Settings → Safari → Advanced → Website Data → search &quot;vercel&quot; → swipe-delete</li>
                <li>Reload this page (the round arrow in the URL bar)</li>
              </ol>
            </details>
          </div>
        )}
        <div className={styles.actions}>
          <button className={styles.btn} onClick={handleClick} disabled={busy}>
            {busy ? 'Requesting…' : state === 'denied' ? 'Try again' : 'Enable sensors'}
          </button>
          {state === 'denied' && onBypass && (
            <button className={styles.bypassBtn} onClick={onBypass}>
              Continue without sensors
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
