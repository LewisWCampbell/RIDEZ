'use client';
import styles from './index.module.css';
import { CameraAlert } from '@/components/CameraAlert';
import type { UnitSystem } from '@/services/UnitsService';

export type StatusCardProps = {
  gpsActive: boolean;
  motionActive: boolean;
  // NOTE: Wake lock status is not tracked here — SensorService does not
  // expose wakeLock state through the telemetry store. WAKE pill omitted
  // until we plumb through an explicit wake-lock observable.
  cameraDistanceMeters: number | null;
  unitSystem: UnitSystem;
  cameraType: 'speed' | 'red_light';
};

type PillProps = {
  label: string;
  active: boolean;
};

function Pill({ label, active }: PillProps) {
  return (
    <div className={styles.pill} data-active={active}>
      <div className={styles.dot} />
      <span className={styles.pillLabel}>{label}</span>
    </div>
  );
}

export function StatusCard({
  gpsActive,
  motionActive,
  cameraDistanceMeters,
  unitSystem,
  cameraType,
}: StatusCardProps) {
  return (
    <div className={styles.card}>
      <div className={styles.accentBar} />
      <div className={styles.inner}>
        {/* Status pills */}
        <div className={styles.pillRow}>
          <Pill label="GPS" active={gpsActive} />
          <Pill label="MOTION" active={motionActive} />
        </div>

        {/* Camera alert slot */}
        <div className={styles.alertSlot}>
          <CameraAlert
            distanceMeters={cameraDistanceMeters}
            unitSystem={unitSystem}
            type={cameraType}
          />
        </div>

        {/* Retry sensors */}
        <button
          className={styles.retryBtn}
          onClick={() => window.location.reload()}
          aria-label="Retry sensors"
        >
          RETRY SENSORS
        </button>

        {/* Hazard button */}
        <button
          className={styles.hazardBtn}
          disabled
          aria-label="Report hazard (coming soon)"
        >
          &#9888; REPORT (soon)
        </button>
      </div>
    </div>
  );
}
