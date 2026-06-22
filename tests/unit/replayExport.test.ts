import { describe, expect, it } from 'vitest';
import { exportReplayClip, pickClipMime } from '@/services/replay/exportClip';
import { buildTimeline } from '@/services/replay/timeline';
import type { TripSample } from '@/db/schema';
import type { RecapStats } from '@/components/DriveRecap/stats';

/**
 * jsdom doesn't implement MediaRecorder / canvas.captureStream, so these
 * tests verify the graceful-degradation contract: when recording isn't
 * possible, the exporter returns null and the recap falls back to the
 * static PNG card. (The happy path is exercised manually in a browser —
 * canvas video capture can't run headless.)
 */
function samples(n: number): TripSample[] {
  return Array.from({ length: n }, (_, i) => ({
    ts: i * 1000,
    lat: 0,
    lon: i,
    accuracy: 5,
    speedMps: 10,
    headingDeg: 90,
    altitudeM: null,
    gx: 0,
    gy: 0,
    gz: null,
  }));
}

const FAKE_STATS = {
  distanceMeters: 1000,
  topSpeedMps: 20,
  peakGMagnitude: 0.5,
  avgScore: 70,
} as unknown as RecapStats;

describe('pickClipMime', () => {
  it('returns null when MediaRecorder is unavailable (headless/jsdom)', () => {
    expect(pickClipMime()).toBeNull();
  });
});

describe('exportReplayClip', () => {
  it('returns null when recording is unsupported', async () => {
    const timeline = buildTimeline(samples(5))!;
    const result = await exportReplayClip({
      timeline,
      stats: FAKE_STATS,
      theme: 'dark',
      unitSystem: 'imperial',
    });
    expect(result).toBeNull();
  });
});
