'use client';
import { useCallback, useEffect, useRef } from 'react';
import { useTelemetry } from '@/stores/telemetryStore';
import { useDriverScore } from '@/stores/driverScoreStore';
import { useRoadIntelRoutes } from '@/stores/roadIntelRoutesStore';
import { useTripmeter } from '@/stores/tripmeterStore';
import { useDriveRecap } from '@/stores/driveRecapStore';
import { useAppShell } from '@/app/_providers/AppShell';
import {
  computeRecapStats,
  IN_MOTION_SPEED_MPS,
} from '@/components/DriveRecap/stats';

/**
 * Auto-trigger: if GPS speed stays below the "in motion" threshold
 * for this many wall-clock ms, the lifecycle hook fires endDrive('idle').
 * 5 minutes is long enough that gas stops + drive-thrus don't trigger
 * but short enough that a real "I'm home" arrival is recapped while
 * the user's attention is still on the app.
 */
const IDLE_THRESHOLD_MS = 5 * 60 * 1000;

export type EndDriveReason = 'manual' | 'idle' | 'arrival';

/**
 * Owns the "drive is over" detection for BasicHud. Watches GPS speed
 * via telemetryStore; when the user has been below 11 mph for 5 min
 * straight, fires `endDrive('idle')`. Also exposes a `endDrive('manual')`
 * callback the END DRIVE pill calls.
 *
 * Both paths:
 *   1. snapshot the current trip via the AppShell's TripRecorder,
 *   2. compute RecapStats over those samples + the current scored-roads
 *      set + a snapshot of driverScoreStore,
 *   3. open the drive-recap modal via driveRecapStore IF the trip met
 *      the minimum thresholds (≥ 2 min in motion AND ≥ 0.25 mi),
 *   4. reset the in-flight tripmeter + driver-score state regardless
 *      — a sub-threshold "drive" is silently cleared so the next time
 *      the user actually drives, they don't see stats from earlier
 *      garage-shuffle leftovers.
 *
 * Returns `{ endDrive }` for the BasicHud button.
 */
export function useDriveLifecycle(): { endDrive: (reason: EndDriveReason) => void } {
  const shell = useAppShell();

  // Track the timestamp of the most recent "above idle threshold"
  // sample. When `now - lastMovingAtMs > IDLE_THRESHOLD_MS`, fire
  // the idle trigger. Using a ref (not state) so the watcher doesn't
  // re-render the consumer every sample.
  const lastMovingAtMsRef = useRef<number>(Date.now());

  // Re-entrancy guard — once endDrive fires, ignore further triggers
  // until the recap modal dismisses (which calls `arm()` via an effect
  // below to flip this back).
  const armedRef = useRef<boolean>(true);

  const endDrive = useCallback(
    (reason: EndDriveReason): void => {
      if (!armedRef.current) return;
      armedRef.current = false;

      const trip = shell.recorder.snapshot({ persist: true, resetForNextDrive: true });
      const routes = useRoadIntelRoutes.getState().routes;
      const score = useDriverScore.getState();

      const stats = computeRecapStats(
        trip,
        routes,
        {
          scoreSeconds: score.scoreSeconds,
          totalTripSeconds: score.totalTripSeconds,
          secondsOnScoredRoads: score.secondsOnScoredRoads,
          topCornerG: score.topCornerG,
        },
        Date.now(),
      );

      // Reset live trip-scoped state for the next drive regardless of
      // whether we end up showing the modal. The user expects "end
      // drive" (manual or idle) to mean "start fresh for the next one."
      useTripmeter.getState().reset();
      useDriverScore.getState().resetTrip();
      // Reset the idle clock so the next drive's idle detection starts
      // fresh — without this, an already-cooled idle clock would
      // immediately re-fire as soon as the modal re-arms.
      lastMovingAtMsRef.current = Date.now();

      if (stats.meetsMinimum) {
        useDriveRecap.getState().open(stats, reason, trip.samples);
        console.info(
          `[DriveLifecycle] recap opened — reason=${reason} ` +
            `distance=${stats.distanceMeters.toFixed(0)}m ` +
            `inMotion=${stats.inMotionSec.toFixed(0)}s ` +
            `topRoad=${stats.topRoad?.name ?? '∅'}`,
        );
      } else {
        // Sub-threshold drive — clear silently. Re-arm so the next
        // attempt can fire (no modal blocks the user → nothing
        // dismisses → nothing would re-arm via the dismiss effect
        // below).
        armedRef.current = true;
        console.info(
          `[DriveLifecycle] sub-threshold drive — silently reset ` +
            `(distance=${stats.distanceMeters.toFixed(0)}m, ` +
            `inMotion=${stats.inMotionSec.toFixed(0)}s)`,
        );
      }
    },
    [shell.recorder],
  );

  // Idle watcher — subscribe to telemetry samples and check the
  // elapsed-since-last-movement window on each one. Using subscribe()
  // outside of React so we don't re-mount the watcher on every sample.
  useEffect(() => {
    const unsub = useTelemetry.subscribe((s) => {
      const sample = s.sample;
      if (!sample) return;
      const now = Date.now();
      const speed = sample.speedMps;
      if (speed !== null && speed >= IN_MOTION_SPEED_MPS) {
        // Above threshold: reset the idle clock.
        lastMovingAtMsRef.current = now;
        return;
      }
      // Below threshold: check elapsed.
      const idleMs = now - lastMovingAtMsRef.current;
      if (idleMs >= IDLE_THRESHOLD_MS && armedRef.current) {
        endDrive('idle');
      }
    });
    return unsub;
  }, [endDrive]);

  // Re-arm the trigger when the recap modal dismisses. Otherwise the
  // first endDrive() locks future ones out until next page reload.
  useEffect(() => {
    const unsub = useDriveRecap.subscribe((s, prev) => {
      if (prev.visible && !s.visible) {
        armedRef.current = true;
      }
    });
    return unsub;
  }, []);

  return { endDrive };
}
