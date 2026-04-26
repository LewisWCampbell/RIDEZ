import { createObservable, type Observable } from '@/lib/observable';

export type TelemetrySample = {
  ts: number;
  lat: number; lon: number; accuracy: number;
  speedMps: number | null;
  headingDeg: number | null;
  altitudeM: number | null;
  gx: number | null; gy: number | null; gz: number | null;
};

export class SensorService {
  readonly telemetry: Observable<TelemetrySample> = createObservable<TelemetrySample>();
  private watchId: number | null = null;
  private latestMotion: { gx: number | null; gy: number | null; gz: number | null } = {
    gx: null, gy: null, gz: null,
  };

  start(): void {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return;
    if (this.watchId !== null) return;
    this.watchId = navigator.geolocation.watchPosition(
      (pos) => this.onGeolocation(pos),
      () => { /* permission denied or error: silently keep trying via OS */ },
      { enableHighAccuracy: true, maximumAge: 1000, timeout: 10_000 },
    );
  }

  stop(): void {
    if (this.watchId !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(this.watchId);
      this.watchId = null;
    }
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
