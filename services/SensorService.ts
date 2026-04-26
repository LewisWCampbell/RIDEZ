import { createObservable, type Observable } from '@/lib/observable';

export type TelemetrySample = {
  ts: number;
  lat: number; lon: number; accuracy: number;
  speedMps: number | null;
  headingDeg: number | null;
  altitudeM: number | null;
  gx: number | null; gy: number | null; gz: number | null;
};

export type MotionPermission = 'granted' | 'denied' | 'prompt';

type DeviceMotionWithPermission = typeof DeviceMotionEvent & {
  requestPermission?: () => Promise<MotionPermission>;
};

export class SensorService {
  readonly telemetry: Observable<TelemetrySample> = createObservable<TelemetrySample>();
  private watchId: number | null = null;
  private motionHandler: ((e: DeviceMotionEvent) => void) | null = null;
  private wakeLock: WakeLockSentinel | null = null;
  private latestMotion = { gx: null as number | null, gy: null as number | null, gz: null as number | null };

  start(): void {
    if (typeof navigator !== 'undefined' && navigator.geolocation && this.watchId === null) {
      this.watchId = navigator.geolocation.watchPosition(
        (pos) => this.onGeolocation(pos),
        () => { /* let OS retry */ },
        { enableHighAccuracy: true, maximumAge: 1000, timeout: 10_000 },
      );
    }
    if (typeof window !== 'undefined' && 'DeviceMotionEvent' in window && !this.motionHandler) {
      this.motionHandler = (e) => this.onMotion(e);
      window.addEventListener('devicemotion', this.motionHandler);
    }
  }

  stop(): void {
    if (this.watchId !== null && typeof navigator !== 'undefined') {
      navigator.geolocation.clearWatch(this.watchId);
      this.watchId = null;
    }
    if (this.motionHandler) {
      window.removeEventListener('devicemotion', this.motionHandler);
      this.motionHandler = null;
    }
    this.releaseWakeLock();
  }

  async requestMotionPermission(): Promise<MotionPermission> {
    if (typeof window === 'undefined') return 'granted';
    const dm = (window as unknown as { DeviceMotionEvent?: DeviceMotionWithPermission })
      .DeviceMotionEvent;
    if (dm && typeof dm.requestPermission === 'function') {
      try {
        return await dm.requestPermission();
      } catch {
        return 'denied';
      }
    }
    return 'granted';
  }

  async acquireWakeLock(): Promise<void> {
    try {
      if ('wakeLock' in navigator) {
        // @ts-expect-error wakeLock typing varies by lib version
        this.wakeLock = await navigator.wakeLock.request('screen');
      }
    } catch {
      this.wakeLock = null;
    }
  }

  releaseWakeLock(): void {
    this.wakeLock?.release().catch(() => {});
    this.wakeLock = null;
  }

  injectMotion(m: { x: number | null; y: number | null; z: number | null }): void {
    this.latestMotion = { gx: m.x, gy: m.y, gz: m.z };
  }

  private onMotion(e: DeviceMotionEvent): void {
    const a = e.acceleration ?? e.accelerationIncludingGravity;
    this.latestMotion = {
      gx: a?.x ?? null,
      gy: a?.y ?? null,
      gz: a?.z ?? null,
    };
  }

  private onGeolocation(pos: GeolocationPosition): void {
    this.telemetry.emit({
      ts: pos.timestamp,
      lat: pos.coords.latitude,
      lon: pos.coords.longitude,
      accuracy: pos.coords.accuracy,
      speedMps: pos.coords.speed,
      headingDeg: pos.coords.heading,
      altitudeM: pos.coords.altitude,
      gx: this.latestMotion.gx,
      gy: this.latestMotion.gy,
      gz: this.latestMotion.gz,
    });
  }
}
