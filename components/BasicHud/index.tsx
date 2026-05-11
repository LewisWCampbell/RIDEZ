'use client';
import { useEffect, useState } from 'react';
import styles from './index.module.css';
import { Tripmeter } from '@/components/Tripmeter';
import { CameraAlert } from '@/components/CameraAlert';
import type { MapCanvasProps } from '@/components/MapCanvas';
import { MapCanvas } from '@/components/MapCanvas';
import { HeadingGauge } from '@/components/Gauges/HeadingGauge';
import { LateralGGauge } from '@/components/Gauges/LateralGGauge';
import { PitchRoll } from '@/components/Gauges/PitchRoll';
import { RatingRecordsTile } from '@/components/RatingRecordsTile';
import { ScanButton } from '@/components/ScanButton';
import { SpotifyBar } from '@/components/SpotifyBar';
import { FollowButton } from '@/components/FollowButton';
import { useTelemetry } from '@/stores/telemetryStore';
import { useCurrentRoad } from '@/stores/currentRoadStore';
import { type UnitSystem } from '@/services/UnitsService';
import type { SensorService } from '@/services/SensorService';

export type BasicHudProps = {
  unitSystem: UnitSystem;
  mapStyleUrl: string;
  cameraDistanceMeters: number | null;
  cameraType: 'speed' | 'red_light';
  sensors?: SensorService;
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

  return (
    <div className={styles.root}>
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

      {/* FOLLOW button — overlays the map's top-right. Replaces the
       * default Mapbox GeolocateControl icon (which we hide via CSS in
       * MapCanvas) with a labeled, color-coded pill. Blinks blue when
       * auto-following the user dot, greys out when broken. */}
      <div className={styles.followSlot}>
        <FollowButton />
      </div>

      {/* Top-left: status pills, optional road banner, big hazard button */}
      <div className={`${styles.corner} ${styles.topLeft}`}>
        {/* Top row — status bar + Spotify pill, side-by-side, same height */}
        <div className={styles.topRow}>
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
          <SpotifyBar />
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
        <button
          className={styles.hazardBtn}
          disabled
          aria-label="Report hazard (coming soon)"
        >
          <span className={styles.hazardIcon}>⚠</span>
          <span className={styles.hazardLabel}>REPORT HAZARD</span>
          <span className={styles.hazardSoon}>coming soon</span>
        </button>
      </div>

      {/* Camera alert floats just above the bottom bar when active */}
      {cameraDistanceMeters !== null && (
        <div className={styles.cameraAlertSlot}>
          <CameraAlert
            distanceMeters={cameraDistanceMeters}
            unitSystem={unitSystem}
            type={cameraType}
          />
        </div>
      )}

      {/* Label strip — three zones mirroring the bottom dock below:
       *   [ HEADING · G-FORCE ]   [ SCAN ]   [ HORIZON · RATING·RECORDS ]
       * Each zone's flex distribution matches the dock so labels line
       * up directly over their gauges / button. */}
      <div className={styles.labelStrip} aria-hidden="true">
        <div className={styles.labelCluster}>
          <span className={`${styles.labelCell} ${styles.labelHeading}`}>HEADING</span>
          <span className={`${styles.labelCell} ${styles.labelGForce}`}>G-FORCE</span>
        </div>
        <span className={`${styles.labelScanZone} ${styles.labelScan}`}>SCAN</span>
        <div className={`${styles.labelCluster} ${styles.labelClusterRight}`}>
          <span className={`${styles.labelCell} ${styles.labelHorizon}`}>HORIZON</span>
          <span className={`${styles.labelCell} ${styles.labelRating}`}>RATING · RECORDS</span>
        </div>
      </div>

      {/* Bottom dock — three elements:
       *   - Left gauge cluster:  HEADING + G-FORCE   (arcade readout)
       *   - SCAN button:         standalone, raised, tactile
       *   - Right gauge cluster: HORIZON + RATING+RECORDS  (arcade readout)
       *
       * Each gauge cluster carries `data-bar-mode="solid"` so its inner
       * gauges drop their own frames (the cluster provides the glass
       * shell). The SCAN button sits OUTSIDE either cluster — it
       * intentionally keeps its own arcade-button shell so it reads as
       * a physical, pressable control distinct from the readouts. */}
      <div className={styles.bottomDock}>
        <div className={styles.gaugeCluster} data-bar-mode="solid">
          <div className={styles.bottomTile}>
            <HeadingGauge headingDeg={sample?.headingDeg ?? null} gpsActive={gpsActive} />
          </div>
          <div className={styles.bottomTile}>
            <LateralGGauge motionActive={motionActive} />
          </div>
        </div>
        <ScanButton />
        <div className={`${styles.gaugeCluster} ${styles.gaugeClusterRight}`} data-bar-mode="solid">
          <div className={styles.bottomTile}>
            <PitchRoll />
          </div>
          <div className={styles.bottomTile}>
            <RatingRecordsTile />
          </div>
        </div>
      </div>

      <Tripmeter unitSystem={unitSystem} />
    </div>
  );
}
