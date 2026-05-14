/**
 * Client for the Road Intelligence Pipeline backend (partner project).
 *
 * Endpoint: GET {baseUrl}/routes/search?min_lat&max_lat&min_lon&max_lon
 * Returns:  { routes: [{ name, total_score, curve_score, elevation_score, geometry_wkt }] }
 *
 * The geometry comes back as WKT LINESTRING strings. This module parses them
 * to GeoJSON LineString features ready for Mapbox to render directly.
 */

import { isLegendaryRoadName } from '@/data/legendaryRoads';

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
  /**
   * True when the road's name matches one of the curated
   * "Legendary California Roads" patterns (see
   * data/legendaryRoads.ts). MapCanvas uses this flag in a
   * Mapbox `filter` expression to paint a distinctive gold halo
   * behind these roads on top of the regular score-coloured line,
   * so the user can spot Mulholland / PCH / Angeles Crest / etc.
   * at a glance among the rest of the scan's results.
   */
  is_legendary: boolean;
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

/**
 * Display-formatter for a road's score.
 *
 * Internally we store + compare scores on a 0-100 scale (matches
 * the DB column the partner's `/routes/search` queries and lines
 * up cleanly with the colour-gradient stops in MapCanvas's paint
 * expressions). But users read fun-road ratings out of 10 — the
 * same scale as IMDb / Rotten Tomatoes / etc., which is what
 * everyone's mental model defaults to.
 *
 * Always returns a one-decimal-place string so the rating reads
 * as a real measurement (`8.5`), not a rounded integer (`85`) or
 * a confusing percentage. Use this at every UI site where a
 * score lands in front of a user.
 */
export function fmtScore(score: number | null | undefined): string {
  const n = Number(score ?? 0);
  if (!Number.isFinite(n)) return '0.0';
  return (n / 10).toFixed(1);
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
        // Tagged at the data boundary so Mapbox's `filter` expression
        // on the legendary-halo layer can pick out these features
        // declaratively (no JS-side splitting of features needed).
        is_legendary: isLegendaryRoadName(r.name),
      },
    });
  }
  return { type: 'FeatureCollection', features };
}

/**
 * Where a fun-finder response came from.
 *   - 'live':  fresh osmnx/Overpass pull (the happy path).
 *   - 'cache': DB fallback because the live pull failed or was empty
 *              for this area. Scores may be hours/days stale but the
 *              user gets *something* instead of "SCAN FAILED".
 */
export type FunFinderSource = 'live' | 'cache';

export type FunFinderResult = {
  features: RouteFeature[];
  source: FunFinderSource;
};

/** Result of a POST /routes/sync call. Discriminated union on `status`. */
export type SyncResult =
  | {
      status: 'ok';
      synced: number;
      found: number;
      /** Whether the backend served from live OSM or its DB cache. */
      source?: FunFinderSource;
      skipped_dupes?: number;
      took_ms?: number;
      reason?: string;
    }
  | { status: 'skipped'; reason: string; existing?: number }
  | { status: 'error'; reason: string };

