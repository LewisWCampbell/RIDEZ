import { db, type TripRecord, type TripSample } from '@/db/schema';
import type { Observable } from '@/lib/observable';

function uuid(): string {
  return crypto.randomUUID();
}

export class TripRecorder {
  private buffer: TripSample[] = [];
  private startTs: number | null = null;
  private unsubscribe: (() => void) | null = null;

  constructor(private stream: Observable<TripSample>, private mode: TripRecord['mode']) {}

  start(): void {
    this.buffer = [];
    this.startTs = Date.now();
    this.unsubscribe = this.stream.subscribe((s) => this.buffer.push(s));
  }

  async stop(): Promise<TripRecord> {
    if (this.unsubscribe) { this.unsubscribe(); this.unsubscribe = null; }
    const samples = this.buffer;
    const startTs = this.startTs ?? Date.now();
    const endTs = samples.at(-1)?.ts ?? null;
    const trip: TripRecord = {
      id: uuid(),
      startTs,
      endTs,
      mode: this.mode,
      samples,
    };
    if (samples.length > 0) await db.trips.put(trip);
    this.buffer = [];
    this.startTs = null;
    return trip;
  }
}
