import { describe, expect, it, vi } from 'vitest';
import { SensorService } from '@/services/SensorService';

describe('SensorService motion', () => {
  it('absorbs DeviceMotionEvent into the next geolocation sample', () => {
    const watchHandlers: { success?: PositionCallback } = {};
    vi.stubGlobal('navigator', {
      geolocation: {
        watchPosition: (s: PositionCallback) => { watchHandlers.success = s; return 1; },
        clearWatch: vi.fn(),
      },
    });
    const svc = new SensorService();
    svc.start();

    // Simulate a device-motion event before the first geolocation tick.
    svc.injectMotion({ x: 0.5, y: -0.2, z: 9.7 });

    watchHandlers.success?.({
      coords: {
        latitude: 0, longitude: 0, accuracy: 1,
        altitude: null, altitudeAccuracy: null, heading: null, speed: null,
        toJSON() { return {}; },
      } as GeolocationCoordinates,
      timestamp: 1, toJSON() { return {}; },
    } as GeolocationPosition);

    const last = svc.telemetry.last();
    expect(last?.gx).toBeCloseTo(0.5);
    expect(last?.gy).toBeCloseTo(-0.2);
    expect(last?.gz).toBeCloseTo(9.7);
    vi.unstubAllGlobals();
  });

  it('requestMotionPermission returns granted on platforms without the API', async () => {
    vi.stubGlobal('window', {});
    const svc = new SensorService();
    await expect(svc.requestMotionPermission()).resolves.toBe('granted');
    vi.unstubAllGlobals();
  });

  it('requestMotionPermission delegates to DeviceMotionEvent.requestPermission when present', async () => {
    const requestPermission = vi.fn(async () => 'granted' as const);
    vi.stubGlobal('window', { DeviceMotionEvent: { requestPermission } });
    const svc = new SensorService();
    await expect(svc.requestMotionPermission()).resolves.toBe('granted');
    expect(requestPermission).toHaveBeenCalledOnce();
    vi.unstubAllGlobals();
  });
});
