import { create, type StoreApi, type UseBoundStore } from 'zustand';
import { db, type SettingsRecord } from '@/db/schema';
import type { ThemePreference, ThemeName } from '@/services/ThemeService';
import type { UnitSystem } from '@/services/UnitsService';

type State = {
  themePreference: ThemePreference;
  themeOverride: ThemeName | null;
  unitsOverride: UnitSystem | null;
  loaded: boolean;
  load: () => Promise<void>;
  setThemePreference: (p: ThemePreference) => Promise<void>;
  setThemeOverride: (t: ThemeName | null) => Promise<void>;
  setUnitsOverride: (u: UnitSystem | null) => Promise<void>;
};

const DEFAULTS: Omit<SettingsRecord, 'id' | 'updatedAt'> = {
  themePreference: 'auto',
  themeOverride: null,
  unitsOverride: null,
};

async function persist(patch: Partial<Omit<SettingsRecord, 'id' | 'updatedAt'>>) {
  const existing = await db.settings.get('singleton');
  const existingOrDefaults = existing ?? null;
  const merged: SettingsRecord = {
    id: 'singleton',
    ...DEFAULTS,
    ...(existingOrDefaults ?? {}),
    ...patch,
    updatedAt: Date.now(),
  };
  await db.settings.put(merged);
  return merged;
}

export function createSettingsStore(): UseBoundStore<StoreApi<State>> {
  return create<State>((set) => ({
    ...DEFAULTS,
    loaded: false,
    async load() {
      const rec = (await db.settings.get('singleton')) ?? null;
      set({
        themePreference: rec?.themePreference ?? DEFAULTS.themePreference,
        themeOverride: rec?.themeOverride ?? null,
        unitsOverride: rec?.unitsOverride ?? null,
        loaded: true,
      });
    },
    async setThemePreference(p) {
      const next = await persist({ themePreference: p });
      set({ themePreference: next.themePreference });
    },
    async setThemeOverride(t) {
      const next = await persist({ themeOverride: t });
      set({ themeOverride: next.themeOverride });
    },
    async setUnitsOverride(u) {
      const next = await persist({ unitsOverride: u });
      set({ unitsOverride: next.unitsOverride });
    },
  }));
}

export const useSettings = createSettingsStore();
