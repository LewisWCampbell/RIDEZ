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
import { ScanButton } from '@/components/ScanButton';
import { SpotifyBar } from '@/components/SpotifyBar';
import { FollowButton } from '@/components/FollowButton';
import { SearchBar } from '@/components/SearchBar';
import { ScanPicker } from '@/components/ScanPicker';
import { DriveRecap } from '@/components/DriveRecap';
import { Tutorial } from '@/components/Tutorial';
import { TUTORIAL_STEPS } from '@/components/Tutorial/steps';
import { useDriveLifecycle } from '@/hooks/useDriveLifecycle';
import { useFirstRunTutorial } from '@/hooks/useFirstRunTutorial';
import { useTutorial } from '@/stores/tutorialStore';
import { NavigationBanner } from '@/components/NavigationBanner';
import { ScoredRoadsList } from '@/components/ScoredRoadsList';
import { useMapControl } from '@/stores/mapControlStore';
import { useTelemetry } from '@/stores/telemetryStore';
import { fmtScore } from '@/services/RoadIntelService';
import { type UnitSystem } from '@/services/UnitsService';
import type { SensorService } from '@/services/SensorService';
import { useThemeName } from '@/hooks/useThemeName';

export type BasicHudProps = {
  unitSystem: UnitSystem;
  mapStyleUrl: string;
  cameraDistanceMeters: number | null;
  cameraType: 'speed' | 'red_light';
  sensors?: SensorService;
  MapComponent?: React.ComponentType<MapCanvasProps>;
  /** Flip the active theme. Wired by the parent route to
   *  shell.theme.override(...). When omitted, the in-HUD toggle
   *  button does not render — keeps the prop optional so embedders
   *  that don't want a toggle aren't forced to stub it. */
  onToggleTheme?: () => void;
};