export type RoadIntelClient = {
  /** Fetch scored routes intersecting the bbox. Returns [] on any failure. */
  fetchInBbox: (bbox: Bbox, signal?: AbortSignal) => Promise<RouteFeature[]>;

  /**
   * Discovery search — find scored routes anywhere in the DB by name
   * (case-insensitive substring). Powers the search bar so a driver
   * can fly the map to a road that isn't currently in view. Returns
   * [] on any failure.
   */
  searchByName: (
    query: string,
    limit?: number,
    signal?: AbortSignal,
  ) => Promise<RouteFeature[]>;

  /**
   * Live "find fun roads around me" — calls GET /routes/fun-finder, which
   * pulls fresh OSM data, scores it on five features (curvature, elevation,
   * traffic, road quality, continuity), and returns the merged result.
   * The backend now ALSO writes successful results to its road_segments
   * DB so subsequent calls in the same area can fall back to a cached
   * snapshot when the live pull dies — that's what the `source` field
   * communicates.
   *
   * Scores are normalised to a 0-100 scale before being returned (the
   * upstream service emits 0-10) so they're directly comparable to
   * /routes/search results and feed the same color expression.
   *
   * Return values:
   *   - `{ features, source }` on success. `source: 'live'` means a
   *     fresh osmnx pull; `source: 'cache'` means the backend served
   *     from its DB fallback because the live pull failed or was
   *     empty. Either way the features are renderable; the caller
   *     just may want to surface "CACHED RESULTS" to the user.
   *   - `null` on a hard failure (HTTP non-2xx including the 503 the
   *     backend now raises when *both* live and cache miss, or a
   *     network error / fetch abort). Callers should treat this as
   *     "fetch broke" — not "no roads in this area".
   *
   * `limit` defaults to 20 — the backend supports up to 200 but the
   * UI is built around a top-20 list. Server-side cap keeps the
   * response payload tight.
   */
  funFinder: (
    centerLat: number,
    centerLon: number,
    radiusM?: number,
    limit?: number,
    signal?: AbortSignal,
  ) => Promise<FunFinderResult | null>;

  /**
   * @deprecated The new backend dropped POST /routes/sync. Kept here only
   * so older callers don't break at compile time — it now just calls
   * funFinder internally and reports the road count as `synced`. Network
   * errors still come back as `{ status: 'error' }`.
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
/**
 * Forward an abort from EITHER input AbortSignal to a new one. Browsers
 * are starting to ship AbortSignal.any() but support is uneven, so we
 * do the manual plumbing here.
 */
function mergeSignals(a: AbortSignal, b: AbortSignal): AbortSignal {
  const ctl = new AbortController();
  const onA = (): void => ctl.abort(a.reason);
  const onB = (): void => ctl.abort(b.reason);
  if (a.aborted) ctl.abort(a.reason);
  else a.addEventListener('abort', onA, { once: true });
  if (b.aborted) ctl.abort(b.reason);
  else b.addEventListener('abort', onB, { once: true });
  return ctl.signal;
}

/**
 * Session-scoped fun-finder cache. Keyed by quantised lat/lon
 * (3 decimals ≈ 110-m grid) + exact radius + limit, so a re-scan
 * of the same area within the TTL is instant rather than burning
 * another 5-15 s waiting on Overpass.
 *
 * Cache only holds SUCCESSFUL responses (live OR backend-cache).
 * Failures aren't worth caching since the user is likely to want
 * a fresh attempt; the `source` is carried through so the picker
 * can still flag a result as cached even when re-served from this
 * in-memory layer.
 */
const FUN_FINDER_TTL_MS = 5 * 60 * 1000; // 5 minutes
const funFinderCache = new Map<
  string,
  { expiry: number; features: RouteFeature[]; source: FunFinderSource }
>();
function funFinderCacheKey(
  lat: number,
  lon: number,
  radiusM: number,
  limit: number,
): string {
  // Quantise coords to ~110 m so nearby scans share a key.
  const qLat = lat.toFixed(3);
  const qLon = lon.toFixed(3);
  return `${qLat},${qLon},${radiusM},${limit}`;
}

/**
 * Best-effort heartbeat ping to the FastAPI server root.
 *
 * Railway's container can sleep after idle periods (a few minutes on
 * the Hobby plan). The cold-start penalty when the next user-initiated
 * scan wakes it is 10–30 s of Python/osmnx re-import time *on top of*
 * the real Overpass call — which sometimes pushes the round-trip
 * past the client timeout and gets reported as "scan failed". Pinging
 * the / endpoint when the client is created bypasses that: by the
 * time the user actually taps SCAN, the worker is already warm.
 *
 * Fire-and-forget. We don't care about the response or any error;
 * the side effect of waking the container is the entire goal.
 */
function warmupBackend(baseUrl: string): void {
  // Strip /api/v1 suffix so we hit the FastAPI root (`/`) which returns
  // a tiny JSON instantly. If the URL has no /api/vN segment, fall
  // back to pinging the base URL itself — still wakes the container.
  const root = baseUrl.replace(/\/$/, '');
  const serverRoot = root.replace(/\/api\/v\d+$/, '') || root;
  try {
    void fetch(`${serverRoot}/`, { method: 'GET' }).catch(() => {});
  } catch {
    // Synchronous fetch construction failures (malformed URL etc.)
    // also silently swallowed — this is purely opportunistic.
  }
}

/**
 * Schedule a recurring warmup ping every `PERIODIC_WARMUP_MS` so
 * Railway's container can't drift into a cold-start state while
 * the app is open. Combined with the one-shot warmup fired from
 * createRoadIntelClient at mount time, this means the user almost
 * never hits a sleeping container — and therefore almost never
 * pays the 10–30 s cold-start tax that previously got reported as
 * "scans fail randomly" / "scan here isn't working consistently".
 *
 * Three minutes is shorter than Railway's typical idle-sleep window
 * (~5 min on the Hobby plan) but long enough that we're not
 * hammering the backend with traffic when the user is parked on a
 * scored-road list and not scanning.
 *
 * Also re-warms whenever the tab becomes visible — useful for the
 * "user backgrounded the PWA for an hour, comes back, taps SCAN"
 * case, where the periodic interval would have been throttled while
 * the tab was hidden so the container may have slept anyway.
 *
 * Module-scoped so multiple createRoadIntelClient calls (e.g. HMR
 * re-mounts in dev) share one interval instead of stacking them.
 */
const PERIODIC_WARMUP_MS = 3 * 60 * 1000;
let periodicWarmupHandle: number | null = null;
function setupPeriodicWarmup(baseUrl: string): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (periodicWarmupHandle !== null) return; // already running

  periodicWarmupHandle = window.setInterval(() => {
    // Skip pinging while the tab is hidden — the browser throttles
    // setInterval to once-per-minute in background anyway, and there's
    // no point keeping the backend warm for a user who isn't there.
    // The visibilitychange listener below catches the wake-up case.
    if (document.hidden) return;
    warmupBackend(baseUrl);
  }, PERIODIC_WARMUP_MS);

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) warmupBackend(baseUrl);
  });
}

