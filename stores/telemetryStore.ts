import { create } from 'zustand';
import type { TelemetrySample } from '@/services/SensorService';

type State = {
  sample: TelemetrySample | null;
  setSample: (s: TelemetrySample) => void;
};

export const useTelemetry = create<State>((set) => ({
  sample: null,
  setSample(s) { set({ sample: s }); },
}));
