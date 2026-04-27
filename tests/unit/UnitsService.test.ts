import { describe, expect, it } from 'vitest';
import { UnitsService, type UnitSystem } from '@/services/UnitsService';

describe('UnitsService', () => {
  it('defaults to imperial for en-US locale', () => {
    const svc = new UnitsService('en-US');
    expect(svc.system).toBe('imperial');
  });

  it('defaults to metric for non-US locales', () => {
    expect(new UnitsService('en-GB').system).toBe('metric');
    expect(new UnitsService('de-DE').system).toBe('metric');
    expect(new UnitsService('ja-JP').system).toBe('metric');
  });

  it('overrides default with explicit preference', () => {
    const svc = new UnitsService('en-US', 'metric');
    expect(svc.system).toBe('metric');
  });

  it('formats speed in mph for imperial', () => {
    const svc = new UnitsService('en-US');
    expect(svc.formatSpeed(20)).toEqual({ value: 45, unit: 'mph' });
  });

  it('formats speed in km/h for metric', () => {
    const svc = new UnitsService('en-GB');
    expect(svc.formatSpeed(20)).toEqual({ value: 72, unit: 'km/h' });
  });

  it('formats null speed as em-dash', () => {
    const svc = new UnitsService('en-US');
    expect(svc.formatSpeed(null)).toEqual({ value: '—', unit: 'mph' });
  });

  it('formats short distance in feet for imperial under 0.5 mi', () => {
    const svc = new UnitsService('en-US');
    expect(svc.formatDistance(150)).toEqual({ value: 492, unit: 'ft' });
  });

  it('formats short distance in meters for metric under 1 km', () => {
    const svc = new UnitsService('en-GB');
    expect(svc.formatDistance(150)).toEqual({ value: 150, unit: 'm' });
  });

  it('formats long distance in miles for imperial', () => {
    const svc = new UnitsService('en-US');
    expect(svc.formatDistance(8047)).toEqual({ value: 5.0, unit: 'mi' });
  });

  it('formats long distance in km for metric', () => {
    const svc = new UnitsService('en-GB');
    expect(svc.formatDistance(8047)).toEqual({ value: 8.0, unit: 'km' });
  });

  it('lets system be changed at runtime', () => {
    const svc = new UnitsService('en-US');
    svc.system = 'metric';
    expect(svc.formatSpeed(20).unit).toBe('km/h');
  });

  it('withSystem creates a UnitsService with the given system regardless of locale', () => {
    const u = UnitsService.withSystem('metric');
    expect(u.system).toBe('metric');
  });
});

const _typeCheck: UnitSystem = 'metric'; void _typeCheck;
