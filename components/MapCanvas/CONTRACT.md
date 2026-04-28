# Map Component Contract

This document specifies the interface a Map component must implement to be used as the map renderer in the RIDEZ HUD. Match this interface and you can swap our default Mapbox-based MapCanvas for any alternative (Google Maps, Leaflet, MapLibre, custom WebGL, etc.).

## TL;DR

Build a React component that:

1. Accepts `MapCanvasProps` (defined below)
2. Fills its container (100% width, 100% height)
3. Updates as `position` changes

Then the integrator does:

```tsx
import { BasicHud } from '@/components/BasicHud';
import { YourMap } from './your-map';

<BasicHud
  MapComponent={YourMap}
  mapStyleUrl="..."
  unitSystem="imperial"
  cameraDistanceMeters={null}
  cameraType="speed"
/>
```

That's it. No edits to BasicHud, no edits to AppShell, no edits to our state stores.

## Required interface

```ts
export type MapCanvasProps = {
  /**
   * Current user position. null means we have no GPS fix yet — your map
   * should render its default state (e.g. last-known location, a default
   * city, or a "waiting for GPS" overlay).
   *
   * - lat: WGS84 latitude in degrees
   * - lon: WGS84 longitude in degrees
   * - headingDeg: compass heading in degrees, [0, 360). null when unknown
   *   (iOS Safari frequently hides this even when moving). When null,
   *   keep the map's current bearing (don't snap to north).
   */
  position: { lat: number; lon: number; headingDeg: number | null } | null;

  /**
   * Map style identifier. For Mapbox, this is a `mapbox://styles/...` URL
   * or full HTTPS style.json URL. For your implementation, treat this as
   * an opaque string — pass it to your renderer however makes sense.
   * If your map doesn't have styleable themes, ignore this prop.
   */
  styleUrl: string;
};

export type MapComponent = React.ComponentType<MapCanvasProps>;
```

## Behavioral expectations

These aren't enforced by code — they're the contract:

1. **Fill the container.** Your component is rendered inside a `<div>` that fills the available HUD area (sized via CSS — minus the top tripmeter strip). Use `width: 100%; height: 100%;` or equivalent. The HUD breaks if your map is smaller than its container.

2. **Top-down view by default.** The HUD is designed for an overhead map. If your renderer supports tilt/pitch, default to flat (pitch 0).

3. **Direction of travel = up.** When `position.headingDeg` is non-null, rotate the map so the user's direction of travel points toward the top of the screen (bearing follows heading). When heading is null, leave bearing as-is.

4. **Smooth transitions.** When `position` updates (typically every 1s), animate to the new position over ~500ms rather than snapping. Avoid janky jumps.

5. **Auto-locate.** Mapbox's GeolocateControl handles this for our default. If your renderer has an equivalent, enable it on mount and auto-trigger so the map centers on the user without manual interaction. The user has already granted location permission by the time your component renders (the PermissionGate handles that upstream).

6. **User-location marker.** Show a visible indicator at the user's current position. Our default uses Mapbox's `GeolocateControl` with the puck recolored to brand red via global CSS (see `app/globals.css`, `.mapboxgl-user-location-*` rules). If you build your own marker, use `var(--accent)` for color consistency, or expose your own CSS classes for theming.

7. **Don't block the UI.** The map can be slow to initialize — render *something* immediately (a placeholder, a tile of the default view, anything) so the user doesn't see blank space.

8. **Cleanup on unmount.** If your renderer instantiates a long-lived map object (Mapbox does), tear it down in a useEffect cleanup. Our HUD mounts/unmounts on route navigation.

9. **`'use client'` directive.** Next.js App Router requires this at the top of any file using browser APIs. Include it.

10. **No telemetry side-effects.** Your component should be a pure renderer. Don't write to our state stores (`useTelemetry`, `useTripmeter`, `useSettings`). Don't call our services. Just receive `position` via props and render.

## Where the position data comes from

You don't need to read our state stores. The HUD's parent (`AppShellProvider`) subscribes to the SensorService telemetry stream, writes the latest sample into `useTelemetry`, and `BasicHud` extracts `{ lat, lon, headingDeg }` from that sample to pass to your component as `position`. You only see what's in the prop.

If for some reason you need access to additional sensor data (altitude, accuracy, motion), open an issue — we'll either expand `MapCanvasProps` or expose a separate hook.

## Reference implementation

Our default `MapCanvas` uses Mapbox GL JS:

```
components/MapCanvas/
├── index.tsx           # main component
├── index.module.css    # CSS module (.map { width: 100%; height: 100%; })
```

Read it for an example of how to wire `position`, animate to new positions, and handle cleanup.

## CSS

The HUD doesn't dictate how you style the map internals. The container provided by BasicHud has `position: absolute; inset: 0;` so your component can use absolute or fixed positioning inside it freely.

If your renderer needs global CSS (e.g. Mapbox ships a stylesheet), import it at the top of your component's file:

```tsx
import 'your-renderer/dist/styles.css';
```

Next.js will bundle it.

## Performance notes

- The HUD updates `position` every time a new GPS sample arrives, typically 1Hz on most phones. Your component should handle 1Hz updates without re-instantiating the map.
- Use refs to hold the map instance across renders (don't recreate on every prop change).
- Subscribe to `position?.lat`, `position?.lon`, `position?.headingDeg` individually as effect deps — don't include the `position` object itself (object identity changes every render).

## Questions / when in doubt

- Don't change the `MapCanvasProps` interface without coordinating
- Don't read our state stores from the map component
- Don't render anything outside the container (no fixed overlays — use the existing HUD slots for that)
- Treat the integration as "build a leaf component and drop it in"

That's the whole contract. Build any map you want, ship it, we slot it in.
