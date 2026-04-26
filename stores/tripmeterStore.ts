import { create } from 'zustand';

type State = {
  meters: number;
  startedAt: number;
  addMeters: (m: number) => void;
  reset: () => void;
};

export const useTripmeter = create<State>((set) => ({
  meters: 0,
  startedAt: Date.now(),
  addMeters(m) {
    set((s) => ({ meters: s.meters + m }));
  },
  reset() {
    set({ meters: 0, startedAt: Date.now() });
  },
}));
