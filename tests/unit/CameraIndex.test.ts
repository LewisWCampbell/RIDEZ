import { describe, expect, it } from 'vitest';
import { CameraIndex } from '@/services/CameraIndex';
import type { CameraRecord } from '@/db/schema';

const cams: CameraRecord[] = [
  { id: 'a', lat: 40.7128, lon: -74.0060, type: 'red_light' }, // NYC
  { id: 'b', lat: 40.7589, lon: -73.9851, type: 'speed' },     // Times Sq
  { id: 'c', lat: 34.0522, lon: -118.2437, type: 'speed' },    // LA
];

describe('CameraIndex', () => {
  it('returns cameras within radius', () => {
    const idx = new CameraIndex(cams);
    const hits = idx.queryWithinMeters(40.7128, -74.0060, 6_000);
    const ids = hits.map((c) => c.id).sort();
    expect(ids).toEqual(['a', 'b']);
  });

  it('returns empty when nothing in range', () => {
    const idx = new CameraIndex(cams);
    expect(idx.queryWithinMeters(0, 0, 1_000)).toEqual([]);
  });

  it('queryAhead filters by forward cone', () => {
    const idx = new CameraIndex(cams);
    // Heading north from south of NYC: NYC cameras are ahead.
    const ahead = idx.queryAhead({ lat: 40.6, lon: -74.0060, headingDeg: 0 }, 50_000, 30);
    expect(ahead.map((c) => c.id).sort()).toEqual(['a', 'b']);
    // Heading south from same point: NYC cameras are behind.
    const behind = idx.queryAhead({ lat: 40.6, lon: -74.0060, headingDeg: 180 }, 50_000, 30);
    expect(behind).toEqual([]);
  });
});
