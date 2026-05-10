import { create } from 'zustand';
import type { SyncResult } from '@/services/RoadIntelService';

/**
 * Bridge between MapCanvas (which owns the live Mapbox instance + the road
 * intel client) and any external UI that wants to trigger map actions
 * — most notably the SCAN button living in the bottom bar.
 *
 * MapCanvas registers a `scan` handler in its mount effect and clears it
 * on unmount. Buttons elsewhere in the tree call `useMapControl.getState().scan?.()`
 * without needing a ref to MapCanvas itself. Keeps the swappable
 * MapComponent prop contract simple — alternate implementations just
 * leave `scan` null and the button degrades to disabled.
 */

export type ScanHandler = (radiusM?: number) => Promise<SyncResult | null>;

type State = {
  scan: ScanHandler | null;
  setScan: (handler: ScanHandler | null) => void;
};

export const useMapControl = create<State>((set) => ({
  scan: null,
  setScan(handler) {
    set({ scan: handler });
  },
}));