export function createRoadIntelClient(baseUrl: string): RoadIntelClient {
  const root = baseUrl.replace(/\/$/, '');
  // Kick off the cold-start heartbeat the moment the client is born,
  // then keep it warm via the periodic ping below.
  warmupBackend(baseUrl);
  setupPeriodicWarmup(baseUrl);
  return {
    async fetchInBbox(bbox, signal) {
      const url = new URL(`${root}/routes/search`);
      url.searchParams.set('min_lat', String(bbox.min_lat));
      url.searchParams.set('max_lat', String(bbox.max_lat));
      url.searchParams.set('min_lon', String(bbox.min_lon));
      url.searchParams.set('max_lon', String(bbox.max_lon));
      const urlStr = url.toString();
      try {
        const res = await fetch(url, { signal: signal ?? null });
        if (!res.ok) {
          console.warn(
            `[RoadIntel] /routes/search ${res.status} ${res.statusText} — ${urlStr}`,
          );
          return [];
        }
        const json = (await res.json()) as { routes?: RouteFeature[] };
        return json.routes ?? [];
      } catch (e) {
        // Network error / CORS / aborted — log so a real failure isn't
        // silent, but still resolve with [] so the map keeps working.
        if ((e as Error)?.name !== 'AbortError') {
          console.error(`[RoadIntel] /routes/search fetch failed — ${urlStr}`, e);
        }
        return [];
      }
    },

    async searchByName(query, limit = 20, signal) {
      const url = new URL(`${root}/routes/by-name`);
      url.searchParams.set('q', query);
      // Same int-requirement defense as funFinder — by-name's
      // `limit` is declared `int` on the backend.
      url.searchParams.set('limit', String(Math.round(limit)));
      const urlStr = url.toString();
      try {
        const res = await fetch(url, { signal: signal ?? null });
        if (!res.ok) {
          console.warn(
            `[RoadIntel] /routes/by-name ${res.status} ${res.statusText} — ${urlStr}`,
          );
          return [];
        }
        const json = (await res.json()) as { routes?: RouteFeature[] };
        return json.routes ?? [];
      } catch (e) {
        if ((e as Error)?.name !== 'AbortError') {
          console.error(
            `[RoadIntel] /routes/by-name fetch failed — ${urlStr}`,
            e,
          );
        }
        return [];
      }
    },

    async funFinder(centerLat, centerLon, radiusM = 5000, limit = 20, signal) {
      // ── Cache hit short-circuit ──────────────────────────────────
      // A re-scan of the same area within the TTL skips the network
      // entirely. Quantised 3-decimal coords mean ≤ ~110-m drift
      // still hits the same key, which matches the user's intuition
      // ("I just scanned here").
      const cacheKey = funFinderCacheKey(centerLat, centerLon, radiusM, limit);
      const cached = funFinderCache.get(cacheKey);
      if (cached && cached.expiry > Date.now()) {
        console.info(
          `[RoadIntel] fun-finder CACHE HIT → ${cached.features.length} feature(s) ` +
            `(source=${cached.source}, ` +
            `age ${Math.round((FUN_FINDER_TTL_MS - (cached.expiry - Date.now())) / 1000)}s)`,
        );
        return { features: cached.features, source: cached.source };
      }
      // Expired entry — drop it so the Map doesn't grow without bound.
      if (cached) funFinderCache.delete(cacheKey);

      // Backend declares `radius_m: int` and `limit: int` (FastAPI /
      // pydantic), so a float in the query string returns 422
      // Unprocessable Content before any of our mirror-rotation /
      // DB-cache / retry plumbing gets a chance to run. The scan
      // picker's slider produces a float `radiusM` (pixels × m/px
      // from the drag distance), so we round at this boundary
      // rather than letting fractional metres of "radius" leak
      // through and tank every scan with a 422. lat / lon stay as
      // floats — those query params are declared `float` in
      // routes.py and DO want precision. */
      const url = new URL(`${root}/routes/fun-finder`);
      url.searchParams.set('lat', String(centerLat));
      url.searchParams.set('lon', String(centerLon));
      url.searchParams.set('radius_m', String(Math.round(radiusM)));
      url.searchParams.set('limit', String(Math.round(limit)));
      const urlStr = url.toString();

      // ── Retry policy ────────────────────────────────────────────
      //
      // Failed requests are very often transient — a packet loss on
      // mobile, a Railway 502 from a worker juggling concurrent
      // scans, a brief Overpass hiccup. We retry once with a small
      // backoff so the user doesn't see "SCAN FAILED" for a problem
      // that would have cleared on the second try.
      //
      // Per-attempt timeout was bumped 55 s → 90 s to accommodate
      // the backend's new two-pass Overpass retry (see
      // information-systems-final-project/road-intelligence-pipeline/
      // src/road_intel/ingest/osm_pull.py). The backend now does:
      //   pass-1 through 4 mirrors × 8 s = 32 s
      //   + 2 s backoff
      //   + pass-2 through 4 mirrors × 8 s = 32 s
      //   + ~5-10 s scoring / DB write
      //   ≈ 75 s end-to-end worst case
      // With the prior 55 s timeout the frontend would have aborted
      // mid-pass-2, throwing away the very retry that was about to
      // succeed. 90 s gives ~15 s safety margin.
      //
      // The trade-off: worst-case wait is now 2 × 90 s + 800 ms =
      // ~3 min. That's long, but cancel-able (the ✕ button on the
      // ScanPicker aborts the in-flight request via the signal we
      // thread through here), and it converts a large chunk of
      // previously-failed scans into successes when Overpass is
      // briefly thrashing.
      //
      // The vast majority of scans complete on mirror 1, pass 1 in
      // 5-8 s — this timeout only matters when EVERY mirror is
      // unhappy on the first pass.
      //
      // NOT retried:
      //   - 4xx (semantic failure — retry won't help)
      //   - 503 (live + cache both miss — retry won't help)
      //   - User-initiated abort (cancel button, navigation away)
      //   - Our own client timeout (already waited 90 s; retrying
      //     with the same budget is pointless)
      //
      // Retried:
      //   - 502 / 504 (transient gateway / edge errors)
      //   - Generic fetch error (TypeError "Failed to fetch", DNS,
      //     packet loss, CORS preflight glitch)
      const ATTEMPT_TIMEOUT_MS = 90_000;
      const MAX_ATTEMPTS = 2;
      const RETRY_BACKOFF_MS = 800;

      for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      const timeoutCtl = new AbortController();
      const timeoutId = setTimeout(() => timeoutCtl.abort(), ATTEMPT_TIMEOUT_MS);
      const combined =
        signal?.aborted === true
          ? timeoutCtl.signal // caller already cancelled
          : signal
            ? mergeSignals(signal, timeoutCtl.signal)
            : timeoutCtl.signal;
      try {
        const res = await fetch(url, { signal: combined });
        if (!res.ok) {
          // 502 / 504 = transient gateway/edge errors — retry.
          // Anything else (4xx, 503-cache-miss, 5xx other) is
          // semantic and won't benefit from a retry.
          const retriable = res.status === 502 || res.status === 504;
          if (retriable && attempt < MAX_ATTEMPTS) {
            console.warn(
              `[RoadIntel] fun-finder ${res.status} on attempt ${attempt}, ` +
                `retrying after ${RETRY_BACKOFF_MS}ms…`,
            );
            await new Promise((r) => setTimeout(r, RETRY_BACKOFF_MS));
            continue;
          }
          console.warn(
            `[RoadIntel] fun-finder ${res.status} ${res.statusText} ` +
              `— giving up after ${attempt} attempt(s) — ${urlStr}`,
          );
          return null;
        }
        const json = (await res.json()) as {
          source?: FunFinderSource;
          roads?: Array<{
            name: string | null;
            total_score: number;
            scores?: { curvature?: number; elevation?: number };
            geometries_wkt?: string[];
          }>;
        };
        const roads = json.roads ?? [];
        // Default to 'live' for back-compat with older backend deploys
        // that don't include the field yet. Once the new backend rolls
        // out everywhere this defaulting is a no-op.
        const source: FunFinderSource = json.source ?? 'live';
        const features: RouteFeature[] = [];
        // Fun-finder emits 0-10 scores; multiply to 0-100 so they line up
        // with /routes/search results and the color expression that
        // covers 70-100. Each upstream road can carry several disjoint
        // WKT geometries (returned as a list) — flatten to one
        // RouteFeature per LineString, sharing the road's metadata.
        for (const r of roads) {
          const total100 = Math.min(100, (r.total_score ?? 0) * 10);
          const curve100 = Math.min(100, (r.scores?.curvature ?? 0) * 10);
          const elev100 = Math.min(100, (r.scores?.elevation ?? 0) * 10);
          for (const wkt of r.geometries_wkt ?? []) {
            features.push({
              name: r.name,
              total_score: total100,
              curve_score: curve100,
              elevation_score: elev100,
              geometry_wkt: wkt,
            });
          }
        }
        console.info(
          `[RoadIntel] fun-finder → ${features.length} feature(s) from ${roads.length} road(s) (source=${source})`,
        );
        // Stash the successful response so a re-scan of this same
        // quantised cell within the TTL avoids hitting the backend
        // again. We cache even on a zero-road result — that's still
        // a "the answer is no roads here" worth remembering for 5
        // minutes rather than re-asking Overpass. The source is
        // preserved so the picker can still flag re-served cache
        // results correctly.
        funFinderCache.set(cacheKey, {
          expiry: Date.now() + FUN_FINDER_TTL_MS,
          features,
          source,
        });
        return { features, source };
      } catch (e) {
        // Three buckets of error, three responses:
        //   1. User cancelled (caller's signal aborted): bail, no retry.
        //   2. Our timeout fired (combined signal aborted but caller's
        //      didn't): retrying with the same budget would just hit
        //      the timeout again, so bail.
        //   3. Generic fetch failure (TypeError, CORS, packet loss):
        //      these are almost always transient — RETRY.
        if (signal?.aborted) {
          // User initiated cancel — propagate the abort silently.
          return null;
        }
        if ((e as Error)?.name === 'AbortError') {
          console.error(
            `[RoadIntel] fun-finder TIMED OUT after ${ATTEMPT_TIMEOUT_MS / 1000}s ` +
              `on attempt ${attempt} — ${urlStr}. ` +
              'Overpass may be globally unavailable. ' +
              'Try a smaller radius or a less-dense area.',
          );
          return null;
        }
        if (attempt < MAX_ATTEMPTS) {
          console.warn(
            `[RoadIntel] fun-finder fetch error on attempt ${attempt}, ` +
              `retrying after ${RETRY_BACKOFF_MS}ms…`,
            e,
          );
          await new Promise((r) => setTimeout(r, RETRY_BACKOFF_MS));
          continue;
        }
        console.error(
          `[RoadIntel] fun-finder fetch failed after ${attempt} attempt(s) — ${urlStr}`,
          e,
        );
        return null;
      } finally {
        clearTimeout(timeoutId);
      }
      } // end for-loop
      // Exhausted retry budget without a return — shouldn't be
      // reachable since each branch above either returns or
      // continues, but TS doesn't know that.
      return null;
    },

    async syncArea(centerLat, centerLon, radiusM = 3000, signal) {
      // Back-compat shim — the new backend has no /routes/sync, so route
      // through funFinder and report the count under the same shape.
      // `source` is threaded through so callers can flag results that
      // came from the backend's DB cache fallback.
      try {
        const result = await this.funFinder(centerLat, centerLon, radiusM, 20, signal);
        if (result === null) {
          return { status: 'error', reason: 'backend unreachable (HTTP error / timeout)' };
        }
        return {
          status: 'ok',
          synced: result.features.length,
          found: result.features.length,
          source: result.source,
        };
      } catch (e) {
        const reason = e instanceof Error ? e.message : 'network';
        return { status: 'error', reason };
      }
    },
  };
}
