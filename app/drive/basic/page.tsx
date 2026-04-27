'use client';
import { useEffect, useState } from 'react';
import { PermissionGate } from '@/components/PermissionGate';
import { BasicHud } from '@/components/BasicHud';
import { useAppShell } from '../../_providers/AppShell';

export default function BasicPage() {
  const shell = useAppShell();
  const { sensors, recorder } = shell;
  const [granted, setGranted] = useState(false);
  const styleUrl = 'mapbox://styles/mapbox/dark-v11';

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
          const geoOk = await new Promise<boolean>((res) =>
            navigator.geolocation.getCurrentPosition(
              () => res(true),
              () => res(false),
              { timeout: 10_000 },
            ),
          );
          if (!geoOk) return 'denied';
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
