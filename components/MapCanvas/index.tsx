'use client';
import { useEffect, useRef } from 'react';
import mapboxgl, { type Map as MBMap } from 'mapbox-gl';
import 'mapbox-gl/dist/mapbox-gl.css';
import styles from './index.module.css';

const TOKEN = process.env['NEXT_PUBLIC_MAPBOX_TOKEN'] ?? '';
if (TOKEN) mapboxgl.accessToken = TOKEN;

export type MapCanvasProps = {
  position: { lat: number; lon: number; headingDeg: number | null } | null;
  styleUrl: string;
};

export function MapCanvas({ position, styleUrl }: MapCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MBMap | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    mapRef.current = new mapboxgl.Map({
      container: containerRef.current,
      style: styleUrl,
      center: position ? [position.lon, position.lat] : [-118.2437, 34.0522],
      zoom: 14,
      pitch: 0,                  // explicit overhead
      attributionControl: true,
    });
    const geolocate = new mapboxgl.GeolocateControl({
      positionOptions: { enableHighAccuracy: true, timeout: 10_000 },
      trackUserLocation: true,
      showUserHeading: true,
      showAccuracyCircle: true,
    });
    mapRef.current.addControl(geolocate, 'top-right');
    mapRef.current.on('load', () => geolocate.trigger());
    return () => {
      mapRef.current?.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [styleUrl]);

  useEffect(() => {
    if (!mapRef.current || !position) return;
    mapRef.current.easeTo({
      center: [position.lon, position.lat],
      duration: 500,
      bearing: position.headingDeg ?? 0,
      pitch: 0,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [position?.lat, position?.lon, position?.headingDeg]);

  return <div ref={containerRef} className={styles.map} />;
}
