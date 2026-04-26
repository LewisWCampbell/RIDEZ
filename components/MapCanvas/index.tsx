'use client';
import { useEffect, useRef } from 'react';
import maplibregl, { type Map as MLMap } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import styles from './index.module.css';

export type MapCanvasProps = {
  position: { lat: number; lon: number; headingDeg: number | null } | null;
  styleUrl: string;
};

export function MapCanvas({ position, styleUrl }: MapCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    mapRef.current = new maplibregl.Map({
      container: containerRef.current,
      style: styleUrl,
      center: position ? [position.lon, position.lat] : [-74.0, 40.7],
      zoom: 14,
      attributionControl: { compact: true },
    });
    return () => {
      mapRef.current?.remove();
      mapRef.current = null;
    };
  // position is intentionally omitted: we only re-init the map when the style changes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [styleUrl]);

  useEffect(() => {
    if (!mapRef.current || !position) return;
    mapRef.current.easeTo({
      center: [position.lon, position.lat],
      duration: 500,
      bearing: position.headingDeg ?? 0,
      pitch: 50,
    });
  // follow tracks individual primitive coords; including position object would re-fire on identity changes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [position?.lat, position?.lon, position?.headingDeg]);

  return <div ref={containerRef} className={styles.map} />;
}
