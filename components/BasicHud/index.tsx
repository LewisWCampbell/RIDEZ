'use client';
import { useEffect, useState } from 'react';
import styles from './index.module.css';
import { Tripmeter } from '@/components/Tripmeter';
import { CameraAlert } from '@/components/CameraAlert';
import type { MapCanvasProps } from '@/components/MapCanvas';
import { MapCanvas } from '@/components/MapCanvas';
import { HeadingGauge } from '@/components/Gauges/HeadingGauge';
import { LateralGGauge } from '@/components/Gauges/LateralGGauge';
import { DriverRating } from '@/components/Gauges/DriverRating';
import { PitchRoll } from '@/components/Gauges/PitchRoll';
import { AccelSparkline } from '@/components/Gauges/AccelSparkline';
import { TripRecordsModal } from '@/components/TripRecordsModal';
import { useTelemetry } from '@/stores/telemetryStore';
import { useCurrentRoad } from '@/stores/currentRoadStore';
import { type UnitSystem } from '@/services/UnitsService';
import type { SensorService } from '@/services/SensorService';

export type BasicHudProps = {
  unitSystem: UnitSystem;
  mapStyleUrl: string;
  cameraDistanceMeters: number | null;
  cameraType: 'speed' | 'red_light';
  /** SensorService instance, for surfacing wake-lock state. */
  sensors?: SensorService;
  /** Map renderer override. See components/MapCanvas/CONTRACT.md */
  MapComponent?: React.ComponentType<MapCanvasProps>;
};

export function BasicHud({
  unitSystem,
  mapStyleUrl,
  cameraDistanceMeters,
  cameraType,
  sensors,
  MapComponent = MapCanvas,
}: BasicHudProps) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const sample = useTelemetry((s) => s.sample);
  const currentRoad = useCurrentRoad((s) => s.road);

  const [wakeHeld, setWakeHeld] = useState(() => sensors?.isWakeLockHeld ?? false);
  useEffect(() => {
    if (!sensors) return;
    return sensors.wakeLockState.subscribe(setWakeHeld);
  }, [sensors]);

  const sampleTs = sample?.ts ?? 0;
  const motionTs =
    sample?.gx !== null && sample?.gx !== undefined ? (sample?.ts ?? 0) : 0;
  const gpsActive = now - sampleTs < 5000;
  const motionActive = now - motionTs < 5000;

  const [recordsOpen, setRecordsOpen] = useState(false);

  return (
    <div className={styles.root}>
      {/* Full-bleed map background */}
      <div className={styles.mapContainer}>
        <MapComponent
          position={
            sample
              ? { lat: sample.lat, lon: sample.lon, headingDeg: sample.headingDeg }
              : null
          }
          styleUrl={mapStyleUrl}
        />
      </div>

      {/* Top-left: status pills + mode label */}
      <div className={`${styles.corner} ${styles.topLeft}`}>
        <div className={styles.statusBar}>
          <span className={styles.modeLabel}>BASIC · LIVE</span>
          <span className={styles.pill} data-active={gpsActive}>
            <span className={styles.pillDot} /> GPS
          </span>
          <span className={styles.pill} data-active={motionActive}>
            <span className={styles.pillDot} /> MOTION
          </span>
          <span className={styles.pill} data-active={wakeHeld}>
            <span className={styles.pillDot} /> WAKE
          </span>
          <button
            className={styles.retryBtn}
            onClick={() => window.location.reload()}
            aria-label="Retry sensors"
          >
            ⟳
          </button>
        </div>
        {currentRoad && (
          <div className={styles.roadBanner}>
            <span className={styles.roadName}>
              {currentRoad.name?.toUpperCase() || 'UNNAMED ROAD'}
            </span>
            <span
              className={styles.roadScore}
              data-tier={
                currentRoad.total_score >= 90
                  ? 'epic'
                  : currentRoad.total_score >= 80
                    ? 'great'
                    : 'good'
              }
            >
              ★ {Math.round(currentRoad.total_score)}
            </span>
          </div>
        )}
      </div>

      {/* Top-right: driver rating (the new hero) */}
      <div className={`${styles.corner} ${styles.topRight}`}>
        <DriverRating />
      </div>

      {/* Bottom-left: heading + lateral G */}
      <div className={`${styles.corner} ${styles.bottomLeft}`}>
        <div className={styles.tile}>
          <HeadingGauge headingDeg={sample?.headingDeg ?? null} gpsActive={gpsActive} />
        </div>
        <div className={styles.tile}>
          <LateralGGauge motionActive={motionActive} />
        </div>
      </div>

      {/* Bottom-right: pitch/roll + acceleration sparkline */}
      <div className={`${styles.corner} ${styles.bottomRight}`}>
        <PitchRoll />
        <AccelSparkline />
      </div>

      {/* Bottom-center: action chips (camera alert, records button, hazard) */}
      <div className={styles.actionBar}>
        {cameraDistanceMeters !== null && (
          <CameraAlert
            distanceMeters={cameraDistanceMeters}
            unitSystem={unitSystem}
            type={cameraType}
          />
        )}
        <button
          className={styles.recordsBtn}
          onClick={() => setRecordsOpen(true)}
          aria-label="Open trip records"
        >
          📊 RECORDS
        </button>
        <button
          className={styles.hazardBtn}
          disabled
          aria-label="Report hazard (coming soon)"
        >
          ⚠ HAZARD <span className={styles.hazardSoon}>(soon)</span>
        </button>
      </div>

      <Tripmeter unitSystem={unitSystem} />

      <TripRecordsModal open={recordsOpen} onClose={() => setRecordsOpen(false)} />
    </div>
  );
}
