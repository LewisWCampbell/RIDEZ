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
import { SearchBar } from '@/components/SearchBar';
import { useTelemetry } from '@/stores/telemetryStore';
import { useCurrentRoad } from '@/stores/currentRoadStore';
import { type UnitSystem } from '@/services/UnitsService';
import type { SensorService } from '@/services/SensorService';

type ReportKind = 'hazard' | 'watcher' | 'closure' | 'privtag';

const REPORT_INFO: Record<
  ReportKind,
  { label: string; description: string; icon: React.ReactNode }
> = {
  hazard: {
    label: 'Hazard',
    description:
      'Warns approaching drivers about an immediate road hazard — accident, debris, animal in the road, slippery surface. Shows in real time on nearby RIDEZ users’ maps.',
    icon: <span style={{ fontSize: 36, fontWeight: 900 }}>!</span>,
  },
  watcher: {
    label: 'Watcher',
    description:
      'Marks a police observation point — speed trap, parked patrol car, or active enforcement. Other drivers see the marker and know to ease off.',
    icon: (
      <svg viewBox="0 0 24 14" width="46" height="27" aria-hidden="true">
        <path d="M1.5 7 Q12 0.5 22.5 7 Q12 13.5 1.5 7 Z" fill="#fff" />
        <circle cx="12" cy="7" r="3.8" fill="#e10600" />
        <circle cx="11" cy="6" r="0.8" fill="#fff" opacity="0.85" />
      </svg>
    ),
  },
  closure: {
    label: 'Closure',
    description:
      'Flags a road closure, construction zone, or detour. Helps other drivers avoid the area and route around it.',
    icon: <span style={{ fontSize: 32, fontWeight: 900 }}>▲</span>,
  },
  privtag: {
    label: 'Priv Tag',
    description:
      'Drops a private marker only YOU can see. Use it to remember favorite corners, parking spots, or anything worth bookmarking on your drive. Not shared with anyone else.',
    icon: <span style={{ fontSize: 30, fontWeight: 900 }}>⚑</span>,
  },
};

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

  // HUD slide state. User taps the handle to dismiss the bottom bar
  // out of the way; it doesn't disappear entirely — top ~18 px keeps
  // peeking so the user can grab it again. While actually driving
  // (GPS speed past the threshold) the bar is force-pulled back up so
  // you never lose your gauges mid-drive.
  const [slideDown, setSlideDown] = useState(false);
  const DRIVE_SPEED_MPS = 5; // ≈ 11 mph
  useEffect(() => {
    const speedMps = sample?.speedMps ?? null;
    if (speedMps !== null && speedMps > DRIVE_SPEED_MPS && slideDown) {
      setSlideDown(false);
    }
  }, [sample?.speedMps, slideDown]);

  // Report confirmation modal. Tapping any of the four report dots in
  // the top-left cluster opens a modal that shows what that report
  // type does and requires a second tap to confirm — guards against
  // accidental drops while driving.
  const [activeReport, setActiveReport] = useState<ReportKind | null>(null);
  useEffect(() => {
    if (!activeReport) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveReport(null);
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [activeReport]);

  return (
    <div className={styles.root} data-hud-slide={slideDown ? 'down' : 'up'}>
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

      {/* Search bar — top-center pill that expands into a full road-name
          search panel. Activating it slides the bottom HUD down so the
          results dropdown has room to breathe; collapsing it restores
          the HUD if the driver isn't actually moving (auto-pop-up still
          forces it back up once speed crosses the threshold). */}
      <div className={styles.searchSlot}>
        <SearchBar
          onExpand={() => setSlideDown(true)}
          onCollapse={() => setSlideDown(false)}
        />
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
        {/* Quick-report control grid — four typed markers the driver
            can drop on the map. Each tap opens a confirmation modal
            that describes the report type; the user has to tap CONFIRM
            to actually submit. Backend wiring is still TBD — on
            confirm we just close the modal for now. */}
        <div className={styles.reportGroup}>
          <button
            type="button"
            className={styles.reportBtn}
            data-kind="hazard"
            aria-label="Report hazard"
            onClick={() => setActiveReport('hazard')}
          >
            <span className={styles.reportDot} aria-hidden="true">!</span>
            <span className={styles.reportLabel}>Hazard</span>
          </button>
          <button
            type="button"
            className={styles.reportBtn}
            data-kind="watcher"
            aria-label="Report watcher"
            onClick={() => setActiveReport('watcher')}
          >
            <span className={styles.reportDot} aria-hidden="true">
              {/* Eye icon — white almond sclera, red iris/pupil with
                  a small white catchlight so it reads as a living eye
                  rather than a flat target dot. */}
              <svg viewBox="0 0 24 14" width="22" height="13">
                <path d="M1.5 7 Q12 0.5 22.5 7 Q12 13.5 1.5 7 Z" fill="#fff" />
                <circle cx="12" cy="7" r="3.8" fill="#e10600" />
                <circle cx="11" cy="6" r="0.8" fill="#fff" opacity="0.85" />
              </svg>
            </span>
            <span className={styles.reportLabel}>Watcher</span>
          </button>
          <button
            type="button"
            className={styles.reportBtn}
            data-kind="closure"
            aria-label="Report closure"
            onClick={() => setActiveReport('closure')}
          >
            <span className={styles.reportDot} aria-hidden="true">▲</span>
            <span className={styles.reportLabel}>Closure</span>
          </button>
          <button
            type="button"
            className={styles.reportBtn}
            data-kind="privtag"
            aria-label="Drop private tag"
            onClick={() => setActiveReport('privtag')}
          >
            <span className={styles.reportDot} aria-hidden="true">⚑</span>
            <span className={styles.reportLabel}>Priv Tag</span>
          </button>
        </div>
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

      {/* Label strip — 5 cells aligned to the 5 sections of the bottom
       * bar below. Each label sits directly over its gauge / button. */}
      <div className={styles.labelStrip} aria-hidden="true">
        <span className={`${styles.labelCell} ${styles.labelHeading}`}>HEADING</span>
        <span className={`${styles.labelCell} ${styles.labelGForce}`}>G-FORCE</span>
        <span className={`${styles.labelCell} ${styles.labelScan}`}>SCAN</span>
        <span className={`${styles.labelCell} ${styles.labelHorizon}`}>HORIZON</span>
        <span className={`${styles.labelCell} ${styles.labelRating}`}>RATING · RECORDS</span>
      </div>

      {/* Bottom bar — ONE unified glass shell. Each gauge sits in a
       * SUNKEN well (inset shadow + darker background) inside the bar,
       * while the SCAN button is the RAISED arcade dome that breaks
       * above the surface. The bar itself is neutral-toned (no cyan
       * glow that fought the well effect before) so the surface depth
       * differential reads correctly. `data-bar-mode="solid"` flips
       * each gauge component to drop its own frame and use the bar's
       * shell instead. */}
      <div className={styles.bottomBar} data-bar-mode="solid">
        {/* Slide handle — hovers above the bar's top edge and moves
            with it. Tap to toggle the HUD between up and slid-down.
            Chevron flips direction to indicate where tapping will
            send the bar. */}
        <button
          type="button"
          className={styles.slideHandle}
          onClick={() => setSlideDown((v) => !v)}
          aria-label={slideDown ? 'Slide HUD up' : 'Slide HUD down'}
        >
          <span aria-hidden="true">{slideDown ? '▴' : '▾'}</span>
        </button>
        <div className={styles.bottomTile}>
          <HeadingGauge headingDeg={sample?.headingDeg ?? null} gpsActive={gpsActive} />
        </div>
        <div className={styles.bottomTile}>
          <LateralGGauge motionActive={motionActive} />
        </div>
        <ScanButton slideDown={slideDown} />
        <div className={styles.bottomTile}>
          <PitchRoll />
        </div>
        <div className={styles.bottomTile}>
          <RatingRecordsTile />
        </div>
      </div>

      <Tripmeter unitSystem={unitSystem} />

      {/* Report confirmation modal — opened from the four report dots
          in the top-left. Backdrop click + ESC close without firing
          the report; CONFIRM is required to submit. (Backend wiring
          is TBD; on confirm we just close for now.) */}
      {activeReport && (
        <div
          className={styles.reportModalBackdrop}
          onClick={() => setActiveReport(null)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="report-modal-kind"
          aria-describedby="report-modal-desc"
        >
          <div
            className={styles.reportModal}
            data-kind={activeReport}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={styles.reportModalDot} aria-hidden="true">
              {REPORT_INFO[activeReport].icon}
            </div>
            <div id="report-modal-kind" className={styles.reportModalKind}>
              {REPORT_INFO[activeReport].label}
            </div>
            <p id="report-modal-desc" className={styles.reportModalDesc}>
              {REPORT_INFO[activeReport].description}
            </p>
            <div className={styles.reportModalActions}>
              <button
                type="button"
                className={styles.reportModalCancel}
                onClick={() => setActiveReport(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className={styles.reportModalConfirm}
                onClick={() => {
                  // TODO: send to reporting backend when wired up.
                  setActiveReport(null);
                }}
              >
                Confirm Report
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
