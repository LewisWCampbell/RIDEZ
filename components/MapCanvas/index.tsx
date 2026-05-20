'use client';
import { useEffect, useRef } from 'react';
import mapboxgl, { type Map as MBMap } from 'mapbox-gl';
import 'mapbox-gl/dist/mapbox-gl.css';
import styles from './index.module.css';
import {
  createRoadIntelClient,
  fmtScore,
  parseLineStringWkt,
  routesToGeoJson,
  type RoadIntelClient,
  type RouteFeature,
  type RouteFeatureCollection,
  type SyncResult,
} from '@/services/RoadIntelService';
import { useRoadIntelRoutes } from '@/stores/roadIntelRoutesStore';
import { useMapControl } from '@/stores/mapControlStore';
import { useNavigation } from '@/stores/navigationStore';
import { LEGENDARY_ROADS, isLegendaryRoadName } from '@/data/legendaryRoads';

const TOKEN = process.env['NEXT_PUBLIC_MAPBOX_TOKEN'] ?? '';
if (TOKEN) mapboxgl.accessToken = TOKEN;

const ROAD_INTEL_URL = process.env['NEXT_PUBLIC_ROAD_INTEL_URL'] ?? '';

const ROAD_INTEL_SOURCE = 'road-intel';
// Gold halo layer drawn UNDER the outline + score-coloured fill, with
// a Mapbox `filter` picking out features that data/legendaryRoads.ts
// tagged with `is_legendary: true`. Width + blur produce a soft gold
// glow that extends past the black outline, marking Mulholland / PCH
// / Angeles Crest / etc. as visually special even though the inner
// fill still uses the same score gradient as the rest of the
// network. */
const ROAD_INTEL_LEGENDARY = 'road-intel-legendary';
const ROAD_INTEL_OUTLINE = 'road-intel-outline';
const ROAD_INTEL_LAYER = 'road-intel-line';
const SCAN_PICKER_SOURCE = 'scan-picker';
const SCAN_PICKER_FILL = 'scan-picker-fill';
const SCAN_PICKER_LINE = 'scan-picker-line';
// Active turn-by-turn navigation route. Distinct source/layer pair
// from the scored-road network so the route polyline stays
// visually separable from the scan results underneath. Drawn ABOVE
// everything else so the user can always see where they need to go.
const NAV_ROUTE_SOURCE = 'nav-route';
const NAV_ROUTE_OUTLINE = 'nav-route-outline';
const NAV_ROUTE_LAYER = 'nav-route-line';
const FETCH_DEBOUNCE_MS = 400;
const EMPTY_FC: RouteFeatureCollection = { type: 'FeatureCollection', features: [] };

/**
 * Build a 64-vertex GeoJSON polygon approximating a circle of
 * `radiusM` metres centred on (lat, lon). Uses the standard
 * great-circle offset for each bearing — accurate enough at city
 * scales and dirt-cheap to recompute on every move/resize.
 */
function circlePolygon(
  centerLat: number,
  centerLon: number,
  radiusM: number,
): GeoJSON.Feature<GeoJSON.Polygon> {
  const points: [number, number][] = [];
  const R = 6371000; // earth radius (m)
  const lat1 = (centerLat * Math.PI) / 180;
  const lon1 = (centerLon * Math.PI) / 180;
  const angDist = radiusM / R;
  for (let i = 0; i <= 64; i++) {
    const brg = (i * 2 * Math.PI) / 64;
    const lat2 = Math.asin(
      Math.sin(lat1) * Math.cos(angDist) +
        Math.cos(lat1) * Math.sin(angDist) * Math.cos(brg),
    );
    const lon2 =
      lon1 +
      Math.atan2(
        Math.sin(brg) * Math.sin(angDist) * Math.cos(lat1),
        Math.cos(angDist) - Math.sin(lat1) * Math.sin(lat2),
      );
    points.push([(lon2 * 180) / Math.PI, (lat2 * 180) / Math.PI]);
  }
  return {
    type: 'Feature',
    properties: {},
    geometry: { type: 'Polygon', coordinates: [points] },
  };
}

// (haversineM + offsetLatLon were used by the now-removed drag-edge
//  radius handle. The slider in ScanPicker just writes the radius
//  value directly, so we no longer need point-to-point or
//  bearing-offset helpers in this file.)

/**
 * Tells Mapbox how much of the canvas is hidden behind the HUD chrome
 * so the camera's "center" is the center of the VISIBLE map area, not
 * the geometric center of the full canvas. Without this, the user-
 * location dot drifts down into the bottom dock in portrait (where the
 * dock occupies a much bigger chunk of the screen than in landscape).
 *
 * The numbers below mirror the dock heights in BasicHud.module.css —
 * if those change, update here too.
 */
function getCameraPadding(): mapboxgl.PaddingOptions {
  if (typeof window === 'undefined') return { top: 0, bottom: 0, left: 0, right: 0 };
  const isPortrait = window.matchMedia('(orientation: portrait)').matches;
  if (isPortrait) {
    // Dock in portrait: 3 rows × 120 + 2 × 6 gap + 6 top + 60 bottom
    // + iOS home-indicator inset ≈ 438px chassis. The map canvas
    // starts BELOW the tripmeter (~80px on a notched iPhone), so the
    // dock overlay measured against the canvas is the same ~438px.
    return { top: 0, bottom: 438, left: 0, right: 0 };
  }
  // Dock in landscape: 88px bar + ~30px buffer to keep the dot from
  // hugging the bar's top edge.
  return { top: 0, bottom: 118, left: 0, right: 0 };
}

export type MapCanvasProps = {
  position: { lat: number; lon: number; headingDeg: number | null } | null;
  styleUrl: string;
};

