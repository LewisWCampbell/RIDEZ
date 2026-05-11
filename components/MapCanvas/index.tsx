'use client';
import { useEffect, useRef } from 'react';
import mapboxgl, { type Map as MBMap } from 'mapbox-gl';
import 'mapbox-gl/dist/mapbox-gl.css';
import styles from './index.module.css';
import {
  createRoadIntelClient,
  routesToGeoJson,
  type RoadIntelClient,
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
    geolocate.on('trackuserlocationstart', () => {
      followingRef.current = true;
      useMapControl.getState().setFollowing(true);
    });
    geolocate.on('trackuserlocationend', () => {
      followingRef.current = false;
      useMapControl.getState().setFollowing(false);
    });

    // External FOLLOW button calls this to re-engage tracking.
    useMapControl.getState().setTriggerFollow(() => {
      geolocate.trigger();
    });

    // Road Intelligence layer setup ──────────────────────────────────
    let roadIntel: RoadIntelClient | null = null;
    let fetchTimer: ReturnType<typeof setTimeout> | null = null;
    let inFlight: AbortController | null = null;

    if (ROAD_INTEL_URL) {
      roadIntel = createRoadIntelClient(ROAD_INTEL_URL);
    }

    const fetchAndRender = async (): Promise<void> => {
      if (!roadIntel) return;
      const m = mapRef.current;
      if (!m) return;
      const bounds = m.getBounds();
      if (!bounds) return;
      inFlight?.abort();
      inFlight = new AbortController();
      const routes = await roadIntel.fetchInBbox(
        {
          min_lon: bounds.getWest(),
          min_lat: bounds.getSouth(),
          max_lon: bounds.getEast(),
          max_lat: bounds.getNorth(),
        },
        inFlight.signal,
      );
      const src = m.getSource(ROAD_INTEL_SOURCE) as mapboxgl.GeoJSONSource | undefined;
      src?.setData(routesToGeoJson(routes));
      useRoadIntelRoutes.getState().setRoutes(routes);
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
        const result = await roadIntel.syncArea(center.lat, center.lng, radiusM);
        if (result.status === 'ok' && result.synced > 0) {
          // Refresh the map's road overlay layer to show the newly-added roads.
          scheduleFetch();
        }
        return result;
      };
      useMapControl.getState().setScan(scanHandler);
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
    headingEl.innerHTML = `
      <svg viewBox="0 0 60 60" preserveAspectRatio="xMidYMid meet">
        <defs>
          <radialGradient id="ridez-hdg-fade" cx="50%" cy="50%" r="50%" fx="50%" fy="50%">
            <stop offset="0%"   stop-color="#ff1a35" stop-opacity="0.9"/>
            <stop offset="40%"  stop-color="#ff1a35" stop-opacity="0.55"/>
            <stop offset="80%"  stop-color="#ff1a35" stop-opacity="0.15"/>
            <stop offset="100%" stop-color="#ff1a35" stop-opacity="0"/>
          </radialGradient>
        </defs>
        <path d="M 30 30 L 48 8.6 A 28 28 0 0 1 12 8.6 Z" fill="url(#ridez-hdg-fade)" />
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
      // Clear the scan + follow handlers so a stale closure can't be
      // invoked after unmount.
      useMapControl.getState().setScan(null);
      useMapControl.getState().setTriggerFollow(null);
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
