'use client';
import { useState } from 'react';
import styles from './index.module.css';
import type { MotionPermission } from '@/services/SensorService';

export type PermissionGateProps = {
  onGranted: () => void;
  requestPermission: () => Promise<MotionPermission>;
  children: React.ReactNode;
};

export function PermissionGate({ onGranted, requestPermission, children }: PermissionGateProps) {
  const [state, setState] = useState<'idle' | 'granted' | 'denied'>('idle');

  async function handleClick() {
    const result = await requestPermission();
    if (result === 'granted') {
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
        {state === 'denied' && (
          <p className={styles.error}>
            Sensor access denied. Open your browser&apos;s site settings and re-enable Location + Motion to continue.
          </p>
        )}
        <button className={styles.btn} onClick={handleClick}>Enable sensors</button>
      </div>
    </div>
  );
}
