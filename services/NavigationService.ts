/**
 * Mapbox Directions API wrapper for in-app turn-by-turn navigation.
 *
 * We use Mapbox here (not OSRM) because the app is already
 * authenticated against Mapbox for map tiles — reusing the same
 * NEXT_PUBLIC_MAPBOX_TOKEN means zero extra auth setup, and the
 * free tier (100k requests / month) is plenty for a discovery
 * app of this scale.
 *
 * The Directions response is consumed by `stores/navigationStore`,
 * which tracks the user's progress through the steps using the
 * existing GPS pipeline (telemetryStore.sample). NavigationBanner
 * surfaces the next maneuver and distance to it, and MapCanvas
 * renders the full route polyline so the user can see where they
 * are along the path. No external handoff — turn-by-turn is
 * driven by the device's own location stream.
 *
 * v1 scope:
 *   - fetch a driving route between two coords
 *   - return steps with maneuver type / modifier / instruction /
 *     location so the banner + store can match progress
 *   - return overall geometry + distance + duration
 *
 * Not yet (v2 ideas):
 *   - Off-route detection + auto-refresh
 *   - Voice prompts via Web Speech API
 *   - Banner / voice instructions (Mapbox returns pre-formatted
 *     versions if we ask for them via &banner_instructions=true)
 *   - Traffic-aware durations via the `mapbox/driving-traffic`
 *     profile (separate endpoint, slightly more $)
 */

export type ManeuverType =
  | 'turn'
  | 'depart'
  | 'arrive'
  | 'merge'
  | 'on ramp'
  | 'off ramp'
  | 'fork'
  | 'end of road'
  | 'continue'
  | 'roundabout'
  | 'rotary'
  | 'roundabout turn'
  | 'notification'
  | 'exit roundabout'
  | 'exit rotary'
  // Fallback — Mapbox occasionally returns types we don't enumerate.
  | (string & {});

export type ManeuverModifier =
  | 'left'
  | 'right'
  | 'sharp left'
  | 'sharp right'
  | 'slight left'
  | 'slight right'
  | 'straight'
  | 'uturn'
  | (string & {});

export type NavManeuver = {
  type: ManeuverType;
  /** Direction modifier — undefined for some types like 'depart' / 'arrive'. */
  modifier?: ManeuverModifier;
  /** Human-readable instruction text from Mapbox, e.g. "Turn left onto Mulholland Drive". */
  instruction: string;
  /** [lon, lat] of the maneuver point. Used by the store to compute
   *  distance-to-next-turn from the user's current GPS sample. */
  location: [number, number];
};

export type NavStep = {
  /** Length of THIS step in metres. */
  distance: number;
  /** Expected duration of this step in seconds (no traffic data on
   *  the basic `driving` profile, but still useful as a rough hint). */
  duration: number;
  /** The instruction the user must perform at the END of this step. */
  maneuver: NavManeuver;
  /** Step geometry as a GeoJSON LineString — used for off-route
   *  detection (v2) and for highlighting the current step on the map
   *  (also v2). */
  geometry: GeoJSON.LineString;
  /** Mapbox-returned road name for this step; sometimes empty when
   *  the segment has no `name` tag in OSM. */
  name: string;
};

export type NavRoute = {
  /** Total route distance in metres. */
  distance: number;
  /** Total route duration in seconds. */
  duration: number;
  /** Full route geometry as a GeoJSON LineString. Used to draw the
   *  blue route polyline on the map. */
  geometry: GeoJSON.LineString;
  /** Ordered list of steps. The store advances through these as the
   *  user's GPS sample crosses each step's maneuver point. */
  steps: NavStep[];
};

/**
 * Fetch a driving route from origin to destination via Mapbox
 * Directions.
 *
 * Returns null on any failure (HTTP non-2xx, network error, bad
 * token, etc.). Callers can treat null the same as "user couldn't
 * be routed" and surface a soft error in the UI rather than
 * crashing.
 *
 * `from` / `to` are [lon, lat] pairs to match GeoJSON conventions —
 * be careful not to swap them. Telemetry samples speak `lat` / `lon`
 * as named fields so callers usually convert at the boundary.
 */
