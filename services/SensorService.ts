import { createObservable, type Observable } from '@/lib/observable';

export type TelemetrySample = {
  ts: number;
  lat: number; lon: number; accuracy: number;
  speedMps: number | null;
  headingDeg: number | null;
  altitudeM: number | null;
  gx: number | null; gy: number | null; gz: number | null;
};

/**
 * Raw motion sample emitted on every DeviceMotionEvent. Decoupled from
 * TelemetrySample so consumers that want sub-second resolution (e.g. the
 * lateral-G pad) don't have to wait for the next GPS tick.
 */
export type MotionSample = {
  ts: number;
  gx: number | null;
  gy: number | null;
  gz: number | null;
};

/**
 * Device orientation sample emitted on every DeviceOrientationEvent.
 * Used by the artificial-horizon gauge.
 *
 * - alpha: rotation around z-axis (compass), degrees [0, 360). North = 0.
 * - beta:  rotation around x-axis (front-back tilt), degrees [-180, 180].
 *          0 = phone face-up flat. +90 = upright. -90 = upside down.
 * - gamma: rotation around y-axis (left-right tilt), degrees [-90, 90].
 *          0 = level. + = tilted right. - = tilted left.
 */
export type OrientationSample = {
  ts: number;
  alpha: number | null;
  beta: number | null;
  gamma: number | null;
};

export type MotionPermission = 'granted' | 'denied' | 'prompt';

type DeviceMotionWithPermission = typeof DeviceMotionEvent & {
  requestPermission?: () => Promise<MotionPermission>;
};

export class SensorService {
  readonly telemetry: Observable<TelemetrySample> = createObservable<TelemetrySample>();
  /**
   * High-frequency motion stream — fires on every DeviceMotionEvent
   * (~16-30Hz on iOS, up to 60Hz on Android). Subscribe to this directly
   * (not telemetry) when you need responsive G-force / orientation updates
   * without waiting for the 1Hz GPS tick.
   */
  readonly motion: Observable<MotionSample> = createObservable<MotionSample>();
  /**
   * Device orientation stream — fires on every DeviceOrientationEvent.
   * Pitch (beta) + roll (gamma) drive the artificial horizon gauge.
   */
  readonly orientation: Observable<OrientationSample> = createObservable<OrientationSample>();
  /** Notifies subscribers when wake lock state flips (true = held). */
  readonly wakeLockState: Observable<boolean> = createObservable<boolean>();
  private watchId: number | null = null;
  private motionHandler: ((e: DeviceMotionEvent) => void) | null = null;
  private orientationHandler: ((e: DeviceOrientationEvent) => void) | null = null;
  private wakeLock: WakeLockSentinel | null = null;
  private wakeLockWanted = false;
  private visibilityHandler: (() => void) | null = null;
  private latestMotion = { gx: null as number | null, gy: null as number | null, gz: null as number | null };

  /** Whether wake lock is currently held (read by UI to show indicator). */
  get isWakeLockHeld(): boolean {
    return this.wakeLock !== null && !this.wakeLock.released;
  }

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
    if (typeof window !== 'undefined' && 'DeviceOrientationEvent' in window && !this.orientationHandler) {
      this.orientationHandler = (e) => this.onOrientation(e);
      window.addEventListener('deviceorientation', this.orientationHandler);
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
    if (this.orientationHandler) {
      window.removeEventListener('deviceorientation', this.orientationHandler);
      this.orientationHandler = null;
    }
    this.wakeLockWanted = false;
    if (this.visibilityHandler && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.visibilityHandler);
      this.visibilityHandler = null;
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

  /**
   * Request a screen wake lock so the device doesn't sleep mid-drive.
   *
   * iOS Safari (and many browsers) auto-release the wake lock when the
   * page is hidden — switching apps, the screen turning off briefly,
   * receiving a notification, etc. Without re-acquisition the screen
   * starts dimming on the next tab switch. We attach a visibility
   * listener so coming back to the app re-locks automatically.
   */
  async acquireWakeLock(): Promise<void> {
    this.wakeLockWanted = true;
    await this.tryAcquireWakeLock();

    // Set up visibility listener once. On every return-to-visible we
    // attempt re-acquisition if the user still wants the lock.
    if (this.visibilityHandler === null && typeof document !== 'undefined') {
      this.visibilityHandler = () => {
        if (document.visibilityState === 'visible' && this.wakeLockWanted) {
          void this.tryAcquireWakeLock();
        }
      };
      document.addEventListener('visibilitychange', this.visibilityHandler);
    }
  }

  releaseWakeLock(): void {
    this.wakeLockWanted = false;
    const lock = this.wakeLock;
    this.wakeLock = null;
    if (lock) {
      this.wakeLockState.emit(false);
      lock.release().catch(() => { /* ignore */ });
    }
  }

  private async tryAcquireWakeLock(): Promise<void> {
    if (typeof navigator === 'undefined' || !('wakeLock' in navigator)) return;
    if (this.wakeLock && !this.wakeLock.released) return; // already held
    try {
      const lock = await navigator.wakeLock.request('screen');
      // The browser fires 'release' if the OS revokes (tab hidden, low battery, etc.)
      lock.addEventListener('release', () => {
        if (this.wakeLock === lock) {
          this.wakeLock = null;
          this.wakeLockState.emit(false);
        }
      });
      this.wakeLock = lock;
      this.wakeLockState.emit(true);
    } catch {
      this.wakeLock = null;
      this.wakeLockState.emit(false);
    }
  }

  injectMotion(m: { x: number | null; y: number | null; z: number | null }): void {
    this.latestMotion = { gx: m.x, gy: m.y, gz: m.z };
    this.motion.emit({ ts: Date.now(), gx: m.x, gy: m.y, gz: m.z });
  }

  private onOrientation(e: DeviceOrientationEvent): void {
    this.orientation.emit({
      ts: Date.now(),
      alpha: e.alpha,
      beta: e.beta,
      gamma: e.gamma,
    });
  }

  private onMotion(e: DeviceMotionEvent): void {
    const a = e.acceleration ?? e.accelerationIncludingGravity;
    const gx = a?.x ?? null;
    const gy = a?.y ?? null;
    const gz = a?.z ?? null;
    this.latestMotion = { gx, gy, gz };
    // Emit on the high-frequency stream too so consumers that don't want to
    // wait for the next GPS tick (lateral-G pad, traction circle, etc.) can
    // subscribe directly and update at the device's native sample rate.
    this.motion.emit({ ts: Date.now(), gx, gy, gz });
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
