/**
 * Client for the Road Intelligence Pipeline backend (partner project).
 *
 * Endpoint: GET {baseUrl}/routes/search?min_lat&max_lat&min_lon&max_lon
 * Returns:  { routes: [{ name, total_score, curve_score, elevation_score, geometry_wkt }] }
 *
 * The geometry comes back as WKT LINESTRING strings. This module parses them
 * to GeoJSON LineString features ready for Mapbox to render directly.
 */

export type RouteFeature = {
  name: string | null;
  total_score: number;
  curve_score: number;
  elevation_score: number;
  geometry_wkt: string;
};

export type Bbox = {
  min_lon: number;
  min_lat: number;
  max_lon: number;
  max_lat: number;
};

export type RouteProperties = {
  name: string;
  total_score: number;
  curve_score: number;
  elevation_score: number;
};

export type RouteFeatureCollection = GeoJSON.FeatureCollection<GeoJSON.LineString, RouteProperties>;

/**
 * Parse a WKT LINESTRING into an array of [lon, lat] pairs (Mapbox order).
 * Returns null if the string isn't a valid LINESTRING or any coord is NaN.
 *
 *   "LINESTRING(-118.41 34.12, -118.42 34.13)"
 *     → [[-118.41, 34.12], [-118.42, 34.13]]
 */
export function parseLineStringWkt(wkt: string): [number, number][] | null {
  const m = wkt.match(/^\s*LINESTRING\s*\(\s*(.+?)\s*\)\s*$/i);
  if (!m || !m[1]) return null;
  const coords: [number, number][] = [];
  for (const part of m[1].split(',')) {
    const [lon, lat] = part.trim().split(/\s+/).map(Number);
    if (lon === undefined || lat === undefined || Number.isNaN(lon) || Number.isNaN(lat)) {
      return null;
    }
    coords.push([lon, lat]);
  }
  return coords.length >= 2 ? coords : null;
}

export function routesToGeoJson(routes: RouteFeature[]): RouteFeatureCollection {
  const features: GeoJSON.Feature<GeoJSON.LineString, RouteProperties>[] = [];
  for (const r of routes) {
    const coords = parseLineStringWkt(r.geometry_wkt);
    if (!coords) continue;
    features.push({
      type: 'Feature',
      geometry: { type: 'LineString', coordinates: coords },
      properties: {
        name: r.name ?? 'Unnamed road',
        total_score: r.total_score,
        curve_score: r.curve_score,
        elevation_score: r.elevation_score,
      },
    });
  }
  return { type: 'FeatureCollection', features };
}

/** Result of a POST /routes/sync call. Discriminated union on `status`. */
export type SyncResult =
  | { status: 'ok'; synced: number; found: number; skipped_dupes?: number; took_ms?: number; reason?: string }
  | { status: 'skipped'; reason: string; existing?: number }
  | { status: 'error'; reason: string };

export type RoadIntelClient = {
  /** Fetch scored routes intersecting the bbox. Returns [] on any failure. */
  fetchInBbox: (bbox: Bbox, signal?: AbortSignal) => Promise<RouteFeature[]>;

  /**
   * Trigger an on-demand sync for the area around (centerLat, centerLon).
   * Heavy operation (10-90s server-side). Resolves with a SyncResult.
   * Never throws — network/server errors come back as `{ status: 'error' }`.
   */
  syncArea: (
    centerLat: number,
    centerLon: number,
    radiusM?: number,
    signal?: AbortSignal,
  ) => Promise<SyncResult>;
};

/**
 * Create a client bound to a base URL.
 *
 * The base URL should be the API root WITHOUT a trailing slash and WITHOUT
 * the /routes/search path — typically `http://localhost:8000/api/v1` in dev.
 */
export function createRoadIntelClient(baseUrl: string): RoadIntelClient {
  const root = baseUrl.replace(/\/$/, '');
  return {
    async fetchInBbox(bbox, signal) {
      try {
        const url = new URL(`${root}/routes/search`);
        url.searchParams.set('min_lat', String(bbox.min_lat));
        url.searchParams.set('max_lat', String(bbox.max_lat));
        url.searchParams.set('min_lon', String(bbox.min_lon));
        url.searchParams.set('max_lon', String(bbox.max_lon));
        const res = await fetch(url, { signal: signal ?? null });
        if (!res.ok) return [];
        const json = (await res.json()) as { routes?: RouteFeature[] };
        return json.routes ?? [];
      } catch {
        // Network error / CORS / aborted — fail silent so the map keeps working.
        return [];
      }
    },

    async syncArea(centerLat, centerLon, radiusM = 3000, signal) {
      try {
        const url = new URL(`${root}/routes/sync`);
        url.searchParams.set('center_lat', String(centerLat));
        url.searchParams.set('center_lon', String(centerLon));
        url.searchParams.set('radius_m', String(radiusM));
        const res = await fetch(url, { method: 'POST', signal: signal ?? null });
        if (!res.ok) {
          return { status: 'error', reason: `HTTP ${res.status}` };
        }
        return (await res.json()) as SyncResult;
      } catch (e) {
        const reason = e instanceof Error ? e.message : 'network';
        return { status: 'error', reason };
      }
    },
  };
}
