import { create } from 'zustand';
import type { MotionSample } from '@/services/SensorService';

/**
 * Latest device motion sample at native sample rate (~16-30Hz on iOS,
 * up to 60Hz on Android). Decoupled from the 1Hz telemetry store so the
 * lateral-G pad can render with sub-second latency without dragging
 * everyone else into 30 re-renders per second.
 *
 * Owner: AppShellProvider (subscribes sensors.motion → setSample).
 * Reader: LateralGGauge (and any future motion-driven widget).
 */
type State = {
  sample: MotionSample | null;
  setSample: (s: MotionSample) => void;
};

export const useMotion = create<State>((set) => ({
  sample: null,
  setSample(sample) {
    set({ sample });
  },
}));
