'use client';
import { useEffect, useRef } from 'react';
import mapboxgl, { type Map as MBMap } from 'mapbox-gl';
import 'mapbox-gl/dist/mapbox-gl.css';
import styles from './index.module.css';
import {
  createRoadIntelClient,
  parseLineStringWkt,
  routesToGeoJson,
  type RoadIntelClient,
  type RouteFeature,
  type RouteFeatureCollection,
  type SyncResult,
} from '@/services/RoadIntelService';
import { useRoadIntelRoutes } from '@/stores/roadIntelRoutesStore';
import { useMapControl } from '@/stores/mapControlStore';

const TOKEN = process.env['NEXT_PUBLIC_MAPBOX_TOKEN'] ?? '';
if (TOKEN) mapboxgl.accessToken = TOKEN;

const ROAD_INTEL_URL = process.env['NEXT_PUBLIC_ROAD_INTEL_URL'] ?? '';

const ROAD_INTEL_SOURCE = 'road-intel';
const ROAD_INTEL_LAYER = 'road-intel-line';
const FETCH_DEBOUNCE_MS = 400;
const EMPTY_FC: RouteFeatureCollection = { type: 'FeatureCollection', features: [] };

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
      followingRef.current = true;
      useMapControl.getState().setFollowing(true);
      geolocate.trigger();
      const m = mapRef.current;
      const lastPos = lastPositionRef.current;
      if (m && lastPos) {
        m.easeTo({
          center: [lastPos.lon, lastPos.lat],
          bearing: lastPos.headingDeg ?? 0,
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
      const scanHandler = async (radiusM = 3000): Promise<SyncResult | null> => {
        const m = mapRef.current;
        if (!m || !roadIntel) return null;
        const center = m.getCenter();
        const roads = await roadIntel.funFinder(center.lat, center.lng, radiusM);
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
        }
        return { status: 'ok', synced: roads.length, found: roads.length };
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
      m.fitBounds(bounds, { padding: 80, duration: 800, maxZoom: 16 });
      // Selecting a search result implies the user wants to look around,
      // so drop out of auto-follow.
      useMapControl.getState().setFollowing(false);
    };
    useMapControl.getState().setFlyToRoute(flyToRouteHandler);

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
              'interpolate',
              ['linear'],
              ['get', 'total_score'],
              70, '#22c55e',
              80, '#84cc16',
              88, '#f59e0b',
              94, '#f97316',
              100, '#e10600',
            ],
            'line-width': [
              'interpolate',
              ['linear'],
              ['zoom'],
              10, 2,
              13, 4,
              16, 7,
            ],
            'line-opacity': 0.85,
          },
        });

        scheduleFetch();
        map.on('moveend', scheduleFetch);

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
          const total = Number(props.total_score ?? 0).toFixed(1);
          const curve = Number(props.curve_score ?? 0).toFixed(1);
          const elev = Number(props.elevation_score ?? 0).toFixed(1);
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
    mapRef.current.easeTo({
      center: [position.lon, position.lat],
      duration: 500,
      bearing: position.headingDeg ?? 0,
      pitch: 0,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [position?.lat, position?.lon, position?.headingDeg]);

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
