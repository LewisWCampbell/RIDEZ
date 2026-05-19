'use client';
import { useEffect, useState } from 'react';
import { PermissionGate, type PermissionResult } from '@/components/PermissionGate';
import { BasicHud } from '@/components/BasicHud';
import { useThemeName } from '@/hooks/useThemeName';
import { useAppShell } from '../../_providers/AppShell';

export default function BasicPage() {
  const shell = useAppShell();
  const { sensors, recorder } = shell;
  const [granted, setGranted] = useState(false);
  const theme = useThemeName();

  /**
   * Flip between the only two themes a user actually reaches from the
   * in-HUD toggle: snow-day (light, white/grey/blue) and classic-wrc
   * (dark, black/gunmetal/red). The other dark variants (stealth-cyan,
   * amber-night) are auto-selected by ThemeService.update() based on
   * sunrise/sunset; the explicit toggle just opts out of that auto
   * behaviour by calling override().
   */
  function toggleTheme(): void {
    shell.theme.override(theme === 'snow-day' ? 'classic-wrc' : 'snow-day');
  }

  /**
   * Mapbox style picked per-theme. snow-day is the only light theme
   * in the app right now; everything else uses the dark style so the
   * HUD's neon-on-black aesthetic holds against the basemap. Without
   * this swap, the snow-day chrome was light but the dark basemap
   * filled most of the viewport — making the whole HUD still read as
   * "dark" in light mode regardless of the white/grey chrome around
   * it.
   *
   * `dark-v11` / `light-v11` are Mapbox's standard variants — same
   * road network, same place labels, just inverted lightness. Pre-
   * existing scored-road overlays + the scan picker + GPS dot all
   * remain readable on either basemap; the colour gradient (green →
   * yellow → orange → red) was tuned against the dark style and is
   * still high-contrast on the light one.
   */
  const styleUrl =
    theme === 'snow-day'
      ? 'mapbox://styles/mapbox/light-v11'
      : 'mapbox://styles/mapbox/dark-v11';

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
        onToggleTheme={toggleTheme}
        // To swap the map: import a different component matching MapCanvasProps
        // and pass it as MapComponent={YourComponent}.
        // See components/MapCanvas/CONTRACT.md for the interface spec.
      />
    </PermissionGate>
  );
}
