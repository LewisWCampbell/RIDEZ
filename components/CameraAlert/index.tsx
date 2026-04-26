import styles from './index.module.css';
import { UnitsService, type UnitSystem } from '@/services/UnitsService';

export type CameraAlertProps = {
  distanceMeters: number | null;
  unitSystem: UnitSystem;
  type: 'speed' | 'red_light';
};

export function CameraAlert({ distanceMeters, unitSystem, type }: CameraAlertProps) {
  if (distanceMeters === null) return null;
  const units = new UnitsService('en-US', unitSystem);
  const d = units.formatDistance(distanceMeters);
  const label = type === 'red_light' ? 'RED LIGHT' : 'CAM';
  return (
    <div className={styles.alert} role="alert">
      <span className={styles.icon}>📷</span>
      <span className={styles.label}>{label}</span>
      <span className={`mono ${styles.dist}`}>{d.value} {d.unit}</span>
    </div>
  );
}
