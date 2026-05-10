import { create } from 'zustand';
import type { OrientationSample } from '@/services/SensorService';

/**
 * Latest device orientation sample at native rate. Decoupled from
 * telemetry/motion stores so the artificial-horizon gauge can render
 * smoothly without forcing other UI to re-render.
 */
type State = {
  sample: OrientationSample | null;
  setSample: (s: OrientationSample) => void;
};

export const useOrientation = create<State>((set) => ({
  sample: null,
  setSample(sample) {
    set({ sample });
  },
}));
