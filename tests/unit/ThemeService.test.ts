import { describe, expect, it, beforeEach } from 'vitest';
import { ThemeService, type ThemePreference } from '@/services/ThemeService';

// Coordinates that are unambiguously day or night at our test timestamps.
const NYC = { lat: 40.7128, lon: -74.006 };
const NOON_NYC = new Date('2026-06-15T16:00:00Z'); // ~ 12:00 EDT
const MIDNIGHT_NYC = new Date('2026-06-15T04:00:00Z'); // ~ 00:00 EDT

describe('ThemeService', () => {
  beforeEach(() => {
    document.documentElement.removeAttribute('data-theme');
  });

  it('auto preference: day → snow-day', () => {
    const svc = new ThemeService('auto', () => NOON_NYC);
    svc.update(NYC);
    expect(document.documentElement.getAttribute('data-theme')).toBe('snow-day');
  });

  it('auto preference: night → amber-night', () => {
    const svc = new ThemeService('auto', () => MIDNIGHT_NYC);
    svc.update(NYC);
    expect(document.documentElement.getAttribute('data-theme')).toBe('amber-night');
  });

  it('always-dark preference: day → classic-wrc', () => {
    const svc = new ThemeService('always-dark', () => NOON_NYC);
    svc.update(NYC);
    expect(document.documentElement.getAttribute('data-theme')).toBe('classic-wrc');
  });

  it('always-dark preference: night → amber-night', () => {
    const svc = new ThemeService('always-dark', () => MIDNIGHT_NYC);
    svc.update(NYC);
    expect(document.documentElement.getAttribute('data-theme')).toBe('amber-night');
  });

  it('manual override sticks until cleared', () => {
    const svc = new ThemeService('auto', () => NOON_NYC);
    svc.update(NYC); // would be snow-day
    svc.override('stealth-cyan');
    svc.update(NYC); // override still active
    expect(document.documentElement.getAttribute('data-theme')).toBe('stealth-cyan');
    svc.clearOverride();
    svc.update(NYC);
    expect(document.documentElement.getAttribute('data-theme')).toBe('snow-day');
  });

  it('changing preference recomputes', () => {
    const svc = new ThemeService('auto', () => NOON_NYC);
    svc.update(NYC);
    expect(document.documentElement.getAttribute('data-theme')).toBe('snow-day');
    svc.setPreference('always-dark');
    svc.update(NYC);
    expect(document.documentElement.getAttribute('data-theme')).toBe('classic-wrc');
  });
});

const _t: ThemePreference = 'auto'; void _t;