export function BasicHud({
  unitSystem,
  mapStyleUrl,
  cameraDistanceMeters,
  cameraType,
  sensors,
  MapComponent = MapCanvas,
  onToggleTheme,
}: BasicHudProps) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  // For the in-HUD theme toggle: pick the right icon (sun when in
  // dark = "tap to lighten", moon when in light = "tap to darken")
  // and re-render on mid-session theme flips.
  const themeName = useThemeName();
  const isLight = themeName === 'snow-day';

  // Drive lifecycle — owns idle-detection (5 min < 11 mph) + the
  // manual end-drive trigger fired by the END DRIVE pill below.
  // Internally calls TripRecorder.snapshot() + opens the recap
  // modal IF the drive met the min thresholds (≥ 2 min in motion,
  // ≥ 0.25 mi). Sub-threshold drives reset silently.
  const { endDrive } = useDriveLifecycle();

  // First-run tutorial. Checks localStorage and (if this is the
  // user's first HUD entry) schedules the spotlight tour to open
  // after a 600 ms settle delay. No-op for returning users.
  useFirstRunTutorial();

  const sample = useTelemetry((s) => s.sample);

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
  // you never lose your gauges mid-drive — UNLESS the scan picker is
  // active, in which case the user is deliberately choosing a scan
  // area and we let them keep working without yanking the HUD back up.
  //
  // Initial state is `true` so the app lands in "search/scan mode" —
  // gauges hidden, floating search + SCAN pills as the primary
  // affordance. The auto-pop-up below pulls the HUD up the moment
  // the user starts driving, so this only affects the parked state.
  const [slideDown, setSlideDown] = useState(true);
  const scanPickerActive = useMapControl((s) => s.scanPicker.active);
  const DRIVE_SPEED_MPS = 5; // ≈ 11 mph
  useEffect(() => {
    const speedMps = sample?.speedMps ?? null;
    if (
      speedMps !== null &&
      speedMps > DRIVE_SPEED_MPS &&
      slideDown &&
      !scanPickerActive
    ) {
      setSlideDown(false);
    }
  }, [sample?.speedMps, slideDown, scanPickerActive]);

  const searchExpanded = useMapControl((s) => s.searchExpanded);
  // Mutual exclusivity between the three modes — when either the
  // scan picker or the search panel is open, the bottom HUD is
  // forced to fully slide off (no peek) so it isn't competing for
  // the user's attention. The slide down/up toggle still applies
  // for the manual slide handle.
  const hudFullyHidden = scanPickerActive || searchExpanded;

  return (
    <div
      className={styles.root}
      data-hud-slide={hudFullyHidden || slideDown ? 'down' : 'up'}
      data-hud-hidden={hudFullyHidden ? 'true' : undefined}
      // Scan-picker mode flag — CSS uses this to fade out the top-
      // edge chrome (Tripmeter bar, status pills, Spotify pill)
      // so the picker has the whole top of the screen clear for
      // its hint pill + slider + map view. We DON'T unmount those
      // elements because they hold stateful UI (trip distance
      // counter, acceleration sparkline history, Spotify
      // now-playing polling) — fading via opacity preserves the
      // state and they fade right back in when the picker closes.
      data-scan-active={scanPickerActive ? 'true' : undefined}
    >
      <div
        className={styles.mapContainer}
        data-tutorial-target="map-container"
      >
        <MapComponent
          position={
            sample
              ? { lat: sample.lat, lon: sample.lon, headingDeg: sample.headingDeg }
              : null
          }
          styleUrl={mapStyleUrl}
        />
      </div>

      {/* Right-side stack: theme toggle on top, replay-tutorial "?" pill
       * just below it, FOLLOW button under that, top-roads list at the
       * bottom. Pinned to the map's top-right. ScoredRoadsList
       * auto-hides itself when the routes store is empty so the
       * stack collapses naturally until there's scored data. */}
      <div className={styles.rightStack}>
        {/* Theme toggle — sits ABOVE the FOLLOW button so it's the
         *  first item in the right-side stack. Sun icon while in any
         *  dark theme (tap → snow-day light), moon icon while in
         *  snow-day (tap → classic-wrc dark). Dedicated pill styling
         *  (.themeToggleBtn) so it doesn't disappear into the status
         *  bar like the previous placement did. Only renders when
         *  the parent route wired `onToggleTheme`. */}
        {onToggleTheme && (
          <button
            className={styles.themeToggleBtn}
            onClick={onToggleTheme}
            aria-label={isLight ? 'Switch to dark theme' : 'Switch to light theme'}
            title={isLight ? 'Switch to dark theme' : 'Switch to light theme'}
            data-theme-tier={isLight ? 'light' : 'dark'}
          >
            <span aria-hidden="true" className={styles.themeToggleIcon}>
              {isLight ? '☾' : '☼'}
            </span>
          </button>
        )}
        {/* Replay-tutorial "?" pill. Re-opens the first-run spotlight
         *  tour any time the user wants a refresher on what each
         *  button does. Same pill vocabulary as the theme toggle so
         *  the stack reads as a coherent column of small utilities. */}
        <button
          className={styles.replayBtn}
          onClick={() =>
            useTutorial.getState().open('replay', TUTORIAL_STEPS.length)
          }
          aria-label="Replay tutorial"
          title="Replay tutorial"
        >
          <span aria-hidden="true">?</span>
        </button>
        {/* (END DRIVE was here as a floating pill — moved to a
         *  recessed EJECT tab on the bottom gauge bar so it reads
         *  as a physical control on the HUD chassis instead of a
         *  floating overlay. See `.ejectButton` in the bottomBar
         *  below.) */}
        <FollowButton />
        <ScoredRoadsList />
      </div>


      {/* Top-left: status pills, optional road banner, big hazard button */}
      <div className={`${styles.corner} ${styles.topLeft}`}>
        {/* Top row — status bar + Spotify pill, side-by-side, same height */}
        <div className={styles.topRow}>
          <div
            className={styles.statusBar}
            data-tutorial-target="status-bar"
          >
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
            {/* Theme toggle moved out of the status bar — it now lives
             *  in the right-side stack above the FOLLOW button so it's
             *  guaranteed visible on every viewport (the status bar
             *  was getting crowded on narrow phones and the toggle
             *  was easy to miss next to the visually-identical retry
             *  button). See `.themeToggleBtn` in the rightStack
             *  below. */}
          </div>
          <SpotifyBar />
        </div>
        {/* The pink/purple "current road" banner that used to sit
         *  under the Spotify pill — showing the name + score of
         *  whichever scored road the GPS detected the driver was
         *  on — was removed. It read as visual noise the moment a
         *  user crossed any scored road, and the same info is
         *  available in the TOP ROADS list + map popups when they
         *  actually want it.
         *
         *  currentRoadStore still gets updated by MapCanvas (no
         *  consumer == no re-render churn here), so re-enabling is
         *  a 2-line restore: re-add the import + `const currentRoad
         *  = useCurrentRoad(...)` + the JSX block. */}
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

      {/* Label strip — 4 cells aligned to the bar's gauge sections + the
       * center tool column (search + scan). Each label sits over its
       * cell. The TOOLS cell label is empty since the two pills under
       * it (SearchBar + ScanButton) carry their own copy.
       *
       * Order matches the bar's DOM order below:
       *   G-FORCE | (tools) | HORIZON | HEADING
       *
       * (Was HEADING / G-FORCE / tools / HORIZON / RATING · RECORDS;
       * Rating was dropped + Heading promoted to the outer-right
       * tachometer pod so HEADING — the primary navigation reading
       * for a driver — gets the wider, easier-to-read instrument
       * slot at the edge of the bar.) */}
      <div className={styles.labelStrip} aria-hidden="true">
        <span className={`${styles.labelCell} ${styles.labelGForce}`}>G-FORCE</span>
        <span className={`${styles.labelCell} ${styles.labelTools}`} />
        <span className={`${styles.labelCell} ${styles.labelHorizon}`}>HORIZON</span>
        <span className={`${styles.labelCell} ${styles.labelHeading}`}>HEADING</span>
      </div>

      {/* Bottom bar — ONE unified glass shell. Gauges sit in SUNKEN
       * wells; the center column holds the SearchBar + ScanButton
       * stacked as a "discovery tools" cluster. `data-bar-mode="solid"`
       * flips each gauge component to drop its own frame and use the
       * bar's shell instead.
       *
       * Layout (4 cells, landscape):
       *   #1 G-FORCE   — tach pod (was HEADING's slot)
       *   #2 toolColumn — SCAN + SEARCH stack (unchanged)
       *   #3 HORIZON   — pentagon (was at #4)
       *   #4 HEADING   — tach pod, outer-right (was RATING's slot) */}
      <div
        className={styles.bottomBar}
        data-bar-mode="solid"
        data-tutorial-target="bottom-bar"
      >
        {/* EJECT — fighter-jet ejection handle. Sits INSIDE the HUD
         *  chassis as its own flex slot at the leftmost end, with the
         *  same vertical centring as the gauge tiles, so it reads as
         *  a control on the dashboard panel — not floating above it.
         *  Round red dome with yellow/black hazard chevrons around
         *  the rim (the aviation "do not touch unless you mean it"
         *  cue). Triggers the same drive-recap flow as the 5-min
         *  idle detector in useDriveLifecycle. */}
        <div className={styles.ejectSlot} data-tutorial-target="eject">
          <button
            type="button"
            className={styles.ejectButton}
            onClick={() => endDrive('manual')}
            aria-label="Eject — end drive and show recap"
            title="End drive"
          >
            <span className={styles.ejectFace} aria-hidden="true">
              <span className={styles.ejectIcon}>⏏</span>
              <span className={styles.ejectLabel}>EJECT</span>
            </span>
          </button>
        </div>
        <div className={styles.bottomTile}>
          <LateralGGauge motionActive={motionActive} />
        </div>
        {/* Search + Scan stacked in the center column. Search expands
            into a portal'd top-center panel (so it isn't trapped by
            the bar's transform when slid down). Scan rides the bar
            naturally — it's only reachable when the HUD is up. */}
        <div className={styles.toolColumn} data-tutorial-target="tool-column">
          {/* Primary SearchBar instance — owns the expanded-panel
              portal. Lives inside the HUD bar's toolColumn which is
              always mounted in the tree (just slid off-screen when
              the HUD is down), so the portal can't self-destruct
              the way the duplicate in .floatingTools used to: that
              copy's parent unmounts the moment searchExpanded
              flips, which previously took its portal with it. */}
          <SearchBar
            isPrimary
            onExpand={() => setSlideDown(true)}
            onCollapse={() => setSlideDown(false)}
          />
          <ScanButton onPickerActivate={() => setSlideDown(true)} />
        </div>
        <div className={styles.bottomTile}>
          <PitchRoll />
        </div>
        <div className={styles.bottomTile}>
          <HeadingGauge headingDeg={sample?.headingDeg ?? null} gpsActive={gpsActive} />
        </div>
        {/* Slide handle — placed AFTER the tiles so `:nth-child(N)`
            rules on .bottomTile line up with the visual order. */}
        <button
          type="button"
          className={styles.slideHandle}
          onClick={() => setSlideDown((v) => !v)}
          aria-label={slideDown ? 'Slide HUD up' : 'Slide HUD down'}
        >
          <span aria-hidden="true">{slideDown ? '▴' : '▾'}</span>
        </button>
      </div>

      <Tripmeter unitSystem={unitSystem} hidden={scanPickerActive} />

      {/* Turn-by-turn navigation banner. Self-hides when there's
          no active navigation route in the store, so it costs
          nothing during the normal driving HUD and only pops in
          after the user taps NAVIGATE on a selected road. Driven
          by useNavigation + telemetry samples (see MapCanvas for
          the GPS-progress wiring). */}
      <NavigationBanner unitSystem={unitSystem} />

      {/* Floating tool stack — only mounted while the HUD is slid
          down (and we're NOT in scan/search mode, which fully hides
          the HUD instead). The in-bar pills slide off-screen with
          the bar, so a duplicate floats above the bar's peek to
          keep search + scan reachable. Both instances share the
          stores that drive their expanded states, so tapping either
          one is equivalent. */}
      {slideDown && !hudFullyHidden && (
        <div className={styles.floatingTools}>
          <SearchBar
            onExpand={() => setSlideDown(true)}
            onCollapse={() => setSlideDown(false)}
          />
          <ScanButton onPickerActivate={() => setSlideDown(true)} />
        </div>
      )}

      {/* Scan-picker floating overlay. The bar's `data-hud-slide`
          transform doesn't reach it because the component portals to
          document.body itself. We deliberately leave the HUD slid
          down after the picker dismisses — post-scan view is meant
          to be results-focused (ScoredRoadsList in the top-right,
          floating Search + Scan pills above the bar's peek). The
          slide handle is always one tap away if the user wants
          gauges back, and the drive-speed auto-pop-up still kicks
          the HUD up the moment they actually start moving.

          Conditionally MOUNTED (not just JSX-toggled inside the
          component) so closing the picker tears down its React
          state. Previously the picker stayed mounted with active=
          false → return null, which meant a failed-scan outcome
          (red theme, "SCAN FAILED" message) persisted across
          opens — the user would reopen the picker and see the
          stale failed state before they'd even pressed CONFIRM.
          Fresh mount on each open = fresh idle state. */}
      {scanPickerActive && <ScanPicker />}

      {/* Drive recap modal — portal'd to body by the component, so
       *  the mount point in the tree is just where the visibility
       *  state lives. Visibility is owned by driveRecapStore which
       *  useDriveLifecycle drives (idle detector + manual END DRIVE
       *  pill above). Sub-threshold drives never reach this — the
       *  hook silently resets without opening the modal. */}
      <DriveRecap unitSystem={unitSystem} />

      {/* First-run / replay tutorial overlay. Portals to body so it
       *  floats over the whole HUD; renders nothing until
       *  useTutorial().visible flips true (driven by either the
       *  useFirstRunTutorial hook on first mount, or the "?" replay
       *  pill in the rightStack). */}
      <Tutorial />
    </div>
  );
}
