import { describe, expect, it, vi } from 'vitest';
import {
  parseLineStringWkt,
  routesToGeoJson,
  createRoadIntelClient,
  fmtScore,
  type RouteFeature,
} from '@/services/RoadIntelService';

describe('fmtScore', () => {
  it('divides 0-100 internal scale by 10 and formats to one decimal', () => {
    expect(fmtScore(85)).toBe('8.5');
    expect(fmtScore(92.4)).toBe('9.2');
    expect(fmtScore(100)).toBe('10.0');
    expect(fmtScore(0)).toBe('0.0');
  });

  it('coerces null / undefined / NaN to a clean "0.0"', () => {
    expect(fmtScore(null)).toBe('0.0');
    expect(fmtScore(undefined)).toBe('0.0');
    expect(fmtScore(Number.NaN)).toBe('0.0');
    expect(fmtScore(Number.POSITIVE_INFINITY)).toBe('0.0');
  });
});

describe('parseLineStringWkt', () => {
  it('parses a basic LINESTRING into [lon, lat] pairs', () => {
    const out = parseLineStringWkt('LINESTRING(-118.41 34.12, -118.42 34.13)');
    expect(out).toEqual([
      [-118.41, 34.12],
      [-118.42, 34.13],
    ]);
  });

  it('tolerates extra whitespace inside and around', () => {
    const out = parseLineStringWkt('  LINESTRING (  -118.41   34.12 ,  -118.42 34.13 )  ');
    expect(out).toEqual([
      [-118.41, 34.12],
      [-118.42, 34.13],
    ]);
  });

  it('returns null for non-LINESTRING input', () => {
    expect(parseLineStringWkt('POINT(-118 34)')).toBeNull();
    expect(parseLineStringWkt('not wkt at all')).toBeNull();
  });

  it('returns null when a coord is non-numeric', () => {
    expect(parseLineStringWkt('LINESTRING(-118.41 34.12, abc def)')).toBeNull();
  });

  it('returns null for a LINESTRING with fewer than 2 coords', () => {
    expect(parseLineStringWkt('LINESTRING(-118.41 34.12)')).toBeNull();
  });
});

describe('routesToGeoJson', () => {
  it('builds a FeatureCollection from valid routes', () => {
    const routes: RouteFeature[] = [
      {
        name: 'Mulholland Drive',
        total_score: 88.5,
        curve_score: 92.1,
        elevation_score: 80.3,
        geometry_wkt: 'LINESTRING(-118.41 34.12, -118.42 34.13)',
      },
    ];
    const fc = routesToGeoJson(routes);
    expect(fc.type).toBe('FeatureCollection');
    expect(fc.features).toHaveLength(1);
    expect(fc.features[0]?.properties.name).toBe('Mulholland Drive');
    expect(fc.features[0]?.properties.total_score).toBe(88.5);
    expect(fc.features[0]?.geometry.coordinates).toEqual([
      [-118.41, 34.12],
      [-118.42, 34.13],
    ]);
  });

  it('skips routes with invalid geometry rather than throwing', () => {
    const routes: RouteFeature[] = [
      {
        name: 'good',
        total_score: 85,
        curve_score: 80,
        elevation_score: 70,
        geometry_wkt: 'LINESTRING(-118 34, -118.1 34.1)',
      },
      {
        name: 'bad',
        total_score: 90,
        curve_score: 85,
        elevation_score: 75,
        geometry_wkt: 'POINT(-118 34)',
      },
    ];
    const fc = routesToGeoJson(routes);
    expect(fc.features).toHaveLength(1);
    expect(fc.features[0]?.properties.name).toBe('good');
  });

  it('falls back to "Unnamed road" when name is null', () => {
    const fc = routesToGeoJson([
      {
        name: null,
        total_score: 75,
        curve_score: 70,
        elevation_score: 60,
        geometry_wkt: 'LINESTRING(0 0, 1 1)',
      },
    ]);
    expect(fc.features[0]?.properties.name).toBe('Unnamed road');
  });
});

/**
 * createRoadIntelClient now fires a cold-start heartbeat ping to the
 * FastAPI server root the moment the client is created. That counts
 * as the first fetch call in every test, so test assertions on a
 * spied fetch need to filter for the URL they care about rather
 * than assuming `calls[0]` is theirs.
 */
function findFetchCall(fetchSpy: ReturnType<typeof vi.fn>, urlSubstring: string): string | null {
  for (const call of fetchSpy.mock.calls) {
    const url = String(call[0]);
    if (url.includes(urlSubstring)) return url;
  }
  return null;
}

