# RIDEZ — Project State Checkpoint

> Living snapshot of the current architecture, deployed services, layout,
> and recent decisions. Update opportunistically; refresh after major
> shape changes. Optimized for re-entry after a `/compact`.

## What it is

PWA road-driving HUD. Live phone sensors → glass + neon Tokyo-drift HUD
overlaid on a Mapbox map. Pulls "fun driving roads" from a partner-built
spatial backend, scores user driving against them.

## Stack

- **Frontend** — Next.js 16 (App Router) + React 19 + TypeScript strict.
  Mapbox GL JS for the map, Zustand for state, Dexie for IDB. Deployed
  to Vercel at `https://ridez-nine.vercel.app` (`LewisWCampbell/RIDEZ`,
  branch `main`).
- **Backend** — FastAPI (Python) at `LewisWCampbell/information-systems-final-project`,
  in `road-intelligence-pipeline/`. Deployed to Railway. Provides
  `GET /api/v1/routes/search` and `POST /api/v1/routes/sync` (on-demand
  area scan).
- **Database** — Supabase Postgres with the PostGIS extension enabled in
  the `extensions` schema. Connection string includes
  `?options=-c%20search_path%3Dpublic%2Cextensions` so the API can find
  the `geometry` type. The Railway service's `DATABASE_URL` env var
  carries this URL.
- **Partner repo policy** — never commit to `LewisWCampbell/information-systems-final-project`
  without explicit user approval. RIDEZ commits flow normally.

## Required env vars (Vercel + Railway)

- `NEXT_PUBLIC_MAPBOX_TOKEN` — public Mapbox token (Vercel)
- `NEXT_PUBLIC_ROAD_INTEL_URL` — Railway base URL ending in `/api/v1` (Vercel)
- `DATABASE_URL` — Supabase pooler URL with `%23` for `#` in password and
  the `?options=...search_path=public,extensions` suffix (Railway)

## Sensor & state architecture

```
SensorService (services/SensorService.ts)
├── Geolocation watch        → emits TelemetrySample (~1Hz)  → useTelemetry
├── DeviceMotionEvent        → emits MotionSample (~30Hz)    → useMotion
├── DeviceOrientationEvent   → emits OrientationSample       → useOrientation
└── Wake Lock                → state observable              → BasicHud pill

AppShellProvider (app/_providers/AppShell.tsx)
- Wires sensors → stores
- snapToRoad: telemetry × visible road-intel routes → useCurrentRoad
- driver score: motion × current road → useDriverScore (publish throttled to 3s)
- Records (max G, hits, scored-road time) update every motion sample

MapCanvas
- Mapbox map, follows GPS unless user pans (movestart with originalEvent
  flips followingRef off; tapping GeolocateControl flips it back via
  `trackuserlocationstart`)
- Fetches scored roads on moveend (400ms debounced) → renders as colored
  line layer + pushes parsed routes into useRoadIntelRoutes
- Registers a scan() handler in useMapControl so the bottom-bar
  ScanButton can trigger /routes/sync without a ref to MapCanvas
```

## Stores

- `useTelemetry` — latest 1Hz GPS sample (lat/lon/speed/heading/altitude/g*)
- `useMotion` — latest ~30Hz motion sample (gx/gy/gz)
- `useOrientation` — latest device orientation (alpha/beta/gamma)
- `useTripmeter` — distance + start time
- `useDriverScore` — `{score, tier, onScoredRoad, maxG, topCornerG, gEvents,
  tripStartTs, secondsOnScoredRoads}`. `resetTrip()` zeroes records.
- `useCurrentRoad` — snapped scored road or null
- `useRoadIntelRoutes` — parsed routes for snap-to-road
- `useMapControl` — `{ scan, setScan }` bridge for the SCAN button
- `useSettings` — persisted user prefs (Dexie-backed)

## HUD layout (current)

```
┌──────────────────────────────────────────────────────────┐
│ TRIP 0.4 km · 00:01:23  ━━━ accel sparkline ━━━  RESET   │  top tripmeter
├──────────────────────────────────────────────────────────┤
│ ┌──────────────────────────┐                             │
│ │ BASIC · LIVE  GPS·MOT·WK │                             │
│ ├──────────────────────────┤                             │
│ │ MULHOLLAND DR · ★ 88     │ (only when on scored road)  │
│ ├──────────────────────────┤                             │
│ │ ⚠ REPORT HAZARD          │  big red disabled CTA       │
│ │   coming soon            │                             │
│ └──────────────────────────┘                             │
│                                                          │
│              [   FULL-BLEED MAP   ]                      │
│                                                          │
│              [📷 CAM 320m]   ← when active               │
│ ┌────┬───────┬──────┬────────┬────────┬──────┐           │
│ │HEAD│G-FORCE│ SCAN │HORIZON │RECORDS │RATING│  bottom   │
│ │  E │  ●    │ 📡   │ ⊙ +5°  │MAX 0.84│  87  │  bar      │
│ └────┴───────┴──────┴────────┴────────┴──────┘           │
└──────────────────────────────────────────────────────────┘
```