export function MapCanvas({ position, styleUrl }: MapCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MBMap | null>(null);
  // Whether the map should auto-recenter on each GPS update.
  // Flips off when the user pans/zooms manually; flips back on when they
  // tap the GeolocateControl button (top-right of the map).
  const followingRef = useRef(true);
  // Custom heading marker that we control directly so we can use GPS
  // heading (reliable + orientation-independent) instead of Mapbox's
  // built-in compass-based heading display.
  const headingMarkerRef = useRef<mapboxgl.Marker | null>(null);
  // Latest GPS position cached as a ref so the FOLLOW trigger can
  // synchronously recenter without waiting for the next React render.
  const lastPositionRef = useRef<MapCanvasProps['position']>(null);
  // Legendary-road gold pins so a separate useEffect can hide them
  // during turn-by-turn navigation (when the nav route polyline + the
  // next-maneuver UI need to be visually dominant, the ~10 gold pins
  // strewn across California compete for attention).
  const legendaryMarkersRef = useRef<mapboxgl.Marker[]>([]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = new mapboxgl.Map({
      container: containerRef.current,
      style: styleUrl,
      center: position ? [position.lon, position.lat] : [-118.2437, 34.0522],
      zoom: 14,
      pitch: 0,
      attributionControl: true,
    });
    /* Compensate for the HUD chrome covering the bottom of the canvas
     * — the user-location dot centers in the VISIBLE map area rather
     * than the geometric middle of the container. Applied immediately
     * after construction; persists for all subsequent camera ops. */
    map.setPadding(getCameraPadding());
    mapRef.current = map;

    /* Re-apply padding when the device rotates — portrait + landscape
     * have very different dock heights. */
    const handleOrientationChange = (): void => {
      mapRef.current?.setPadding(getCameraPadding());
    };
    window.addEventListener('orientationchange', handleOrientationChange);
    const portraitQuery = window.matchMedia('(orientation: portrait)');
    portraitQuery.addEventListener?.('change', handleOrientationChange);

    const geolocate = new mapboxgl.GeolocateControl({
      positionOptions: { enableHighAccuracy: true, timeout: 10_000 },
      trackUserLocation: true,
      // Disabled — Mapbox's built-in heading display uses raw
      // DeviceOrientationEvent.alpha (or webkitCompassHeading on iOS)
      // without remapping for screen orientation, so the arrow points
      // the wrong way in landscape and is unreliable on iOS. We render
      // our own heading marker below that uses GPS heading +
      // rotationAlignment:'map' for correctness.
      showUserHeading: false,
      showAccuracyCircle: true,
    });
    map.addControl(geolocate, 'top-right');

    // Break auto-follow when the user pans/zooms by hand.
    map.on('movestart', (e) => {
      if (e.originalEvent) {
        followingRef.current = false;
        useMapControl.getState().setFollowing(false);
      }
    });
    // Mapbox's `trackuserlocationstart` fires on initial transitions
    // INTO ACTIVE_LOCK but is unreliable for BACKGROUND→ACTIVE_LOCK
    // (which is what happens after a user pan + tap-to-re-engage).
    // We keep the listener as a hint but DON'T depend on it.
    geolocate.on('trackuserlocationstart', () => {
      followingRef.current = true;
      useMapControl.getState().setFollowing(true);
    });
    // Intentionally not handling `trackuserlocationend` — if iOS
    // briefly drops GPS, Mapbox transitions out of ACTIVE_LOCK and
    // the event fires; we'd then disable following permanently and
    // a re-acquired GPS fix wouldn't restore it. Following is now
    // ONLY disabled by deliberate user pan (above).

    // External FOLLOW button calls this. Directly set our internal
    // following state so re-engaging works regardless of Mapbox's
    // event firing — and force an immediate easeTo to the latest
    // GPS position so the camera snaps back without waiting for the
    // next telemetry tick.
    useMapControl.getState().setTriggerFollow(() => {
      const inScanPicker = useMapControl.getState().scanPicker.active;
      followingRef.current = true;
      useMapControl.getState().setFollowing(true);
      geolocate.trigger();
      const m = mapRef.current;
      const lastPos = lastPositionRef.current;
      if (m && lastPos) {
        m.easeTo({
          center: [lastPos.lon, lastPos.lat],
          // During scan-pick mode, KEEP the current bearing — the
          // user has set up a radius selection and rotating the
          // map to GPS heading would spin it out from under them.
          // The recentre alone is what the user wants here (snap
          // scan back to my location). Outside scan mode, follow
          // the GPS heading like always.
          bearing: inScanPicker ? m.getBearing() : (lastPos.headingDeg ?? 0),
          pitch: 0,
          duration: 400,
        });
      }
    });

    // Road Intelligence layer setup ──────────────────────────────────
    let roadIntel: RoadIntelClient | null = null;
    let fetchTimer: ReturnType<typeof setTimeout> | null = null;
    let inFlight: AbortController | null = null;

    if (ROAD_INTEL_URL) {
      roadIntel = createRoadIntelClient(ROAD_INTEL_URL);
    }

    // Live fun-finder roads aren't written to the DB, so a follow-up
    // /routes/search bbox query won't see them. Without help they
    // disappear from the map the next time the user pans (because
    // setData() replaces the geojson on every moveend). Keep a sticky
    // accumulator of "roads the user has explicitly scanned in this
    // session" and merge it back in on every bbox render — de-duped
    // by geometry_wkt so a road that later shows up in the DB doesn't
    // appear twice. */
    let stickyRoutes: RouteFeature[] = [];
    let lastBboxRoutes: RouteFeature[] = [];

    function mergeRoutes(
      bbox: RouteFeature[],
      sticky: RouteFeature[],
    ): RouteFeature[] {
      const seen = new Set<string>();
      const out: RouteFeature[] = [];
      for (const r of bbox) {
        if (seen.has(r.geometry_wkt)) continue;
        seen.add(r.geometry_wkt);
        out.push(r);
      }
      for (const r of sticky) {
        if (seen.has(r.geometry_wkt)) continue;
        seen.add(r.geometry_wkt);
        out.push(r);
      }
      return out;
    }

    function paintMerged(): void {
      const m = mapRef.current;
      if (!m) return;
      const merged = mergeRoutes(lastBboxRoutes, stickyRoutes);
      const src = m.getSource(ROAD_INTEL_SOURCE) as
        | mapboxgl.GeoJSONSource
        | undefined;
      src?.setData(routesToGeoJson(merged));
      useRoadIntelRoutes.getState().setRoutes(merged);
    }

    const fetchAndRender = async (): Promise<void> => {
      if (!roadIntel) return;
      const m = mapRef.current;
      if (!m) return;
      const bounds = m.getBounds();
      if (!bounds) return;
      inFlight?.abort();
      inFlight = new AbortController();
      lastBboxRoutes = await roadIntel.fetchInBbox(
        {
          min_lon: bounds.getWest(),
          min_lat: bounds.getSouth(),
          max_lon: bounds.getEast(),
          max_lat: bounds.getNorth(),
        },
        inFlight.signal,
      );
      paintMerged();
    };

    const scheduleFetch = (): void => {
      if (fetchTimer) clearTimeout(fetchTimer);
      fetchTimer = setTimeout(() => {
        void fetchAndRender();
      }, FETCH_DEBOUNCE_MS);
    };

    // Register the scan handler with the shared store so the bottom-bar
    // SCAN button (rendered elsewhere) can trigger a sync without holding
    // a ref to MapCanvas.
    if (roadIntel) {
      const scanHandler = async (
        radiusM = 3000,
        centerLat?: number,
        centerLon?: number,
        signal?: AbortSignal,
      ): Promise<SyncResult | null> => {
        const m = mapRef.current;
        if (!m || !roadIntel) {
          console.warn(
            '[ScanArea] aborted — no map ref or no road-intel client. ' +
              'Is NEXT_PUBLIC_ROAD_INTEL_URL set?',
          );
          return null;
        }
        // Caller can override the scan centre (legendary-pin clicks
        // use this so they don't have to wait for the camera flyTo
        // before kicking off the request). Default = current centre.
        const lat = centerLat ?? m.getCenter().lat;
        const lon = centerLon ?? m.getCenter().lng;
        console.info(
          `[ScanArea] requesting fun-finder lat=${lat.toFixed(4)} ` +
            `lon=${lon.toFixed(4)} radius_m=${radiusM} via ${ROAD_INTEL_URL}`,
        );
        // Pass the caller's AbortSignal through to funFinder so the
        // ScanPicker's ✕ button can cancel a stuck request without
        // burning the full ~110 s retry budget. `limit=undefined`
        // lets the funFinder default (20) stand.
        const result = await roadIntel.funFinder(
          lat,
          lon,
          radiusM,
          undefined,
          signal,
        );
        if (result === null) {
          // 503 from backend (live failed AND DB cache was empty),
          // 4xx, transport error, or the 75 s client timeout — the
          // user gets a real failure state in the picker either way.
          console.warn(
            '[ScanArea] backend returned an error. Live scan failed and ' +
              'no cached results were available for this area. ' +
              'Try a smaller radius or a different spot.',
          );
          return {
            status: 'error',
            reason: 'backend unreachable or timed out',
          };
        }
        const { features: roads, source } = result;
        console.info(
          `[ScanArea] resolved with ${roads.length} road feature(s) (source=${source})`,
        );
        if (roads.length > 0) {
          // Upsert into the sticky set so subsequent bbox refreshes
          // keep these roads on screen until the user reloads.
          const seen = new Set(stickyRoutes.map((r) => r.geometry_wkt));
          for (const r of roads) {
            if (!seen.has(r.geometry_wkt)) {
              stickyRoutes.push(r);
              seen.add(r.geometry_wkt);
            }
          }
          paintMerged();
          // Flip the "we have scan results" flag so the top-roads
          // list comes into view. (Stays true for the rest of the
          // session — subsequent scans just append more.)
          useMapControl.getState().setHasScannedRoads(true);
        }
        return {
          status: 'ok',
          synced: roads.length,
          found: roads.length,
          source,
        };
      };
      useMapControl.getState().setScan(scanHandler);
    }

    // Register fly-to-route handler so the search bar can ask the map to
    // fit-bounds onto a selected scored road. Always-on; no road-intel
    // client required (parses the WKT geometry locally).
    const flyToRouteHandler = (route: RouteFeature): void => {
      const m = mapRef.current;
      if (!m) return;
      const coords = parseLineStringWkt(route.geometry_wkt);
      if (!coords || coords.length === 0) return;
      const bounds = new mapboxgl.LngLatBounds();
      for (const [lon, lat] of coords) {
        bounds.extend([lon, lat] as [number, number]);
      }
      // ── Asymmetric padding to clear the TOP ROADS tile ──────────
      // The results tile now docks TOP-LEFT (under the Spotify pill),
      // so a uniformly-padded fitBounds would frame the road partly
      // behind it. Bias the padding: heavier on top + left (where the
      // tile sits) so the road lands in the open right/lower area the
      // user can actually see. Computed from the live container size
      // so it adapts from phone to desktop instead of hard-coding
      // pixels that over-constrain a narrow screen.
      const container = m.getContainer();
      const cw = container.clientWidth || 390;
      const ch = container.clientHeight || 800;
      const leftPad = Math.min(300, Math.round(cw * 0.5));
      const topPad = Math.min(320, Math.round(ch * 0.42));
      m.fitBounds(bounds, {
        padding: { top: topPad, left: leftPad, right: 48, bottom: 72 },
        duration: 800,
        maxZoom: 16,
      });
      // Selecting a search result implies the user wants to look around,
      // so drop out of auto-follow.
      useMapControl.getState().setFollowing(false);
    };
    useMapControl.getState().setFlyToRoute(flyToRouteHandler);

    // Fly-to-point handler — for legendary roads (which only carry
    // a single reference point, not a geometry) and any other future
    // single-coordinate camera target.
    const flyToPointHandler = (lat: number, lon: number, zoom = 12): void => {
      const m = mapRef.current;
      if (!m) return;
      m.flyTo({ center: [lon, lat], zoom, duration: 800, essential: true });
      useMapControl.getState().setFollowing(false);
    };
    useMapControl.getState().setFlyToPoint(flyToPointHandler);

    // ── Legendary California roads — gold-star pins always visible ─
    //
    // Mirrors the curated list in the partner's fun_finder.html.
    // Markers stay on the map regardless of scan/search state so the
    // user can always see + tap them. Each marker carries a small
    // popup with the road's "why it's famous" blurb.
    //
    // Stored on a ref (not a closure-local) so the navigation-mode
    // visibility-toggle useEffect below can reach them. The ref is
    // reset to empty inside this useEffect's cleanup so an HMR
    // re-mount doesn't end up with stale marker references.
    const legendaryMarkers = legendaryMarkersRef.current;
    legendaryMarkers.length = 0;
    for (const road of LEGENDARY_ROADS) {
      const el = document.createElement('div');
      el.style.cssText = `
        display: inline-flex;
        align-items: center;
        gap: 5px;
        padding: 3px 9px 3px 6px;
        background: rgba(20, 20, 20, 0.85);
        border: 1.5px solid #f5a623;
        border-radius: 999px;
        box-shadow: 0 0 10px rgba(245, 166, 35, 0.4);
        font-family: var(--font-mono, system-ui);
        font-size: 10px;
        font-weight: 800;
        color: #f5a623;
        white-space: nowrap;
        cursor: pointer;
        pointer-events: auto;
        -webkit-text-fill-color: #f5a623;
      `;
      el.innerHTML = `<span style="font-size:11px">⭐</span><span>${road.shortName}</span>`;
      const popup = new mapboxgl.Popup({
        offset: 14,
        maxWidth: '280px',
        className: 'ridez-road-popup',
      }).setHTML(`
        <div style="font-family: var(--font-mono); padding: 8px 4px;">
          <div style="display:flex;align-items:center;gap:6px;margin-bottom:6px">
            <span style="font-size:14px">⭐</span>
            <strong style="font-size:13px;color:#f5a623;letter-spacing:0.02em">${road.name}</strong>
          </div>
          <div style="font-size:10px;color:#f5a623;text-transform:uppercase;letter-spacing:0.15em;margin-bottom:8px">
            Legendary California Road · loading route…
          </div>
          <div style="font-size:11px;color:#ccc;line-height:1.5">${road.why}</div>
        </div>
      `);

      // Click handler — fly the camera in, then auto-trigger a scan
      // at the road's reference point with a 5-km radius so the
      // actual road geometry (and any nearby fun roads) shows up on
      // the map underneath the popup. Bypass the manual scan picker;
      // the user has already expressed intent by tapping the pin.
      //
      // A pulsing gold halo is also dropped at the same lat/lon as
      // immediate position feedback — without it the user taps the
      // pin and then stares at a blank map for the 10-15s while
      // Overpass works. The halo tells them "this is where the road
      // is" until the actual geometry materialises, then disappears
      // so it doesn't clutter the eventual scored-roads view.
      el.addEventListener('click', (ev) => {
        // Stop the click from bubbling into the map's own pan
        // handlers — we want the marker to own this gesture.
        ev.stopPropagation();

        // ── Single-legendary-highlight policy ────────────────────
        // Clicking a legendary pin should highlight ONLY that road —
        // any previously-highlighted legendary road loses its gold
        // halo. Without this, stickyRoutes accumulates every
        // legendary road the user has ever clicked and they all stay
        // gold, which clutters the map and muddies "which road did I
        // just pick".
        //
        // We strip every is_legendary feature out of stickyRoutes
        // synchronously on click (before the new road's bbox + name
        // lookups land), then repaint so the old halos clear
        // immediately for snappy feedback. The just-clicked road's
        // segments get re-added by the bbox/name promises below.
        //
        // Regular (non-legendary) scanned roads are left untouched —
        // this only resets the legendary layer, not the whole
        // scored-road network the user has built up.
        let removedLegendary = false;
        for (let i = stickyRoutes.length - 1; i >= 0; i--) {
          const existing = stickyRoutes[i];
          if (existing && isLegendaryRoadName(existing.name)) {
            stickyRoutes.splice(i, 1);
            removedLegendary = true;
          }
        }
        if (removedLegendary) paintMerged();

        const haloEl = document.createElement('div');
        haloEl.className = 'ridez-legendary-halo';
        const halo = new mapboxgl.Marker({ element: haloEl, anchor: 'center' })
          .setLngLat([road.lon, road.lat])
          .addTo(map);
        // Belt-and-braces timeout — if the scan promise never
        // settles (e.g. handler swap mid-flight), the halo still
        // self-cleans after a generous window so it doesn't sit on
        // the map forever.
        const haloTimeout = window.setTimeout(() => halo.remove(), 30_000);
        const removeHalo = (): void => {
          window.clearTimeout(haloTimeout);
          halo.remove();
        };

        map.flyTo({
          center: [road.lon, road.lat],
          zoom: 13,
          duration: 700,
          essential: true,
        });

        // ── Pin-click pulls the legendary road's geometry two ways
        // in parallel, then waits for both to remove the halo:
        //
        //   1. Bbox scan via scanFn(5000, lat, lon) — same as a
        //      manual SCAN HERE on the area. Picks up the
        //      surrounding road network so the user gets context
        //      (cross-streets, alternates, nearby fun roads).
        //
        //   2. Name lookup via roadIntel.searchByName(keyword) —
        //      hits /routes/by-name with the legendary road's
        //      primary matchKeyword. Crucially this is bbox-free,
        //      so it finds the road's segments in the DB even
        //      when the bbox scan misses them (which happens
        //      surprisingly often — the legendary road may sit
        //      just outside the 5 km radius from the pin's
        //      reference point, or score below the cache's floor,
        //      or be cached under a name variant like "Cabrillo
        //      Highway" that's in matchKeywords but doesn't
        //      surface in the bbox query's top-N).
        //
        // The bbox results paint via scanFn's own internal
        // setHasScannedRoads + paintMerged. The named results we
        // splice into stickyRoutes directly here so they get the
        // same gold-halo treatment from the ROAD_INTEL_LEGENDARY
        // layer filter on `is_legendary`.
        const scanFn = useMapControl.getState().scan;
        const bboxPromise: Promise<unknown> = scanFn
          ? scanFn(5000, road.lat, road.lon)
          : Promise.resolve(null);

        let namedPromise: Promise<unknown> = Promise.resolve(null);
        if (roadIntel && road.matchKeywords.length > 0) {
          // Try EVERY matchKeyword, not just the first. OSM names
          // the same road inconsistently — CA-33 is "Maricopa
          // Highway", CA-9 is "Highway 9" / "Big Basin Way", PCH is
          // "Pacific Coast Highway" in some segments and "Cabrillo
          // Highway" in others. The first keyword in the list is
          // often NOT the variant the DB has, so a single lookup
          // misses the road entirely. Firing all keywords in
          // parallel + merging the results catches the road
          // regardless of which name variant got cached.
          const intel = roadIntel;
          namedPromise = Promise.all(
            road.matchKeywords.map((kw) =>
              intel.searchByName(kw, 50).catch((e) => {
                console.warn(`[Legendary] name lookup "${kw}" failed:`, e);
                return [] as RouteFeature[];
              }),
            ),
          ).then((resultsPerKeyword) => {
            // Flatten all keyword results + dedupe by geometry. A
            // road segment can match multiple keywords (e.g. a PCH
            // segment named "Pacific Coast Highway" only matches
            // one, but the merge is still cheaper than reasoning
            // about which keyword owns which segment).
            const features: RouteFeature[] = [];
            const seenWkt = new Set<string>();
            for (const arr of resultsPerKeyword) {
              for (const f of arr) {
                if (!seenWkt.has(f.geometry_wkt)) {
                  seenWkt.add(f.geometry_wkt);
                  features.push(f);
                }
              }
            }

            if (features.length === 0) {
              console.info(
                `[Legendary] no name lookup hits for ${road.id} ` +
                  `(tried ${road.matchKeywords.length} keyword(s) — ` +
                  `road may not be in the DB cache yet)`,
              );
              return;
            }

            // Splice into stickyRoutes (the same accumulator scanFn's
            // success path uses) so the gold-halo layer picks them up
            // and paintMerged renders them. routesToGeoJson tags each
            // feature is_legendary via isLegendaryRoadName, which
            // matches by construction since we searched by a legendary
            // keyword.
            const seen = new Set(stickyRoutes.map((r) => r.geometry_wkt));
            let added = 0;
            for (const f of features) {
              if (!seen.has(f.geometry_wkt)) {
                stickyRoutes.push(f);
                seen.add(f.geometry_wkt);
                added++;
              }
            }
            if (added === 0) return;

            paintMerged();
            useMapControl.getState().setHasScannedRoads(true);
            console.info(
              `[Legendary] ${road.id} → +${added} legendary feature(s) ` +
                `painted from ${road.matchKeywords.length} keyword(s)`,
            );

            // ── Reframe camera onto the road outline NEAR the pin ──
            //
            // Proximity filter: keep only segments with a coord
            // within ~0.12° (≈ 13 km at 35°N) of the pin. searchByName
            // returns matches from anywhere in the DB — a long road
            // like PCH is cached at both Big Sur AND Malibu (~250 mi
            // apart); without this filter fitBounds would zoom out to
            // fit the whole coast instead of the stretch the user
            // tapped. The gold halo still paints ALL matched segments
            // (both PCH stretches are legendary); only the CAMERA fit
            // is constrained to the tapped area.
            //
            // Fallback to the full set if the filter empties (pin at
            // the edge of cached coverage) so the camera still moves.
            const PROXIMITY_DEG = 0.12;
            const nearby = features.filter((f) => {
              const coords = parseLineStringWkt(f.geometry_wkt);
              if (!coords) return false;
              return coords.some(
                ([lon, lat]) =>
                  Math.abs(lat - road.lat) < PROXIMITY_DEG &&
                  Math.abs(lon - road.lon) < PROXIMITY_DEG,
              );
            });
            const fitSet = nearby.length > 0 ? nearby : features;

            const fitBounds = new mapboxgl.LngLatBounds();
            let hasCoords = false;
            for (const f of fitSet) {
              const coords = parseLineStringWkt(f.geometry_wkt);
              if (!coords) continue;
              for (const c of coords) {
                fitBounds.extend(c);
                hasCoords = true;
              }
            }
            if (hasCoords) {
              map.fitBounds(fitBounds, {
                padding: 80,
                duration: 800,
                maxZoom: 14,
              });
              useMapControl.getState().setFollowing(false);
              console.info(
                `[Legendary] fit camera to ${fitSet.length}/${features.length} ` +
                  `segment(s) near pin`,
              );
            }
          });
        }

        if (scanFn) {
          void Promise.all([bboxPromise, namedPromise]).finally(removeHalo);
        } else {
          console.warn(
            '[Legendary] scan handler not registered — pin click ' +
              "won't fetch the route. Is NEXT_PUBLIC_ROAD_INTEL_URL set?",
          );
          // No scan running, so the halo would never get a
          // finally(); drop it after a short visible beat.
          void namedPromise.finally(removeHalo);
          window.setTimeout(removeHalo, 8_000);
        }
      });

      const marker = new mapboxgl.Marker({ element: el, anchor: 'left' })
        .setLngLat([road.lon, road.lat])
        .setPopup(popup)
        .addTo(map);
      legendaryMarkers.push(marker);
    }

    const popup = new mapboxgl.Popup({
      closeButton: true,
      closeOnClick: true,
      maxWidth: '280px',
      className: 'ridez-road-popup',
    });

    // Custom heading marker — Apple-Compass-style "spotlight cone": a
    // circular sector emanating from the user-location dot with a
    // radial gradient that fades smoothly from opaque red at the dot
    // to fully transparent at the outer arc. ~80° spread, curved outer
    // edge (no hard triangle apex). GPS heading + `rotationAlignment:
    // 'map'` keep it pointing to its real-world bearing regardless of
    // map rotation or phone screen orientation. The marker only
    // appears once we have a heading (i.e. moving).
    //
    // Geometry: viewBox 60×60, center = (30, 30) = where Mapbox's
    // user-location dot sits. The sector sweeps from
    // (30 + 28·sin40°, 30 − 28·cos40°) ≈ (48, 8.6) counter-clockwise
    // to (12, 8.6), passing through the topmost point (30, 2). Radial
    // gradient origin is at the dot — light "flashlight beam" feel.
    const headingEl = document.createElement('div');
    headingEl.className = styles['headingArrow'] ?? '';
    headingEl.setAttribute('aria-hidden', 'true');
    // Triangle pointing UP (toward small y) — apex at (30, 4), base at
    // y=30 (the SVG center, where the GPS dot sits). At marker
    // rotation 0 with rotationAlignment:'map', the SVG's "up" direction
    // aligns with map-north, so the apex points to GPS heading 0
    // (north). setRotation(headingDeg) then rotates the triangle CW
    // to match the direction of travel.
    //
    // Earlier arc-based path used SVG sweep-flag=1 which traced the
    // long arc through the BOTTOM of the bounding circle — the cone
    // ended up pointing backward (180° wrong). Pure triangle here
    // removes the ambiguity. */
    headingEl.innerHTML = `
      <svg viewBox="0 0 60 60" preserveAspectRatio="xMidYMid meet">
        <defs>
          <linearGradient id="ridez-hdg-fade" x1="50%" y1="100%" x2="50%" y2="0%">
            <stop offset="0%"  stop-color="#ff1a35" stop-opacity="0.85"/>
            <stop offset="55%" stop-color="#ff1a35" stop-opacity="0.4"/>
            <stop offset="100%" stop-color="#ff1a35" stop-opacity="0"/>
          </linearGradient>
        </defs>
        <path d="M 30 4 L 48 30 L 12 30 Z" fill="url(#ridez-hdg-fade)" />
      </svg>
    `;
    const headingMarker = new mapboxgl.Marker({
      element: headingEl,
      anchor: 'center',
      rotationAlignment: 'map',
      pitchAlignment: 'map',
    });
    // Don't add to the map until we have both a position AND a heading.

    map.on('load', () => {
      geolocate.trigger();

      if (roadIntel) {
        map.addSource(ROAD_INTEL_SOURCE, { type: 'geojson', data: EMPTY_FC });

        // Gold halo for legendary roads — drawn FIRST so it sits at
        // the bottom of the stack (Mapbox renders earlier-added
        // layers under later ones), letting the black outline and
        // the score-coloured fill paint cleanly ON TOP of the halo.
        // Net effect: legendary roads keep their score colour
        // (Mulholland might still be red, PCH yellow, etc.) but
        // get a soft gold glow extending past their black outline
        // so they're visually distinct. Filter expression picks
        // up only the features that data/legendaryRoads.ts's
        // isLegendaryRoadName tagged at the data boundary.
        map.addLayer({
          id: ROAD_INTEL_LEGENDARY,
          type: 'line',
          source: ROAD_INTEL_SOURCE,
          filter: ['==', ['get', 'is_legendary'], true],
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': '#FFD700', // gold
            'line-width': [
              'interpolate', ['linear'], ['zoom'],
              10, 9,
              13, 14,
              16, 22,
            ],
            'line-opacity': 0.7,
            'line-blur': 3,
          },
        });

        // Black outline layer — drawn BENEATH the coloured fill so a
        // hard border shows on each side of every road. Scales with
        // both zoom AND score so the outline keeps proportional ~2 px
        // around the fill regardless of how thick the fill is. Without
        // it, overlapping roads in dense scan areas melt together.
        map.addLayer({
          id: ROAD_INTEL_OUTLINE,
          type: 'line',
          source: ROAD_INTEL_SOURCE,
          layout: {
            'line-cap': 'round',
            'line-join': 'round',
          },
          paint: {
            'line-color': '#000',
            'line-width': [
              'interpolate', ['linear'], ['zoom'],
              10, ['interpolate', ['linear'], ['get', 'total_score'], 40, 2.5, 100, 5],
              13, ['interpolate', ['linear'], ['get', 'total_score'], 40, 4.5, 100, 7],
              16, ['interpolate', ['linear'], ['get', 'total_score'], 40, 7, 100, 11],
            ],
            'line-opacity': 0.85,
          },
        });

        // Coloured fill layer. Mimics the partner's fun_finder.html
        // scoreColor() / opacity / weight scaling so the visual
        // hierarchy ports over verbatim:
        //
        //   - colour:  green (low score) → yellow → red (high score)
        //   - opacity: 0.40 at score 40 → 0.95 at score 100
        //              (so a barely-fun road fades into the basemap
        //              while a hero road pops)
        //   - width:   scales with score AND zoom — wider for higher
        //              scores at every zoom level
        //
        // The partner's gradient is hand-tuned in JS; we just
        // approximate it with Mapbox interpolation stops, which keeps
        // everything declarative and GPU-friendly.
        map.addLayer({
          id: ROAD_INTEL_LAYER,
          type: 'line',
          source: ROAD_INTEL_SOURCE,
          layout: {
            'line-cap': 'round',
            'line-join': 'round',
          },
          paint: {
            'line-color': [
              'interpolate', ['linear'], ['get', 'total_score'],
              40, '#22c55e',   // 40 (min_score floor) — green
              60, '#84cc16',   // 60 — lime
              75, '#f59e0b',   // 75 — amber/yellow
              88, '#f97316',   // 88 — orange
              100, '#e10600',  // 100 — bright red
            ],
            'line-width': [
              'interpolate', ['linear'], ['zoom'],
              10, ['interpolate', ['linear'], ['get', 'total_score'], 40, 1.5, 100, 3],
              13, ['interpolate', ['linear'], ['get', 'total_score'], 40, 3, 100, 5],
              16, ['interpolate', ['linear'], ['get', 'total_score'], 40, 5, 100, 8],
            ],
            'line-opacity': [
              'interpolate', ['linear'], ['get', 'total_score'],
              40, 0.40,
              100, 0.95,
            ],
          },
        });

        // ── Roads-on-demand policy ────────────────────────────────
        // The previous version auto-fired a /routes/search bbox
        // query on map mount + every moveend, which painted every
        // pre-scored road in the current view as soon as the map
        // appeared. Users found that confusing — a clutter of
        // green/red lines covering the map before they'd done
        // anything implies the roads were chosen FOR them rather
        // than BY them, and ate the "discovery" feel of tapping
        // SCAN.
        //
        // Now the map starts EMPTY of scored roads. Roads only
        // appear after the user explicitly taps SCAN HERE on a
        // chosen area — the scanHandler below appends results to
        // stickyRoutes + paints them, and they persist through
        // subsequent pans (since we no longer overwrite the
        // source on moveend).
        //
        // The bbox fetcher + listener are still defined above so
        // we can re-enable them in one line if we ever want a
        // "show me all known roads" toggle, but they're
        // deliberately not wired up here.

        // ── Scan-picker overlay setup ─────────────────────────────
        // A translucent green circle + draggable handle that the user
        // sweeps over the map area they want to scan. Center follows
        // the map's centre (user pans to reposition); radius follows
        // the handle's drag distance from that centre.
        map.addSource(SCAN_PICKER_SOURCE, {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] },
        });
        // Scan-radius circle on the map — orange so it pops against
        // the score-coloured road network (which uses the
        // green→yellow→orange→red gradient too, but at far higher
        // opacity / no dashed outline for the picker outline keeps
        // the two readable).
        map.addLayer({
          id: SCAN_PICKER_FILL,
          type: 'fill',
          source: SCAN_PICKER_SOURCE,
          paint: {
            'fill-color': '#f97316',
            'fill-opacity': 0.12,
          },
        });
        map.addLayer({
          id: SCAN_PICKER_LINE,
          type: 'line',
          source: SCAN_PICKER_SOURCE,
          paint: {
            'line-color': '#f97316',
            'line-width': 2,
            'line-opacity': 0.9,
            'line-dasharray': [3, 2],
          },
        });

        // ── Active navigation route ──────────────────────────────
        // A bright blue polyline overlay that traces the
        // Mapbox-Directions path from the user's current location
        // to their selected fun road. Drawn ABOVE the scored-road
        // network so the navigation line is always visible even
        // when it crosses a scan result. Source is fed by the
        // useNavigation store subscription below — empty when no
        // route is active. */
        map.addSource(NAV_ROUTE_SOURCE, {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] },
        });
        // Black outline beneath the coloured route line so the
        // route reads against any basemap or scan-result colour
        // underneath it.
        map.addLayer({
          id: NAV_ROUTE_OUTLINE,
          type: 'line',
          source: NAV_ROUTE_SOURCE,
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': '#000',
            'line-width': [
              'interpolate', ['linear'], ['zoom'],
              10, 6,
              14, 9,
              18, 13,
            ],
            'line-opacity': 0.7,
          },
        });
        // Cyan-blue coloured fill, brighter than typical map UI
        // accents so the navigation line is unmissable.
        map.addLayer({
          id: NAV_ROUTE_LAYER,
          type: 'line',
          source: NAV_ROUTE_SOURCE,
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': '#00bfff', // deep sky blue — high-contrast
            'line-width': [
              'interpolate', ['linear'], ['zoom'],
              10, 3.5,
              14, 6,
              18, 9,
            ],
            'line-opacity': 0.95,
          },
        });

        // (Drag-edge radius handle removed — radius is now set by
        // the slider inside ScanPicker. MIN_RADIUS_M / MAX_RADIUS_M
        // are imported from mapControlStore so both sides of the
        // pipeline share the same bounds.)

        // Small translucent red dot pinned to the centre of the scan
        // circle — only added to the map when the user has dragged
        // the map away from their GPS location (auto-follow off).
        // It marks "scan happens HERE, not at your current
        // location" so the picker centre is unambiguous.
        const centerDotEl = document.createElement('div');
        centerDotEl.style.cssText = `
          width: 12px; height: 12px; border-radius: 50%;
          background: #ff1a35;
          opacity: 0.5;
          border: 1.5px solid rgba(255,255,255,0.75);
          box-shadow: 0 0 6px rgba(255,26,53,0.6);
          pointer-events: none;
        `;
        centerDotEl.setAttribute('aria-hidden', 'true');
        const centerDotMarker = new mapboxgl.Marker({
          element: centerDotEl,
          anchor: 'center',
        });
        let centerDotOnMap = false;
        function syncCenterDot(): void {
          const { active } = useMapControl.getState().scanPicker;
          const following = useMapControl.getState().isFollowing;
          const c = map.getCenter();
          centerDotMarker.setLngLat(c);
          const shouldShow = active && !following;
          if (shouldShow && !centerDotOnMap) {
            centerDotMarker.addTo(map);
            centerDotOnMap = true;
          } else if (!shouldShow && centerDotOnMap) {
            centerDotMarker.remove();
            centerDotOnMap = false;
          }
        }

        function pickerCenter(): mapboxgl.LngLat {
          return map.getCenter();
        }

        function repaintPicker(radiusM: number): void {
          const c = pickerCenter();
          const src = map.getSource(SCAN_PICKER_SOURCE) as
            | mapboxgl.GeoJSONSource
            | undefined;
          src?.setData({
            type: 'FeatureCollection',
            features: [circlePolygon(c.lat, c.lng, radiusM)],
          });
        }

        /**
         * Adjust the camera zoom so the circle of the given radius
         * comfortably fits the viewport (with padding). Called when
         * the picker opens AND when the radius slider changes — so
         * sliding "grows the circle and changes the scale" in one
         * gesture rather than requiring the user to manually
         * pinch-zoom. Slight `duration` so the camera animates
         * rather than snapping (snap looks like a glitch when
         * sliding continuously). */
        function fitToCircle(radiusM: number, durationMs: number): void {
          const c = map.getCenter();
          const latDeg = radiusM / 111000;
          const lonDeg =
            radiusM / (111000 * Math.cos((c.lat * Math.PI) / 180));
          map.fitBounds(
            [
              [c.lng - lonDeg, c.lat - latDeg],
              [c.lng + lonDeg, c.lat + latDeg],
            ],
            { padding: 80, duration: durationMs, maxZoom: 16 },
          );
        }

        function showPicker(): void {
          map.setLayoutProperty(SCAN_PICKER_FILL, 'visibility', 'visible');
          map.setLayoutProperty(SCAN_PICKER_LINE, 'visibility', 'visible');
          const { radiusM } = useMapControl.getState().scanPicker;
          // Animate the zoom over half a second on first open so
          // the user sees the camera "frame" the scan area.
          fitToCircle(radiusM, 500);
          repaintPicker(radiusM);
          syncCenterDot();
        }

        function hidePicker(): void {
          map.setLayoutProperty(SCAN_PICKER_FILL, 'visibility', 'none');
          map.setLayoutProperty(SCAN_PICKER_LINE, 'visibility', 'none');
          if (centerDotOnMap) {
            centerDotMarker.remove();
            centerDotOnMap = false;
          }
        }

        // Start hidden — picker is inactive on mount.
        hidePicker();


        // Map pans → if the picker is active, redraw the circle at
        // the new centre, and keep the centre dot pinned at the new
        // centre. (No fitToCircle here — panning is a user-driven
        // recenter, we don't want to fight them by zooming.)
        map.on('move', () => {
          if (useMapControl.getState().scanPicker.active) {
            repaintPicker(useMapControl.getState().scanPicker.radiusM);
            syncCenterDot();
          }
        });

        // Subscribe to picker state from anywhere — SCAN button,
        // slider in the picker overlay, etc.
        let prevActive = false;
        let prevRadius = useMapControl.getState().scanPicker.radiusM;
        let prevFollowing = useMapControl.getState().isFollowing;
        const unsubPicker = useMapControl.subscribe((state) => {
          const { active, radiusM } = state.scanPicker;
          const { isFollowing } = state;
          if (active && !prevActive) {
            showPicker();
          } else if (!active && prevActive) {
            hidePicker();
          } else if (active && radiusM !== prevRadius) {
            // Radius changed while the picker is open — that means
            // the slider in ScanPicker just moved. Redraw the
            // circle AND ease the camera so the circle stays in
            // frame as it grows/shrinks. Short duration (180 ms)
            // so the zoom feels continuous with the slider drag
            // rather than snappy.
            repaintPicker(radiusM);
            fitToCircle(radiusM, 180);
          }
          // Follow-state flips while the picker is open need to
          // toggle the centre dot — e.g. user re-taps FOLLOW after
          // dragging, dot should disappear.
          if (active && isFollowing !== prevFollowing) {
            syncCenterDot();
          }
          prevActive = active;
          prevRadius = radiusM;
          prevFollowing = isFollowing;
        });
        // Stash on the map instance so the unmount-cleanup below can
        // find and release it.
        (map as unknown as { __ridezUnsubPicker?: () => void }).__ridezUnsubPicker =
          unsubPicker;

        map.on('click', ROAD_INTEL_LAYER, (e) => {
          const feature = e.features?.[0];
          if (!feature) return;
          const props = feature.properties as
            | {
                name?: string;
                total_score?: number;
                curve_score?: number;
                elevation_score?: number;
              }
            | null;
          if (!props) return;
          // Internal score scale is 0-100 (matches the DB column +
          // gradient paint stops); we always show 0-10 to the user.
          // fmtScore does the divide + one-decimal formatting.
          const total = fmtScore(props.total_score);
          const curve = fmtScore(props.curve_score);
          const elev = fmtScore(props.elevation_score);
          const name = props.name ?? 'Unnamed road';
          popup
            .setLngLat(e.lngLat)
            .setHTML(
              `<div class="ridez-road-popup-body">
                <div class="ridez-road-popup-name">${escapeHtml(name)}</div>
                <div class="ridez-road-popup-score">${total} <span>FUN</span></div>
                <div class="ridez-road-popup-row"><span>CURVE</span><b>${curve}</b></div>
                <div class="ridez-road-popup-row"><span>ELEV</span><b>${elev}</b></div>
              </div>`,
            )
            .addTo(map);
        });

        map.on('mouseenter', ROAD_INTEL_LAYER, () => {
          map.getCanvas().style.cursor = 'pointer';
        });
        map.on('mouseleave', ROAD_INTEL_LAYER, () => {
          map.getCanvas().style.cursor = '';
        });
      }
    });

    headingMarkerRef.current = headingMarker;

    return () => {
      if (fetchTimer) clearTimeout(fetchTimer);
      inFlight?.abort();
      // Clear the scan + follow + fly-to-route handlers so a stale
      // closure can't be invoked after unmount.
      useMapControl.getState().setScan(null);
      useMapControl.getState().setTriggerFollow(null);
      useMapControl.getState().setFlyToRoute(null);
      useMapControl.getState().setFlyToPoint(null);
      useMapControl.getState().setScanPicker({ active: false });
      legendaryMarkers.forEach((m) => m.remove());
      const unsub = (map as unknown as {
        __ridezUnsubPicker?: () => void;
      }).__ridezUnsubPicker;
      if (unsub) unsub();
      window.removeEventListener('orientationchange', handleOrientationChange);
      portraitQuery.removeEventListener?.('change', handleOrientationChange);
      headingMarker.remove();
      headingMarkerRef.current = null;
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [styleUrl]);

  // Drive the custom heading marker from the position prop. Add it to
  // the map when we have a heading (moving); remove when heading is null
  // (stationary) so we don't show a stale arrow.
  useEffect(() => {
    const map = mapRef.current;
    const marker = headingMarkerRef.current;
    if (!map || !marker || !position) return;
    marker.setLngLat([position.lon, position.lat]);
    if (position.headingDeg !== null) {
      marker.setRotation(position.headingDeg);
      // addTo() is idempotent — calling it on an already-attached marker
      // is a no-op, so we don't need to track "is attached" state.
      marker.addTo(map);
    } else {
      marker.remove();
    }
  }, [position]);

  useEffect(() => {
    // Cache the latest position so the FOLLOW trigger can recenter
    // without waiting for the next render cycle.
    lastPositionRef.current = position;
    if (!mapRef.current || !position || !followingRef.current) return;
    // Don't yank the camera (or bearing) while the user is mid scan-
    // pick — when location services resolve mid-flight, the heading
    // update used to rotate the whole map out from under the user's
    // radius selection.
    if (useMapControl.getState().scanPicker.active) return;
    mapRef.current.easeTo({
      center: [position.lon, position.lat],
      duration: 500,
      bearing: position.headingDeg ?? 0,
      pitch: 0,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [position?.lat, position?.lon, position?.headingDeg]);

  // ── Navigation route source sync ─────────────────────────────
  // Push the active-route geometry into the Mapbox source so the
  // blue route polyline renders. Empty FeatureCollection clears
  // it when the user cancels nav or arrives. fitBounds on new
  // route so the user sees the whole path before they start. */
  const navRoute = useNavigation((s) => s.activeRoute);
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    // The source is added inside map.on('load'); skip cleanly if
    // we're firing before that handler has run. The effect re-
    // fires on the next route change anyway, by which time load
    // has completed.
    const src = map.getSource(NAV_ROUTE_SOURCE) as
      | mapboxgl.GeoJSONSource
      | undefined;
    if (!src) return;
    if (navRoute) {
      src.setData({
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            geometry: navRoute.geometry,
            properties: {},
          },
        ],
      });
      // Fit the camera to the whole route so the user can survey
      // the path before they start driving. Drops out of auto-
      // follow so the fitBounds isn't immediately overridden by
      // the next GPS-driven recenter.
      if (navRoute.geometry.coordinates.length > 1) {
        const bounds = new mapboxgl.LngLatBounds();
        for (const c of navRoute.geometry.coordinates as Array<
          [number, number]
        >) {
          bounds.extend(c);
        }
        map.fitBounds(bounds, { padding: 80, duration: 800, maxZoom: 15 });
        useMapControl.getState().setFollowing(false);
      }
    } else {
      src.setData({ type: 'FeatureCollection', features: [] });
    }
  }, [navRoute]);

  // ── GPS-driven step progress ─────────────────────────────────
  // Every new position sample feeds the navigation store so it
  // can recompute distance-to-next-maneuver, advance the step
  // index if the user has passed the current maneuver, and flag
  // off-route drift. The store decides whether anything actually
  // changes — this just keeps it fed.
  useEffect(() => {
    if (!position || !navRoute) return;
    useNavigation.getState().updateProgress(position.lat, position.lon);
  }, [position?.lat, position?.lon, navRoute]);

  // ── Hide legendary-road accents during navigation ────────────
  // When turn-by-turn nav is active, the user needs to read the
  // blue route polyline + the next-maneuver banner without
  // competing for visual attention against the ~10 gold "legendary
  // road" chips and any gold-halo lines from scored-roads that
  // matched a legendary name. Toggle both off when navRoute is
  // set; restore when it clears.
  //
  // Markers: DOM-level `display: none` hides them outright; the
  // mapboxgl.Marker stays bound to its lng/lat so a re-show is
  // instant when the user cancels nav or arrives.
  //
  // Halo line layer: setLayoutProperty('visibility', 'none') is
  // the Mapbox-recommended way to toggle a layer without removing
  // it. Wrapped in a try/getLayer guard so a render fired before
  // the layer was added (e.g. during the initial mount race) is a
  // no-op rather than a crash.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const hide = navRoute !== null;
    for (const marker of legendaryMarkersRef.current) {
      const el = marker.getElement();
      if (el) el.style.display = hide ? 'none' : 'inline-flex';
    }
    if (map.getLayer(ROAD_INTEL_LEGENDARY)) {
      map.setLayoutProperty(
        ROAD_INTEL_LEGENDARY,
        'visibility',
        hide ? 'none' : 'visible',
      );
    }
  }, [navRoute]);

  return (
    <div className={styles.wrap}>
      <div ref={containerRef} className={styles.map} />
    </div>
  );
}

function escapeHtml(s: string): string {
  return s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
