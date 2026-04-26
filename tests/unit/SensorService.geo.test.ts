import { describe, expect, it, vi, beforeEach } from 'vitest';
import { SensorService } from '@/services/SensorService';

type GeoCallbacks = { success?: PositionCallback; error?: PositionErrorCallback };

function mockGeolocation(): { fire: (pos: GeolocationPosition) => void; cb: GeoCallbacks } {
  const cb: GeoCallbacks = {};
  vi.stubGlobal('navigator', {
    geolocation: {
      watchPosition: (s: PositionCallback, e: PositionErrorCallback) => {
        cb.success = s;
        cb.error = e;
        return 1;
      },
      clearWatch: vi.fn(),
    },
  });
  return {
    cb,
    fire(pos) {
      cb.success?.(pos);
    },
  };
}

function makePos(coords: Partial<GeolocationCoordinates>): GeolocationPosition {
  return {
    coords: {
      latitude: 40, longitude: -74, accuracy: 5, altitude: null, altitudeAccuracy: null,
      heading: null, speed: null, toJSON() { return {}; }, ...coords,
    } as GeolocationCoordinates,
    timestamp: Date.now(),
    toJSON() { return {}; },
  } as GeolocationPosition;
}

describe('SensorService geolocation', () => {
  beforeEach(() => { vi.unstubAllGlobals(); });

  it('emits a sample on each position update', () => {
    const geo = mockGeolocation();
    const svc = new SensorService();
    const samples: unknown[] = [];
    svc.telemetry.subscribe((s) => samples.push(s));
    svc.start();
    geo.fire(makePos({ latitude: 40.1, longitude: -74.1, speed: 12, heading: 90 }));
    expect(samples).toHaveLength(1);
    const s = samples[0] as { lat: number; lon: number; speedMps: number | null; headingDeg: number | null };
    expect(s.lat).toBe(40.1);
    expect(s.lon).toBe(-74.1);
    expect(s.speedMps).toBe(12);
    expect(s.headingDeg).toBe(90);
  });

  it('handles missing speed/heading as null', () => {
    const geo = mockGeolocation();
    const svc = new SensorService();
    svc.start();
    geo.fire(makePos({}));
    const last = svc.telemetry.last();
    expect(last?.speedMps).toBeNull();
    expect(last?.headingDeg).toBeNull();
  });
});
