'use client';
import { useEffect, useRef, useState } from 'react';
import mapboxgl, { type Map as MBMap } from 'mapbox-gl';
import 'mapbox-gl/dist/mapbox-gl.css';
import styles from './index.module.css';
import {
  createRoadIntelClient,
  routesToGeoJson,
  type RoadIntelClient,
  type RouteFeatureCollection,
} from '@/services/RoadIntelService';
import { useRoadIntelRoutes } from '@/stores/roadIntelRoutesStore';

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
  // Allows the scan button (rendered outside the load handler closure) to
  // re-trigger the road-intel layer fetch after a successful sync.
  const refreshLayerRef = useRef<() => void>(() => {});
  // Holds the road intel client so the scan button can call syncArea.
  const roadIntelClientRef = useRef<RoadIntelClient | null>(null);

  // Scan button state — local to MapCanvas, not lifted to a store since
  // nothing else needs it.
  const [scanning, setScanning] = useState(false);
  const [scanMessage, setScanMessage] = useState<string | null>(null);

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
    // Mapbox's `movestart` event has `originalEvent` set only for user-driven
    // motion (drag, scroll-zoom, pinch); programmatic moves like our easeTo
    // leave it undefined, so we don't accidentally lock ourselves out.
    map.on('movestart', (e) => {
      if (e.originalEvent) followingRef.current = false;
    });

    // Re-engage following only when the user explicitly taps the
    // GeolocateControl button (or on the very first successful fix).
    // We can NOT listen to 'geolocate' here — that fires on every GPS
    // sample, which would immediately undo the user's pan one tick later.
    geolocate.on('trackuserlocationstart', () => {
      followingRef.current = true;
    });

    // Road Intelligence layer — only set up if the backend URL is configured.
    let roadIntel: RoadIntelClient | null = null;
    let fetchTimer: ReturnType<typeof setTimeout> | null = null;
    let inFlight: AbortController | null = null;

    if (ROAD_INTEL_URL) {
      roadIntel = createRoadIntelClient(ROAD_INTEL_URL);
      roadIntelClientRef.current = roadIntel;
    }

    const fetchAndRender = async (): Promise<void> => {
      if (!roadIntel) return;
      const m = mapRef.current;
      if (!m) return;
      const bounds = m.getBounds();
      if (!bounds) return;

      // Cancel any previous in-flight fetch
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

      // Share the parsed routes with AppShell so it can snap the live GPS
      // sample to the nearest road and unlock the on-road score multiplier.
      useRoadIntelRoutes.getState().setRoutes(routes);
    };

    const scheduleFetch = (): void => {
      if (fetchTimer) clearTimeout(fetchTimer);
      fetchTimer = setTimeout(() => {
        void fetchAndRender();
      }, FETCH_DEBOUNCE_MS);
    };

    const popup = new mapboxgl.Popup({
      closeButton: true,
      closeOnClick: true,
      maxWidth: '280px',
      className: 'ridez-road-popup',
    });

    map.on('load', () => {
      geolocate.trigger();

      if (roadIntel) {
        // Empty source; populated on first moveend.
        map.addSource(ROAD_INTEL_SOURCE, { type: 'geojson', data: EMPTY_FC });

        // Line layer: width scales with zoom, color interpolates green→amber→red on score.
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

        // Initial fetch + on every settled view change
        scheduleFetch();
        map.on('moveend', scheduleFetch);

        // Expose the fetch trigger so the scan button can refresh after
        // a successful sync.
        refreshLayerRef.current = scheduleFetch;

        // Click → popup with scores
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

        // Cursor affordance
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

  async function handleScan(): Promise<void> {
    const m = mapRef.current;
    const client = roadIntelClientRef.current;
    if (!m || !client || scanning) return;
    const center = m.getCenter();
    setScanning(true);
    setScanMessage('SCANNING…');
    const result = await client.syncArea(center.lat, center.lng, 3000);
    if (result.status === 'ok' && result.synced > 0) {
      setScanMessage(`+${result.synced} ROAD${result.synced === 1 ? '' : 'S'}`);
      refreshLayerRef.current();
    } else if (result.status === 'ok') {
      setScanMessage('NO FUN ROADS HERE');
    } else if (result.status === 'skipped') {
      setScanMessage('AREA ALREADY COVERED');
    } else {
      setScanMessage('SCAN FAILED');
    }
    setScanning(false);
    // Auto-clear the toast after a few seconds so the button label resets.
    window.setTimeout(() => setScanMessage(null), 5000);
  }

  return (
    <div className={styles.wrap}>
      <div ref={containerRef} className={styles.map} />
      {ROAD_INTEL_URL && (
        <button
          type="button"
          className={styles.scanBtn}
          onClick={handleScan}
          disabled={scanning}
          aria-label="Scan this area for fun roads"
        >
          {scanning && <span className={styles.scanSpinner} aria-hidden="true" />}
          <span className={styles.scanLabel}>
            {scanMessage ?? 'SCAN THIS AREA'}
          </span>
        </button>
      )}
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
