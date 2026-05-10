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
    mapRef.current = map;

    const geolocate = new mapboxgl.GeolocateControl({
      positionOptions: { enableHighAccuracy: true, timeout: 10_000 },
      trackUserLocation: true,
      showUserHeading: true,
      showAccuracyCircle: true,
    });
    map.addControl(geolocate, 'top-right');

    // Break auto-follow when the user pans/zooms by hand.
    map.on('movestart', (e) => {
      if (e.originalEvent) followingRef.current = false;
    });
    geolocate.on('trackuserlocationstart', () => {
      followingRef.current = true;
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

    return () => {
      if (fetchTimer) clearTimeout(fetchTimer);
      inFlight?.abort();
      // Clear the scan handler so a stale closure can't be invoked after unmount.
      useMapControl.getState().setScan(null);
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [styleUrl]);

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
