'use client';
import { useEffect, useState } from 'react';
import styles from './index.module.css';
import { Tripmeter } from '@/components/Tripmeter';
import { CameraAlert } from '@/components/CameraAlert';
import type { MapCanvasProps } from '@/components/MapCanvas';
import { MapCanvas } from '@/components/MapCanvas';
import { SpeedGauge } from '@/components/Gauges/SpeedGauge';
import { HeadingGauge } from '@/components/Gauges/HeadingGauge';
import { LateralGGauge } from '@/components/Gauges/LateralGGauge';
import { useTelemetry } from '@/stores/telemetryStore';
import { useCurrentRoad } from '@/stores/currentRoadStore';
import { UnitsService, type UnitSystem } from '@/services/UnitsService';
import type { SensorService } from '@/services/SensorService';

function scoreTier(score: number): 'good' | 'great' | 'epic' {
  if (score >= 90) return 'epic';
  if (score >= 80) return 'great';
  return 'good';
}

export type BasicHudProps = {
  unitSystem: UnitSystem;
  mapStyleUrl: string;
  cameraDistanceMeters: number | null;
  cameraType: 'speed' | 'red_light';
  /** SensorService instance, for surfacing wake-lock state in the status row. */
  sensors?: SensorService;
  /**
   * Map renderer. Defaults to the bundled MapCanvas (mapbox-gl).
   * Pass a custom component to swap in an alternative implementation.
   * The component must accept MapCanvasProps and fill its container.
   * See components/MapCanvas/CONTRACT.md for the full spec.
   */
  MapComponent?: React.ComponentType<MapCanvasProps>;
};

export function BasicHud({ unitSystem, mapStyleUrl, cameraDistanceMeters, cameraType, sensors, MapComponent = MapCanvas }: BasicHudProps) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const sample = useTelemetry((s) => s.sample);
  const currentRoad = useCurrentRoad((s) => s.road);

  // Subscribe to wake lock state so the WAKE pill updates when the
  // browser releases or re-acquires it. Initial value comes from the
  // useState initializer; the subscription handles all subsequent
  // changes via the SensorService observable.
  const [wakeHeld, setWakeHeld] = useState(() => sensors?.isWakeLockHeld ?? false);
  useEffect(() => {
    if (!sensors) return;
    return sensors.wakeLockState.subscribe(setWakeHeld);
  }, [sensors]);

  const sampleTs = sample?.ts ?? 0;
  // motionTs is the sample timestamp only when gx is present
  const motionTs =
    sample?.gx !== null && sample?.gx !== undefined ? (sample?.ts ?? 0) : 0;

  const gpsActive = now - sampleTs < 5000;
  const motionActive = now - motionTs < 5000;

  const units = UnitsService.withSystem(unitSystem);
  const speed = units.formatSpeed(sample?.speedMps ?? null);

  return (
    <div className={styles.root}>
      {/* Full-bleed map background */}
      <div className={styles.mapContainer}>
        <MapComponent
          position={sample ? { lat: sample.lat, lon: sample.lon, headingDeg: sample.headingDeg } : null}
          styleUrl={mapStyleUrl}
        />
      </div>

      {/* Gauge cluster overlay */}
      <div className={styles.overlay}>
        <div className={styles.cluster}>
          {/* Section 1: header */}
          <div className={`${styles.section} ${styles.header}`}>
            <div className={styles.modeLabel}>BASIC · LIVE</div>
            <div className={styles.headerRight}>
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
          </div>

          {/* Optional: current scored road banner */}
          {currentRoad && (
            <div className={`${styles.section} ${styles.roadBanner}`}>
              <span className={styles.roadName}>
                {currentRoad.name?.toUpperCase() || 'UNNAMED ROAD'}
              </span>
              <span
                className={styles.roadScore}
                data-tier={scoreTier(currentRoad.total_score)}
              >
                ★ {Math.round(currentRoad.total_score)}
              </span>
            </div>
          )}

          {/* Section 2: SpeedGauge (hero) */}
          <div className={styles.section}>
            <SpeedGauge
              value={speed.value}
              unit={speed.unit.toUpperCase()}
              speedMps={sample?.speedMps ?? null}
              gpsActive={gpsActive}
            />
          </div>

          {/* Section 3: heading + lateral G side by side */}
          <div className={`${styles.section} ${styles.row}`}>
            <div className={styles.col}>
              <HeadingGauge headingDeg={sample?.headingDeg ?? null} gpsActive={gpsActive} />
            </div>
            <div className={styles.divider} />
            <div className={styles.col}>
              <LateralGGauge gx={sample?.gx ?? null} gy={sample?.gy ?? null} motionActive={motionActive} />
            </div>
          </div>

          {/* Section 4: camera alert (only when active) */}
          {cameraDistanceMeters !== null && (
            <div className={styles.section}>
              <CameraAlert
                distanceMeters={cameraDistanceMeters}
                unitSystem={unitSystem}
                type={cameraType}
              />
            </div>
          )}

          {/* Section 5: hazard */}
          <div className={styles.section}>
            <button
              className={styles.hazardBtn}
              disabled
              aria-label="Report hazard (coming soon)"
            >
              ⚠ REPORT HAZARD <span className={styles.hazardSoon}>(soon)</span>
            </button>
          </div>
        </div>
      </div>

      <Tripmeter unitSystem={unitSystem} />
    </div>
  );
}
