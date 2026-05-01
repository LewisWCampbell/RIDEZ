import { create } from 'zustand';
import {
  parseLineStringWkt,
  type RouteFeature,
} from '@/services/RoadIntelService';
import type { ParsedRoute } from '@/lib/snapToRoad';

/**
 * Routes currently visible to the user — pre-parsed once on write so the
 * snap-to-road hot path doesn't re-tokenize WKT on every telemetry tick.
 *
 * Owner: MapCanvas (calls `setRoutes` after each bbox fetch).
 * Reader: AppShellProvider's telemetry subscription, which snaps the
 *         current GPS sample to the nearest road.
 */
type State = {
  routes: ParsedRoute[];
  setRoutes: (routes: RouteFeature[]) => void;
};

export const useRoadIntelRoutes = create<State>((set) => ({
  routes: [],
  setRoutes(rs) {
    const parsed: ParsedRoute[] = [];
    for (const r of rs) {
      const coords = parseLineStringWkt(r.geometry_wkt);
      if (coords) parsed.push({ ...r, coords });
    }
    set({ routes: parsed });
  },
}));
