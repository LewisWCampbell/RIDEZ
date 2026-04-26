export type FlowSegment = {
  currentSpeed: number;
  freeFlowSpeed: number;
  lat: number;
  lon: number;
};

type Fetcher = typeof fetch;

export class TrafficService {
  private lastCallTs = 0;
  private cached: FlowSegment | null = null;

  constructor(
    private apiKey: string,
    private fetcher: Fetcher = fetch,
    private opts: { minIntervalMs?: number } = {},
  ) {}

  async getFlow(lat: number, lon: number): Promise<FlowSegment | null> {
    const minInterval = this.opts.minIntervalMs ?? 60_000;
    if (Date.now() - this.lastCallTs < minInterval && this.cached) return this.cached;
    this.lastCallTs = Date.now();
    const url = `https://api.tomtom.com/traffic/services/4/flowSegmentData/relative0/10/json?point=${lat},${lon}&key=${this.apiKey}`;
    try {
      const res = await this.fetcher(url);
      if (!res.ok) return null;
      const json = (await res.json()) as {
        flowSegmentData?: {
          currentSpeed: number;
          freeFlowSpeed: number;
          coordinates: { coordinate: { latitude: number; longitude: number }[] };
        };
      };
      const fs = json.flowSegmentData;
      if (!fs) return null;
      const c = fs.coordinates.coordinate[0] ?? { latitude: lat, longitude: lon };
      this.cached = {
        currentSpeed: fs.currentSpeed,
        freeFlowSpeed: fs.freeFlowSpeed,
        lat: c.latitude,
        lon: c.longitude,
      };
      return this.cached;
    } catch {
      return null;
    }
  }
}