export async function fetchRoute(
  from: [number, number],
  to: [number, number],
  signal?: AbortSignal,
): Promise<NavRoute | null> {
  const token = process.env['NEXT_PUBLIC_MAPBOX_TOKEN'] ?? '';
  if (!token) {
    console.warn(
      '[NavigationService] NEXT_PUBLIC_MAPBOX_TOKEN is empty — cannot fetch directions.',
    );
    return null;
  }

  const [fromLon, fromLat] = from;
  const [toLon, toLat] = to;
  // Mapbox profiles: 'driving' (no traffic), 'driving-traffic' (live
  // congestion-adjusted, costs slightly more), 'walking', 'cycling'.
  // We pick plain 'driving' so the same call works for users without
  // a paid-tier Mapbox account. Easy to swap later.
  const url = new URL(
    `https://api.mapbox.com/directions/v5/mapbox/driving/` +
      `${fromLon},${fromLat};${toLon},${toLat}`,
  );
  url.searchParams.set('geometries', 'geojson');
  url.searchParams.set('steps', 'true');
  url.searchParams.set('overview', 'full');
  url.searchParams.set('access_token', token);

  const urlStr = url.toString();
  try {
    const res = await fetch(url, { signal: signal ?? null });
    if (!res.ok) {
      console.warn(
        `[NavigationService] directions ${res.status} ${res.statusText} — ${urlStr}`,
      );
      return null;
    }
    const json = (await res.json()) as {
      routes?: Array<{
        distance: number;
        duration: number;
        geometry: GeoJSON.LineString;
        legs?: Array<{
          steps?: Array<{
            distance: number;
            duration: number;
            geometry: GeoJSON.LineString;
            name?: string;
            maneuver: {
              type: string;
              modifier?: string;
              instruction: string;
              location: [number, number];
            };
          }>;
        }>;
      }>;
    };
    const route = json.routes?.[0];
    if (!route) {
      console.warn('[NavigationService] directions returned no routes');
      return null;
    }
    // Flatten the leg → step nesting. Mapbox supports multi-leg
    // routes via waypoints; we only request a 2-point route, so
    // there's always exactly one leg. Flattening keeps the store
    // logic simpler and means we don't have to track which leg
    // we're on as well as which step.
    const steps: NavStep[] = [];
    for (const leg of route.legs ?? []) {
      for (const s of leg.steps ?? []) {
        // Build the maneuver object conditionally — TS's
        // exactOptionalPropertyTypes rejects undefined assignment
        // to optional fields, and Mapbox omits `modifier` on some
        // maneuver types (depart, arrive, ...) which would
        // otherwise leak `undefined` into the typed shape.
        const maneuver: NavManeuver = s.maneuver.modifier
          ? {
              type: s.maneuver.type,
              modifier: s.maneuver.modifier,
              instruction: s.maneuver.instruction,
              location: s.maneuver.location,
            }
          : {
              type: s.maneuver.type,
              instruction: s.maneuver.instruction,
              location: s.maneuver.location,
            };
        steps.push({
          distance: s.distance,
          duration: s.duration,
          geometry: s.geometry,
          name: s.name ?? '',
          maneuver,
        });
      }
    }
    console.info(
      `[NavigationService] route → ${steps.length} step(s), ` +
        `${Math.round(route.distance)} m, ${Math.round(route.duration)} s`,
    );
    return {
      distance: route.distance,
      duration: route.duration,
      geometry: route.geometry,
      steps,
    };
  } catch (e) {
    if ((e as Error)?.name !== 'AbortError') {
      console.error(`[NavigationService] directions fetch failed — ${urlStr}`, e);
    }
    return null;
  }
}