- **Tripmeter** (top): TRIP label, distance, time, accel sparkline (cyan
  when accelerating / red when braking), RESET (resets distance + time
  + driver-score records together).
- **Top-left status column**: status pills (GPS/MOTION/WAKE), road
  banner when snapped to a scored road, big red HAZARD button (disabled,
  "coming soon").
- **Bottom bar** (88px tall, single row, no-wrap in landscape): six
  glass tiles in this order — HEADING, G-FORCE, SCAN, HORIZON, RECORDS,
  RATING. Wraps in portrait.
- **HORIZON tile**: dual gauge — circular dial (roll only) + vertical
  pitch tape (±30° visible window). Auto-calibrates on 2-second stillness;
  tap dial to recalibrate.
- **DRIVER RATING tile**: tier-driven colors (cruising gray / driving
  cyan / in_zone pink / sending accent-red w/ pulse). Updates every 3s.
- **TRIP RECORDS tile**: MAX G / TOP / HITS / ROADS, neon-pink edge.
- **SCAN button**: animated radar icon (sweep speeds up while scanning).

## Color tokens (app/globals.css)

- `--accent: #e10600` brand red
- `--neon-cyan: #00f0ff`
- `--neon-pink: #ff0080`
- `--good: #22c55e`
- `--warn: #fbbf24`
- Theme switching via `data-theme` on html (classic-wrc default)

## Driver-score formula

```
gMag = √(gx² + gy²)
engagement = clamp(gMag / 1.0, 0..1)

if on scored road:  target = engagement × road.total_score
else:               target = engagement × 50

ema(α=0.15) running on every motion sample (~30Hz)
publish to store every 3 seconds (throttled to keep digit calm)

tier:  0-29 cruising  30-64 driving  65-84 in_zone  85+ sending
```

## Calibration / orientation handling (PitchRoll)

- `screen.orientation.angle` → remap beta/gamma so user-pitch always =
  rotation around the screen-horizontal axis (works in any orientation).
- After 2-second stillness window with variance < 1.5°², capture the
  rolling mean as zero offset. All displayed pitch/roll is relative to
  that pose. Orientation change invalidates calibration; tapping the
  dial re-fires it.

## Map swappability

`MapCanvasProps = { position, styleUrl }` is the contract. BasicHud
accepts `MapComponent?: React.ComponentType<MapCanvasProps>` so a
partner can drop in a different renderer. See
`components/MapCanvas/CONTRACT.md` for the full spec.

## Known issues / things to watch

- iOS Safari frequently leaves Geolocation `heading` null even when
  moving. HeadingGauge shows "iOS hides heading" hint when this happens.
- Wake Lock auto-releases on tab hide; SensorService re-acquires on
  visibilitychange when `wakeLockWanted` flag is set.
- Bottom bar wraps to two rows on narrow portrait phones. Acceptable
  for now; could shrink tiles further if needed.
- E2E test: use `rm -rf .next && npm run test:e2e` after layout changes;
  Next.js cold-start compile can stretch past timeouts on warm-cached
  failures.
- Pre-existing eslint warning on `_rec` in `tests/unit/TripRecorder.test.ts` —
  not blocking, ignored.

## Recent commits (latest 12 on `main`)

```
7d0a8e4 ui(scan): add a radar icon to the SCAN AREA button
42019b2 ui(horizon): dial reacts to roll only — pitch lives in the tape
1c2755b feat(horizon): add a pitch tape next to the dial
91c1caa fix(horizon): auto-calibrate to mounted/holding pose, tap to redo
73e596a fix(horizon): remap pitch/roll for landscape orientation
d71d150 ui(hud): move records + rating from top-right into bottom bar
b420a45 ui(rating): throttle visible rating to once every 3s
b48a611 fix(hud): bottom bar is now an actual bar, not floating overlays
4df2b15 ui(hud): records panel sits next to rating in top-right
bedca7d feat(hud): consolidate gauges into a single bottom bar + big hazard button
a070667 feat(hud): throttle readouts, accel into top bar, records as corner panel
8fd5a3b style(hud): smaller tiles + tokyo-drift neon over olds-mobile chrome
```

## Conventions

- Conventional commits (`feat:`, `fix:`, `ui:`, `style:`, `test:`).
- **No `Co-Authored-By: Claude` trailer in commits** — user explicitly
  requested commits show no Claude footprint.
- `npm run typecheck && npm test && rm -rf .next && npm run test:e2e && npm run build`
  before any commit that touches the HUD layout or adds a new route.
  **`npm run build` is required** — Vercel runs `next build` and it
  catches Next.js 16 errors (e.g. missing `<Suspense>` around
  `useSearchParams`, prerender bailouts) that the other checks miss.
- Hex colors live only in `app/globals.css` and the partner-repo theming;
  components reference design tokens.

## Verification commands

```bash
npm run typecheck
npm test
rm -rf .next && npm run test:e2e
npx eslint .
npm run build
```

All should be green except the one pre-existing `_rec` warning.
