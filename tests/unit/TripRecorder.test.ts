import { describe, expect, it, beforeEach } from 'vitest';
import 'fake-indexeddb/auto';
import { TripRecorder } from '@/services/TripRecorder';
import { db, type TripSample } from '@/db/schema';
import { createObservable } from '@/lib/observable';

function sample(over: Partial<TripSample> = {}): TripSample {
  return {
    ts: 1, lat: 0, lon: 0, accuracy: 1,
    speedMps: null, headingDeg: null, altitudeM: null,
    gx: null, gy: null, gz: null,
    ...over,
  };
}

describe('TripRecorder', () => {
  beforeEach(async () => {
    await db.trips.clear();
  });

  it('persists samples on stop()', async () => {
    const stream = createObservable<TripSample>();
    const rec = new TripRecorder(stream, 'basic');
    rec.start();
    stream.emit(sample({ ts: 100 }));
    stream.emit(sample({ ts: 200 }));
    const trip = await rec.stop();
    expect(trip.samples).toHaveLength(2);
    const stored = await db.trips.get(trip.id);
    expect(stored?.samples).toHaveLength(2);
    expect(stored?.endTs).toBe(200);
  });

  it('does not record when not started', async () => {
    const stream = createObservable<TripSample>();
    const _rec = new TripRecorder(stream, 'basic');
    stream.emit(sample());
    expect(await db.trips.toArray()).toHaveLength(0);
  });

  it('returns null trip when stopped without samples', async () => {
    const stream = createObservable<TripSample>();
    const rec = new TripRecorder(stream, 'basic');
    rec.start();
    const trip = await rec.stop();
    expect(trip.samples).toHaveLength(0);
    const stored = await db.trips.get(trip.id);
    expect(stored).toBeUndefined();
  });
});
