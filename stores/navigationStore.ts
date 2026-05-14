import { create } from 'zustand';
import {
  type NavRoute,
  type NavStep,
  haversineMetres,
  closestPointOnLineString,
} from '@/services/NavigationService';

/**
 * Distance from the current step's maneuver point below which we
 * consider the user to have "passed" the maneuver and advance to
 * the next step. ~20 m matches typical lane-change resolution at
 * city speeds — small enough that we don't advance early in the
 * approach, large enough to cope with sub-second GPS jitter at
 * the intersection itself. */
const STEP_ADVANCE_THRESHOLD_M = 20;

/**
 * Distance from the route polyline below which the user is
 * considered "on route". Beyond this, the navigationStore marks
 * the user as off-route so the UI can paint a soft warning. v1
 * doesn't auto-re-route — that's a future enhancement once we
 * decide on the UX (silent refetch vs explicit confirmation). */
const OFF_ROUTE_THRESHOLD_M = 60;

export type NavigationState = {
  /** The active navigation route, or null when no navigation is happening. */
  activeRoute: NavRoute | null;
  /** Index into activeRoute.steps. Advances as the user passes
   *  each step's maneuver point. */
  currentStepIndex: number;
  /** Metres from the user's last-known GPS sample to the current
   *  step's maneuver point. Drives the "Turn left in 200 m" copy
   *  in NavigationBanner. */
  distanceToNextManeuverM: number | null;
  /** Metres from the user's last-known GPS sample to the closest
   *  point on the route polyline. null until we've had at least
   *  one progress update. */
  offRouteDistanceM: number | null;
  /** True once offRouteDistanceM exceeds OFF_ROUTE_THRESHOLD_M.
   *  Hint to the banner UI; v1 doesn't auto-refetch. */
  isOffRoute: boolean;
  /** True once the user has reached the final maneuver (arrival).
   *  NavigationBanner shows a brief "Arrived" state, then the
   *  caller can clearRoute(). */
  hasArrived: boolean;

  /** Replace (or clear with null) the active route. Resets all
   *  progress fields so a fresh route starts from step 0. */
  setActiveRoute: (route: NavRoute | null) => void;

  /** Recompute distance-to-next-maneuver and advance the step
   *  index if the user has passed it. Called from MapCanvas on
   *  every telemetry sample. */
  updateProgress: (userLat: number, userLon: number) => void;

  /** Imperative step advancement — exposed for tests + future
   *  manual controls; the main path is updateProgress(). */
  advanceStep: () => void;

  /** Cancel the active navigation. Equivalent to setActiveRoute(null)
   *  but expressively named for the cancel-button callsite. */
  clearRoute: () => void;
};

export const useNavigation = create<NavigationState>((set, get) => ({
  activeRoute: null,
  currentStepIndex: 0,
  distanceToNextManeuverM: null,
  offRouteDistanceM: null,
  isOffRoute: false,
  hasArrived: false,

  setActiveRoute(route) {
    set({
      activeRoute: route,
      currentStepIndex: 0,
      distanceToNextManeuverM: null,
      offRouteDistanceM: null,
      isOffRoute: false,
      hasArrived: false,
    });
  },

  clearRoute() {
    // Identical to setActiveRoute(null) but reads better at the
    // cancel-button callsite.
    set({
      activeRoute: null,
      currentStepIndex: 0,
      distanceToNextManeuverM: null,
      offRouteDistanceM: null,
      isOffRoute: false,
      hasArrived: false,
    });
  },

  updateProgress(userLat, userLon) {
    const { activeRoute, currentStepIndex, hasArrived } = get();
    if (!activeRoute || activeRoute.steps.length === 0) return;
    // Once arrived, freeze the progress fields so the banner's
    // "Arrived" state doesn't flicker as the user keeps moving.
    if (hasArrived) return;

    const user: [number, number] = [userLon, userLat];
    const stepIdx = Math.min(currentStepIndex, activeRoute.steps.length - 1);
    const step: NavStep = activeRoute.steps[stepIdx]!;

    // Distance from user to the END of the current step (the
    // maneuver point — i.e. the intersection where they're about
    // to turn).
    const distToManeuver = haversineMetres(user, step.maneuver.location);

    // Distance from user to the closest point on the WHOLE route
    // polyline — used for off-route detection. Slightly more
    // expensive than the maneuver distance but still cheap (one
    // pass per route segment, route has ~10-50 vertices usually).
    const onLine = closestPointOnLineString(
      user,
      activeRoute.geometry.coordinates as Array<[number, number]>,
    );
    const offRouteDist = onLine?.distanceM ?? null;
    const offRoute =
      offRouteDist !== null && offRouteDist > OFF_ROUTE_THRESHOLD_M;

    // Step advancement: if we're within the maneuver-passed
    // threshold of the current step's end, move to the next.
    // Special-case the final step: passing the arrival point
    // flips hasArrived rather than running off the end of the
    // steps array.
    if (distToManeuver < STEP_ADVANCE_THRESHOLD_M) {
      const isLastStep = stepIdx >= activeRoute.steps.length - 1;
      if (isLastStep) {
        set({
          hasArrived: true,
          distanceToNextManeuverM: 0,
          offRouteDistanceM: offRouteDist,
          isOffRoute: false, // arrival overrides off-route
        });
        return;
      }
      const nextIdx = stepIdx + 1;
      const nextStep = activeRoute.steps[nextIdx]!;
      set({
        currentStepIndex: nextIdx,
        // Immediately compute the distance to the NEW current
        // step's maneuver so the banner has a fresh value for
        // its next paint.
        distanceToNextManeuverM: haversineMetres(
          user,
          nextStep.maneuver.location,
        ),
        offRouteDistanceM: offRouteDist,
        isOffRoute: offRoute,
      });
      return;
    }

    // Normal in-step update — just refresh the distance + off-
    // route fields, keep the same step index.
    set({
      distanceToNextManeuverM: distToManeuver,
      offRouteDistanceM: offRouteDist,
      isOffRoute: offRoute,
    });
  },

  advanceStep() {
    const { activeRoute, currentStepIndex } = get();
    if (!activeRoute) return;
    const nextIdx = currentStepIndex + 1;
    if (nextIdx >= activeRoute.steps.length) {
      set({ hasArrived: true, distanceToNextManeuverM: 0 });
      return;
    }
    set({
      currentStepIndex: nextIdx,
      distanceToNextManeuverM: null,
    });
  },
}));
