import { describe, expect, it, vi } from 'vitest';
import { TrafficService } from '@/services/TrafficService';

const fakeJson = {
  flowSegmentData: { currentSpeed: 30, freeFlowSpeed: 60, coordinates: { coordinate: [{ latitude: 40.7, longitude: -74.0 }] } },
};

describe('TrafficService', () => {
  it('fetches and returns flow data', async () => {
    const fetcher = vi.fn(async () => ({
      ok: true,
      async json() { return fakeJson; },
    } as Response));
    const svc = new TrafficService('KEY', fetcher);
    const flow = await svc.getFlow(40.7, -74.0);
    expect(flow?.currentSpeed).toBe(30);
    expect(flow?.freeFlowSpeed).toBe(60);
  });

  it('returns null on non-ok response', async () => {
    const fetcher = vi.fn(async () => ({ ok: false } as Response));
    const svc = new TrafficService('KEY', fetcher);
    const flow = await svc.getFlow(0, 0);
    expect(flow).toBeNull();
  });

  it('debounces repeated calls within window', async () => {
    const fetcher = vi.fn(async () => ({
      ok: true,
      async json() { return fakeJson; },
    } as Response));
    const svc = new TrafficService('KEY', fetcher, { minIntervalMs: 60_000 });
    await svc.getFlow(40.7, -74.0);
    await svc.getFlow(40.7, -74.0);
    expect(fetcher).toHaveBeenCalledOnce();
  });
});
