'use client';
import styles from './index.module.css';
import { HeroNumber } from '@/components/HeroNumber';
import { Tile } from '@/components/Tile';
import { Tripmeter } from '@/components/Tripmeter';
import { CameraAlert } from '@/components/CameraAlert';
import { MapCanvas } from '@/components/MapCanvas';
import { useTelemetry } from '@/stores/telemetryStore';
import { UnitsService, type UnitSystem } from '@/services/UnitsService';

export type BasicHudProps = {
  unitSystem: UnitSystem;
  mapStyleUrl: string;
  cameraDistanceMeters: number | null;
  cameraType: 'speed' | 'red_light';
};

function formatHeading(deg: number | null): string {
  if (deg === null) return '—';
  const cardinals = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const idx = ((Math.round(deg / 45) % 8) + 8) % 8;
  return `${cardinals[idx]} ${Math.round(deg)}°`;
}

export function BasicHud({ unitSystem, mapStyleUrl, cameraDistanceMeters, cameraType }: BasicHudProps) {
  const sample = useTelemetry((s) => s.sample);
  const units = UnitsService.withSystem(unitSystem);
  const speed = units.formatSpeed(sample?.speedMps ?? null);
  const heading = formatHeading(sample?.headingDeg ?? null);
  const gx = sample?.gx;
  const gxText = gx === null || gx === undefined ? '—' : `${gx >= 0 ? '+' : ''}${gx.toFixed(2)}`;

  return (
    <div className={styles.root}>
      <div className={styles.left}>
        <HeroNumber size="xl" label="SPEED" value={speed.value} unit={speed.unit.toUpperCase()} />
        <div className={styles.tileRow}>
          <Tile label="head" value={heading} />
          <Tile label="g-x" value={gxText} />
        </div>
        <div className={styles.alertSlot}>
          <CameraAlert distanceMeters={cameraDistanceMeters} unitSystem={unitSystem} type={cameraType} />
        </div>
        <button className={styles.hazardBtn} disabled aria-label="Report hazard (coming soon)">
          ⚠ REPORT (soon)
        </button>
      </div>
      <div className={styles.right}>
        <MapCanvas
          position={sample ? { lat: sample.lat, lon: sample.lon, headingDeg: sample.headingDeg } : null}
          styleUrl={mapStyleUrl}
        />
      </div>
      <Tripmeter unitSystem={unitSystem} />
    </div>
  );
}
