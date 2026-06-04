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

  /**
   * Snapshot the current trip WITHOUT unsubscribing — powers the drive-
   * recap flow where the user ends a drive but stays on the HUD page
   * to immediately start another. Returns a fresh TripRecord (with its
   * own samples array so the caller can mutate freely) and by default:
   *
   *   • persists the record to IndexedDB (best-effort, fire-and-forget
   *     so the caller doesn't wait on the write to render the recap),
   *   • zeros the live buffer + bumps `startTs` to now so the next
   *     drive starts cleanly from this moment.
   *
   * Pass `resetForNextDrive: false` to read mid-drive stats without
   * resetting (reserved for a future "live stats" panel). Pass
   * `persist: false` to skip the IndexedDB write entirely.
   */
  snapshot(
    opts: { persist?: boolean; resetForNextDrive?: boolean } = {},
  ): TripRecord {
    const persist = opts.persist ?? true;
    const resetForNextDrive = opts.resetForNextDrive ?? true;

    // Copy the buffer so the returned record's array is decoupled from
    // the live one — even if the caller mutates record.samples, the
    // recorder's own buffer is unaffected.
    const samples = this.buffer.slice();
    const startTs = this.startTs ?? Date.now();
    const endTs = samples.at(-1)?.ts ?? null;
    const trip: TripRecord = {
      id: uuid(),
      startTs,
      endTs,
      mode: this.mode,
      samples,
    };

    if (persist && samples.length > 0) {
      void db.trips.put(trip).catch((err) => {
        console.warn('[TripRecorder] snapshot persist failed', err);
      });
    }

    if (resetForNextDrive) {
      this.buffer = [];
      this.startTs = Date.now();
    }

    return trip;
  }
}
