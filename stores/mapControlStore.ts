import { create } from 'zustand';
import type { RouteFeature, SyncResult } from '@/services/RoadIntelService';

/**
 * Scan-picker radius bounds, in metres. Exported so the ScanPicker
 * UI slider and the MapCanvas picker-circle renderer share the
 * same min/max — used to live as private constants inside the
 * MapCanvas closure when the radius was set by a drag-edge
 * handle on the map. Now that the radius is set by a slider in
 * the picker overlay, both sides of that pipeline need the same
 * bounds.
 *
 * Tunables:
 *   MIN — small enough to scan a single intersection but big
 *         enough that the circle is visibly larger than the
 *         user's GPS-dot marker.
 *   MAX — the fun-finder backend reliably 502s past ~5 mi in
 *         dense urban areas (Overpass times out + the scoring
 *         pass takes too long). 5 mi keeps the SCAN HERE button
 *         "always works" in practice; the backend's per-request
 *         top-N limit means the user isn't missing roads
 *         either, just a wider search area.
 */
export const MIN_RADIUS_M = 160; // ≈ 0.1 mi
export const MAX_RADIUS_M = 8047; // ≈ 5 mi

/**
 * Bridge between MapCanvas (which owns the live Mapbox instance + the road
 * intel client) and any external UI that wants to trigger map actions
 * — most notably the SCAN button living in the bottom bar and the
 * FOLLOW button overlaying the map's top-right.
 *
 * MapCanvas registers `scan` + `triggerFollow` handlers in its mount
 * effect and clears them on unmount. Buttons elsewhere in the tree call
 * `useMapControl.getState().scan?.()` / `triggerFollow?.()` without
 * needing a ref to MapCanvas. Keeps the swappable MapComponent prop
 * contract simple — alternate implementations just leave the handlers
 * null and the buttons degrade to disabled.
 */

export type ScanHandler = (
  radiusM?: number,
  /** Override centre. When omitted, the handler uses the map's
   *  current centre. Used by features like legendary-pin clicks
   *  that want to scan around a specific point without first
   *  waiting for the camera to ease there. */
  centerLat?: number,
  centerLon?: number,
  /** Threaded through to funFinder so the ScanPicker's ✕ button
   *  can cancel an in-flight request mid-scan instead of having to
   *  wait the full retry-budget (~110 s worst case) for it to time
   *  out. ScanPicker creates a fresh AbortController per confirm
   *  and aborts it when the user taps cancel while scanning. */
  signal?: AbortSignal,
) => Promise<SyncResult | null>;
export type FollowTriggerHandler = () => void;
export type FlyToRouteHandler = (route: RouteFeature) => void;
export type FlyToPointHandler = (
  lat: number,
  lon: number,
  zoom?: number,
) => void;

/** UI state for the "pick scan area" mode triggered by the SCAN
 *  button. While `active`, the map renders a translucent circle at
 *  its current centre with a draggable handle for the radius; the
 *  user can also pan the map to reposition the centre. The confirm
 *  step (in ScanPicker) actually runs the fun-finder. */
export type ScanPickerState = {
  active: boolean;
  /** Current radius in metres. Driven by the handle drag and by the
   *  initial activation default. */
  radiusM: number;
};

type State = {
  scan: ScanHandler | null;
  setScan: (handler: ScanHandler | null) => void;

  /** Whether the map is currently auto-following the user's GPS dot. */
  isFollowing: boolean;
  setFollowing: (b: boolean) => void;

  /** Tell the map to re-engage follow mode (re-centers + flips on the
   *  GeolocateControl). MapCanvas registers this on mount. */
  triggerFollow: FollowTriggerHandler | null;
  setTriggerFollow: (handler: FollowTriggerHandler | null) => void;

  /** Tell the map to fit-bounds onto a specific scored route. The
   *  search bar calls this when the user selects a search result.
   *  MapCanvas registers it on mount. */
  flyToRoute: FlyToRouteHandler | null;
  setFlyToRoute: (handler: FlyToRouteHandler | null) => void;

  /** Fly the camera to a single lat/lon (no bounds — for things like
   *  legendary-road markers that only carry a reference point, not
   *  a full geometry). MapCanvas registers it on mount. */
  flyToPoint: FlyToPointHandler | null;
  setFlyToPoint: (handler: FlyToPointHandler | null) => void;

  /** Scan-picker UI state. SCAN button activates; MapCanvas renders
   *  the circle + handle; ScanPicker confirms or cancels. */
  scanPicker: ScanPickerState;
  setScanPicker: (patch: Partial<ScanPickerState>) => void;

  /** Flips true after a successful scan returns at least one road.
   *  Drives the visibility of the top-roads list — it stays hidden
   *  until the user has actually scanned something. */
  hasScannedRoads: boolean;
  setHasScannedRoads: (b: boolean) => void;

  /** True while the SearchBar's expanded panel is open. Used together
   *  with scanPicker.active to enforce mutual exclusivity between
   *  the three "modes" of the HUD — gauges, search, scan-pick —
   *  so only one is on screen at a time. */
  searchExpanded: boolean;
  setSearchExpanded: (b: boolean) => void;
};

export const useMapControl = create<State>((set) => ({
  scan: null,
  setScan(handler) {
    set({ scan: handler });
  },

  isFollowing: true,
  setFollowing(b) {
    set({ isFollowing: b });
  },

  triggerFollow: null,
  setTriggerFollow(handler) {
    set({ triggerFollow: handler });
  },

  flyToRoute: null,
  setFlyToRoute(handler) {
    set({ flyToRoute: handler });
  },

  flyToPoint: null,
  setFlyToPoint(handler) {
    set({ flyToPoint: handler });
  },

  scanPicker: { active: false, radiusM: 5000 },
  setScanPicker(patch) {
    set((s) => ({ scanPicker: { ...s.scanPicker, ...patch } }));
  },

  hasScannedRoads: false,
  setHasScannedRoads(b) {
    set({ hasScannedRoads: b });
  },

  searchExpanded: false,
  setSearchExpanded(b) {
    set({ searchExpanded: b });
  },
}));
