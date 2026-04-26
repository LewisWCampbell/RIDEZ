import { describe, expect, it, beforeEach } from 'vitest';
import 'fake-indexeddb/auto';
import { createSettingsStore } from '@/stores/settingsStore';
import { db } from '@/db/schema';

describe('settingsStore', () => {
  beforeEach(async () => {
    await db.settings.clear();
  });

  it('returns defaults when no record exists', async () => {
    const store = createSettingsStore();
    await store.getState().load();
    const s = store.getState();
    expect(s.themePreference).toBe('auto');
    expect(s.unitsOverride).toBeNull();
  });

  it('persists changes through reload', async () => {
    const store1 = createSettingsStore();
    await store1.getState().load();
    await store1.getState().setThemePreference('always-dark');

    const store2 = createSettingsStore();
    await store2.getState().load();
    expect(store2.getState().themePreference).toBe('always-dark');
  });

  it('persists units override', async () => {
    const store = createSettingsStore();
    await store.getState().load();
    await store.getState().setUnitsOverride('imperial');
    expect(store.getState().unitsOverride).toBe('imperial');
    const reloaded = createSettingsStore();
    await reloaded.getState().load();
    expect(reloaded.getState().unitsOverride).toBe('imperial');
  });
});