describe('createRoadIntelClient', () => {
  it('builds the search URL with all four bbox params', async () => {
    const fetchSpy = vi.fn<typeof fetch>(async () =>
      new Response(JSON.stringify({ routes: [] }), { status: 200 }),
    );
    vi.stubGlobal('fetch', fetchSpy);

    const client = createRoadIntelClient('http://localhost:8000/api/v1');
    await client.fetchInBbox({
      min_lon: -118.5,
      min_lat: 34.0,
      max_lon: -118.2,
      max_lat: 34.2,
    });

    const calledUrl = findFetchCall(fetchSpy, '/routes/search');
    expect(calledUrl).not.toBeNull();
    expect(calledUrl).toContain('http://localhost:8000/api/v1/routes/search');
    expect(calledUrl).toContain('min_lat=34');
    expect(calledUrl).toContain('max_lat=34.2');
    expect(calledUrl).toContain('min_lon=-118.5');
    expect(calledUrl).toContain('max_lon=-118.2');

    vi.unstubAllGlobals();
  });

  it('returns [] on non-ok response (does not throw)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('nope', { status: 500 })),
    );
    const client = createRoadIntelClient('http://localhost:8000/api/v1');
    const out = await client.fetchInBbox({ min_lon: 0, min_lat: 0, max_lon: 1, max_lat: 1 });
    expect(out).toEqual([]);
    vi.unstubAllGlobals();
  });

  it('returns [] when the network throws (e.g. CORS or aborted)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('CORS blocked');
      }),
    );
    const client = createRoadIntelClient('http://localhost:8000/api/v1');
    const out = await client.fetchInBbox({ min_lon: 0, min_lat: 0, max_lon: 1, max_lat: 1 });
    expect(out).toEqual([]);
    vi.unstubAllGlobals();
  });

  it('funFinder returns features + source from a live response', async () => {
    const fetchSpy = vi.fn<typeof fetch>(async () =>
      new Response(
        JSON.stringify({
          source: 'live',
          roads: [
            {
              name: 'Mulholland Drive',
              total_score: 8.5,
              scores: { curvature: 9.0, elevation: 7.5 },
              geometries_wkt: ['LINESTRING(-118.41 34.12, -118.42 34.13)'],
            },
          ],
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal('fetch', fetchSpy);
    const client = createRoadIntelClient('http://localhost:8000/api/v1');
    const result = await client.funFinder(34.12, -118.41, 3000);
    expect(result).not.toBeNull();
    expect(result?.source).toBe('live');
    expect(result?.features).toHaveLength(1);
    // 0-10 scale from backend → 0-100 internal
    expect(result?.features[0]?.total_score).toBeCloseTo(85);
    vi.unstubAllGlobals();
  });

  it('funFinder marks results as cached when the backend served from DB fallback', async () => {
    const fetchSpy = vi.fn<typeof fetch>(async () =>
      new Response(
        JSON.stringify({
          source: 'cache',
          roads: [
            {
              name: 'PCH',
              total_score: 7.2,
              scores: { curvature: 7.5, elevation: 6.0 },
              geometries_wkt: ['LINESTRING(-118.7 34.0, -118.8 34.05)'],
            },
          ],
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal('fetch', fetchSpy);
    // Different coords from the prior test so we don't hit the
    // module-scope funFinderCache. (Quantised at 3 decimals.)
    const client = createRoadIntelClient('http://localhost:8000/api/v1');
    const result = await client.funFinder(34.05, -118.7, 3000);
    expect(result?.source).toBe('cache');
    expect(result?.features).toHaveLength(1);
    vi.unstubAllGlobals();
  });

  it('funFinder returns null on a 503 (live failed AND cache empty)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({ detail: 'Live scan failed and no cached results' }),
          { status: 503 },
        ),
      ),
    );
    const client = createRoadIntelClient('http://localhost:8000/api/v1');
    // Use yet another distinct coord pair to dodge the in-memory cache.
    const result = await client.funFinder(40.0, -100.0, 3000);
    expect(result).toBeNull();
    vi.unstubAllGlobals();
  });

  it('strips trailing slash on baseUrl', async () => {
    const fetchSpy = vi.fn<typeof fetch>(async () =>
      new Response(JSON.stringify({ routes: [] }), { status: 200 }),
    );
    vi.stubGlobal('fetch', fetchSpy);

    const client = createRoadIntelClient('http://localhost:8000/api/v1/');
    await client.fetchInBbox({ min_lon: 0, min_lat: 0, max_lon: 1, max_lat: 1 });

    const calledUrl = findFetchCall(fetchSpy, '/routes/search');
    expect(calledUrl).not.toBeNull();
    expect(calledUrl).toContain('/api/v1/routes/search');
    expect(calledUrl).not.toContain('//routes/search');

    vi.unstubAllGlobals();
  });
});
