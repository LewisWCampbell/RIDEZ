import { create } from 'zustand';
import type { ParsedRoute } from '@/lib/snapToRoad';

/**
 * The scored road the user is currently on, if any.
 * Updated by AppShellProvider on every telemetry sample.
 * null when the user is off any scored road (residential streets, freeways
 * not in the curated set, or driving between bbox refreshes).
 */
type State = {
  road: ParsedRoute | null;
  set: (road: ParsedRoute | null) => void;
};

export const useCurrentRoad = create<State>((set) => ({
  road: null,
  set(road) {
    set({ road });
  },
}));
