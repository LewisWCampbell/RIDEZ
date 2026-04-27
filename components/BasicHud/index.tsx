'use client';
import { useEffect, useState } from 'react';
import styles from './index.module.css';
import { Tripmeter } from '@/components/Tripmeter';
import { MapCanvas } from '@/components/MapCanvas';
import { useTelemetry } from '@/stores/telemetryStore';
import { UnitsService, type UnitSystem } from '@/services/UnitsService';
import { SpeedGauge } from '@/components/Gauges/SpeedGauge';
import { HeadingGauge } from '@/components/Gauges/HeadingGauge';
import { LateralGGauge } from '@/components/Gauges/LateralGGauge';
import { StatusCard } from '@/components/Gauges/StatusCard';

// HeroNumber and Tile are no longer imported here — they may still be used by
// ModePreview and preview pages, so they have NOT been deleted.

export type BasicHudProps = {
  unitSystem: UnitSystem;
  mapStyleUrl: string;
  cameraDistanceMeters: number | null;
  cameraType: 'speed' | 'red_light';
};

export function BasicHud({ unitSystem, mapStyleUrl, cameraDistanceMeters, cameraType }: BasicHudProps) {
  // Sensor-activity tracking: record the last time a sample arrived and
  // whether motion data was present in it.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const sample = useTelemetry((s) => s.sample);

  const sampleTs = sample?.ts ?? 0;
  // motionTs is the sample timestamp only when gx is present
  const motionTs =
    sample?.gx !== null && sample?.gx !== undefined ? (sample?.ts ?? 0) : 0;

  const gpsActive = now - sampleTs < 5000;
  const motionActive = now - motionTs < 5000;

  const units = UnitsService.withSystem(unitSystem);
  const speed = units.formatSpeed(sample?.speedMps ?? null);
  const headingDeg = sample?.headingDeg ?? null;
  const gx = sample?.gx ?? null;
  const speedMps = sample?.speedMps ?? null;

  return (
    <div className={styles.root}>
      <div className={styles.left}>
        <SpeedGauge
          value={speed.value}
          unit={speed.unit.toUpperCase()}
          speedMps={speedMps}
          gpsActive={gpsActive}
        />
        <HeadingGauge headingDeg={headingDeg} gpsActive={gpsActive} />
        <LateralGGauge gx={gx} motionActive={motionActive} />
        <StatusCard
          gpsActive={gpsActive}
          motionActive={motionActive}
          cameraDistanceMeters={cameraDistanceMeters}
          unitSystem={unitSystem}
          cameraType={cameraType}
        />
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
