'use client';
import { useEffect, useState } from 'react';
import { PermissionGate } from '@/components/PermissionGate';
import { BasicHud } from '@/components/BasicHud';
import { useAppShell } from '../../_providers/AppShell';

export default function BasicPage() {
  const shell = useAppShell();
  const { sensors, recorder } = shell;
  const [granted, setGranted] = useState(false);
  const mapKey = process.env['NEXT_PUBLIC_MAPTILER_KEY'] ?? 'demo';
  const styleUrl = `https://api.maptiler.com/maps/streets-v2-dark/style.json?key=${mapKey}`;

  useEffect(() => {
    if (!granted) return;
    sensors.start();
    sensors.acquireWakeLock();
    recorder.start();
    return () => {
      void recorder.stop();
      sensors.stop();
    };
  }, [granted, sensors, recorder]);

  return (
    <PermissionGate
      onGranted={() => setGranted(true)}
      requestPermission={async () => {
        const m = await sensors.requestMotionPermission();
        if (m === 'denied') return 'denied';
        if (typeof navigator !== 'undefined' && navigator.geolocation) {
          await new Promise<void>((res) => navigator.geolocation.getCurrentPosition(() => res(), () => res()));
        }
        return 'granted';
      }}
    >
      <BasicHud
        unitSystem={shell.units.system}
        mapStyleUrl={styleUrl}
        cameraDistanceMeters={shell.cameraDistanceMeters}
        cameraType={shell.cameraType}
      />
    </PermissionGate>
  );
}
