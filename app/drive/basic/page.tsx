'use client';
import { useEffect, useState } from 'react';
import { PermissionGate, type PermissionResult } from '@/components/PermissionGate';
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

  async function requestPermissions(): Promise<PermissionResult> {
    const hasMotionApi =
      typeof window !== 'undefined' &&
      'DeviceMotionEvent' in window &&
      typeof (window.DeviceMotionEvent as { requestPermission?: unknown })?.requestPermission === 'function';

    const motionResult = await sensors.requestMotionPermission();
    let motion: PermissionResult['motion'];
    if (!hasMotionApi) motion = 'unsupported'; // Android, desktop, older iOS
    else if (motionResult === 'granted') motion = 'granted';
    else if (motionResult === 'denied') motion = 'denied';
    else motion = 'unsupported';

    let location: PermissionResult['location'] = 'granted';
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      location = 'unavailable';
    } else {
      location = await new Promise<PermissionResult['location']>((res) => {
        navigator.geolocation.getCurrentPosition(
          () => res('granted'),
          (err) => {
            if (err.code === err.PERMISSION_DENIED) res('denied');
            else if (err.code === err.POSITION_UNAVAILABLE) res('unavailable');
            else if (err.code === err.TIMEOUT) res('timeout');
            else res('denied');
          },
          { timeout: 10_000, enableHighAccuracy: true },
        );
      });
    }

    return { motion, location };
  }

  return (
    <PermissionGate
      onGranted={() => setGranted(true)}
      onBypass={() => setGranted(true)}
      requestPermissions={requestPermissions}
    >
      <BasicHud
        unitSystem={shell.units.system}
        mapStyleUrl={styleUrl}
        cameraDistanceMeters={shell.cameraDistanceMeters}
        cameraType={shell.cameraType}
        sensors={sensors}
        // To swap the map: import a different component matching MapCanvasProps
        // and pass it as MapComponent={YourComponent}.
        // See components/MapCanvas/CONTRACT.md for the interface spec.
      />
    </PermissionGate>
  );
}