/**
 * Great-circle distance between two [lon, lat] points in metres.
 *
 * Standard haversine formula — accurate enough for navigation
 * distances at any latitude (sub-metre over ~10 km). We can't use
 * the simpler Euclidean-on-degrees approximation because the
 * navigation banner says things like "Turn in 50 m" and at high
 * latitudes 50 m is a very different number of longitude degrees
 * than at the equator. */
const EARTH_R_M = 6_371_000;
export function haversineMetres(
  a: [number, number],
  b: [number, number],
): number {
  const [aLon, aLat] = a;
  const [bLon, bLat] = b;
  const toRad = (d: number): number => (d * Math.PI) / 180;
  const dLat = toRad(bLat - aLat);
  const dLon = toRad(bLon - aLon);
  const sinDLat = Math.sin(dLat / 2);
  const sinDLon = Math.sin(dLon / 2);
  const aa =
    sinDLat * sinDLat +
    Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * sinDLon * sinDLon;
  const c = 2 * Math.atan2(Math.sqrt(aa), Math.sqrt(1 - aa));
  return EARTH_R_M * c;
}

/**
 * Closest point on a polyline (LineString coords) to a query point,
 * in [lon, lat]. Returns the point itself plus the metre distance
 * from the query point to it.
 *
 * Used when launching navigation: the user selects a fun road
 * (often a multi-km LINESTRING) and we want to route them to the
 * NEAREST point on that road, not its arbitrary first vertex. So
 * if they're 200 m from the middle of Mulholland Drive, we route
 * to that middle bit, not all the way to the start.
 *
 * For short distances (under ~10 km) we can use planar geometry
 * on small lat/lon deltas without significant error. We project
 * each segment to a local equirectangular plane centred on the
 * query point, find the closest planar point on the segment, then
 * compute the haversine metre distance for the final answer.
 */
export function closestPointOnLineString(
  query: [number, number],
  line: ReadonlyArray<[number, number]>,
): { point: [number, number]; distanceM: number } | null {
  if (line.length === 0) return null;
  if (line.length === 1) {
    const onlyPoint = line[0]!;
    return {
      point: onlyPoint,
      distanceM: haversineMetres(query, onlyPoint),
    };
  }

  const [qLon, qLat] = query;
  // Equirectangular projection scale around the query point —
  // converts lon delta to x metres and lat delta to y metres.
  // Latitude scale is constant (~111 km / deg); longitude scale
  // depends on cos(lat) since meridians converge at the poles.
  const yScale = 111_320; // metres per degree latitude
  const xScale = 111_320 * Math.cos((qLat * Math.PI) / 180);
  const toXY = (p: [number, number]): [number, number] => [
    (p[0] - qLon) * xScale,
    (p[1] - qLat) * yScale,
  ];

  let bestPoint: [number, number] = line[0]!;
  let bestDistM = Number.POSITIVE_INFINITY;

  for (let i = 0; i < line.length - 1; i += 1) {
    const a = line[i]!;
    const b = line[i + 1]!;
    const [ax, ay] = toXY(a);
    const [bx, by] = toXY(b);
    const abx = bx - ax;
    const aby = by - ay;
    const lenSq = abx * abx + aby * aby;
    // Project query (origin in this local frame) onto segment ab.
    let t = lenSq === 0 ? 0 : -(ax * abx + ay * aby) / lenSq;
    t = Math.max(0, Math.min(1, t));
    // Back out the lon/lat of the projected point by linearly
    // interpolating between a and b — staying in lat/lon space
    // is simpler than going back from xy.
    const pLon = a[0] + (b[0] - a[0]) * t;
    const pLat = a[1] + (b[1] - a[1]) * t;
    const p: [number, number] = [pLon, pLat];
    const distM = haversineMetres(query, p);
    if (distM < bestDistM) {
      bestDistM = distM;
      bestPoint = p;
    }
  }
  return { point: bestPoint, distanceM: bestDistM };
}
