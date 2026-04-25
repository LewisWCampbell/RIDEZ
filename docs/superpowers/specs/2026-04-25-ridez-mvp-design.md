# RIDEZ — MVP Design Spec

**Date**: 2026-04-25
**Status**: Approved (brainstorming) — pending implementation plan
**Author**: Lewis Campbell (with Claude)

---

## 1. Overview

RIDEZ is a Progressive Web App that turns a phone in a dash mount into a rally-car-style navigator. It captures live telemetry from the phone's sensors, overlays it on an OpenStreetMap base, and presents it through three feature tiers: **Basic** (free road HUD), **Rally** (paid co-driver tools), and a future **Race** tier (track timing, separate spec).

The app is **local-first**: it must function in areas with no cellular signal (forest stages, remote drives) by relying on cached map tiles, on-device pace-note generation, and the browser's built-in TTS engine. Account creation is optional and only required when a user upgrades to a paid tier.

### Goals

1. Ship a polished free-tier road HUD that demonstrates the visual design and sensor stack (portfolio).
2. Layer a Rally tier with pace notes, roadbook navigation, and stage timing — the differentiating "co-driver" experience that justifies a subscription (startup).
3. Build the foundation (sensor service, telemetry stream, sync layer, theme system) that the future Race tier and v2 features (crowdsourced hazards, social comparison) will plug into without rework.

### Non-goals (MVP)

- Race tier. Separate spec.
- Live crowdsourced hazard / police reports. The button is present but disabled; the data model is designed for it but the network is not built.
- Per-car performance-adjusted stage times.
- Voice recording / human co-driver pace-notes (recce mode). Pace notes are AI-generated from route geometry.
- Social leaderboards. Hints appear in UI ("Compare with friends — coming soon") but no backend.
- Native iOS / Android apps. PWA only.
- Geographies other than the US. International cameras and traffic are deferred.

---

## 2. User-Facing Modes

### 2.1 Ride Choice (mode selector)

Entry screen on app launch (when not in an active drive). Layout: **hero carousel** — one mode fills the screen at a time, swipe left/right or tap chevrons to flip. Bottom strip shows three dot indicators with tier labels and lock state. Single large `START DRIVE ▶` CTA per mode.

- Three tiers visible: **Basic** (unlocked), **Rally** (locked behind upgrade until purchased), **Race** (`SOON`, not selectable).
- Top bar: `RIDEZ` brand mark, theme toggle (sun/moon), account avatar / "sign in".
- The persistent tripmeter strip is **hidden** on this screen.
- Tapping `START DRIVE` on Basic enters the Basic HUD. Tapping a locked tier opens the upgrade flow (Stripe checkout via Supabase). Tapping Race shows a "Notify me" form.

### 2.2 Basic mode HUD

Layout: **split** — landscape orientation, fixed left column (~38% width) for data tiles, right column (~62%) for the map.

**Left column (top to bottom):**
- Speed: large `JetBrains Mono` numeric, `KM/H` label above. Hero element.
- Heading + G-X mini-tile pair (50/50 split).
- Speed-camera proximity callout (`📷 CAM 320m AHEAD`) — appears when a known camera is within 500m on the user's heading vector.
- Hazard report button — disabled (greyed out, "soon" copy).

**Right column:**
- MapLibre GL canvas with OSM vector tiles.
- Traffic flow overlay (color-coded road segments).
- Speed camera markers (red `📷` icons).
- Current position pin.

**Bottom strip (full width):**
- Persistent tripmeter: `TRIP · 12.4 km · 00:18:42 · RESET`. Always visible during driving modes.

### 2.3 Rally mode

Two switchable dashboards. A small icon in the top-right corner of the HUD toggles between them. Both use the split skeleton (data-heavy left, smaller map right) and share the same persistent tripmeter strip.

#### 2.3.1 Stage Rally dashboard (default for Rally mode)

Left column (~58%):
- **Stage header bar** — stage name (`SS3 · MORONI`), distance (`12.4 / 18.7 km`), and stage timer (`04:23.81`).
- **Corner countdown hero** — huge severity number (1–6 scale, e.g. `3`), direction word (`RIGHT`), modifiers (`tightens · don't cut`), distance to corner (`180m`). The severity number is the dominant visual element; color-graded (red 1 → green 6).
- **Pace-note ribbon** — horizontally scrolling sequence of the next 4–5 calls with the current one highlighted (`3R tight → 100 → 4L open → crest → 5R`).
- **Bottom strip** — speed, time delta vs target (split), G-force readout.

Right column (~42%):
- Stage map: the route polyline with the driven section solid and the upcoming section colored. Position pin. Tile cache lives in IndexedDB so this works offline.
- A small camera-proximity callout at the bottom corner.

#### 2.3.2 Roadbook dashboard

Left column (~52%):
- **Header bar** — waypoint number (`14 / 47`), name, total distance.
- **Tulip + distance hero** — large SVG tulip glyph for the current waypoint, alongside an oversized distance-to-next number (`2.40 KM`). Subtitle describes the action (`Right at junction · paved → gravel`).
- **Upcoming preview** — three small tulip glyphs with distances, showing the next few waypoints.
- **Bottom strip** — speed, heading, ETA to next checkpoint.

Right column (~48%):
- Route overview map: full route polyline, current waypoint highlighted (numbered ring), next waypoint outlined.

---

## 3. Feature Specifications

### 3.1 Phone telemetry

A single `SensorService` singleton owns all browser-sensor subscriptions and emits a normalized telemetry stream consumed by every HUD component.

**Inputs:**
- `navigator.geolocation.watchPosition` — lat, lon, speed, heading, altitude, accuracy.
- `DeviceMotionEvent` (`acceleration`, `accelerationIncludingGravity`, `rotationRate`) — accelerometer for G-meter.
- `DeviceOrientationEvent` — compass / device tilt.
- `WakeLock` API — keep screen on during drives.

**Permission model:**
- iOS Safari requires a user-gesture-triggered call to `DeviceMotionEvent.requestPermission()`. The first time the user enters any HUD mode, show a one-tap "Enable sensors" overlay. If denied, fall back gracefully — speed/heading still work via Geolocation, but G-meter is unavailable (show "—").
- Geolocation permission requested at the same moment. If denied, the app cannot run any drive mode and shows an explainer screen.

**Output:** a single observable `telemetry$` stream emitting `~10 Hz` samples of:
```ts
{
  ts: number,            // ms epoch
  lat: number, lon: number, accuracy: number,
  speedMps: number | null, headingDeg: number | null,
  altitudeM: number | null,
  gx: number | null, gy: number | null, gz: number | null,
}
```

**Units**: the telemetry stream is canonical SI (m/s, meters, degrees). A `UnitsService` converts at the display layer. Default unit system follows the browser locale: `en-US` defaults to imperial (mph, feet); everything else defaults to metric (km/h, meters). A manual toggle in Settings overrides and persists per-device. All HUD components must read the active unit system, never hardcode a unit.

> Note: the design mockups in this spec use km/h purely for visual consistency. US users will see mph by default.

### 3.2 Map rendering

- **Library**: MapLibre GL JS.
- **Tile source**: MapTiler free tier (OSM vector tiles).
- **Offline cache**: tiles for a user-selected region (default: 25 km radius around current position) cached to IndexedDB via the Workbox runtime cache + a custom MapLibre transformRequest hook. Cached tiles served when offline.
- **Style**: a custom MapLibre style derived from MapTiler's "streets" base, with palette overrides per active theme (dark / amber / light).

### 3.3 Traffic data

- **Source**: TomTom Traffic Flow API (free tier: 2,500 req/day).
- **Strategy**: poll the bounding box of the visible map at most once per 60 seconds during active driving. Render colored road segments as an overlay layer on top of the base map. Cache last response for ~5 minutes.
- **Failure mode**: silent fallback — if the API errors or rate-limits, hide the overlay; do not block the HUD.

### 3.4 Speed-camera & red-light-camera dataset

- **Sources**:
  - OpenStreetMap nodes tagged `highway=speed_camera` and `highway=traffic_signals` with `red_light_camera=yes`. Pulled via Overpass API at build time, packaged as a static JSON asset for the US.
  - Per-state DOT open data sets (where available, e.g. NYC, Chicago, DC). Manually curated CSV at build time, merged into the same JSON.
- **Storage**: shipped as a versioned JSON file (`/public/cameras/us-2026-04.json`) loaded into IndexedDB on first use; refreshed on app version bumps.
- **Lookup**: spatial index (R-bush) built on load; query for cameras within a heading-aligned cone in front of the user every position update.
- **Alert**: when a camera is within 500m and the user is moving toward it, show the camera callout in the HUD. No audio alert in MVP (avoids permission prompts and over-stimulation; opt-in audio is v2).

### 3.5 AI-generated pace notes (Rally mode)

A pure-client-side pipeline. Runs once when the user picks a route, then plays back during the drive.

**Inputs:**
- A route polyline (a sequence of `[lat, lon]` points). User picks this by entering start + finish addresses, optionally adding via-points. The Mapbox / MapTiler routing API returns the polyline.

**Pipeline:**
1. **Resample** the polyline to ~10m intervals.
2. **Curvature analysis**: at each point, compute the local turn radius from a 5-point sliding window. Detect corners where curvature exceeds a threshold.
3. **Corner classification**:
   - Severity 1–6 mapped from radius bands (1 = hairpin, 6 = flat-out kink). Bands tunable via a config object.
   - Direction (`LEFT` / `RIGHT`) from the cross product sign.
   - Modifiers detected from neighborhood: `tightens` (radius decreases through corner), `opens` (radius increases), `over crest` (elevation peak nearby), `into` (chained with next corner < 30m).
4. **Token sequence**: emit pace-note tokens in standard rally shorthand (e.g. `3R tightens 60 ! 4L`). The `!` is a "don't cut" cue when there's a hazard tag.
5. **TTS prerendering**: optional — generate audio via `SpeechSynthesisUtterance` at runtime (free, on-device) with a tunable voice and rate.

**Playback:**
- During the drive, the HUD watches the live position, looks ahead along the route, and plays each pace-note ~3 seconds before the corner (configurable lead time per speed).
- Visual countdown (severity number + direction + distance) updates continuously.

**Future extension hook**: a feature flag swaps the rule-based generator for an LLM-polished version (server-side route → text) without changing the playback layer.

### 3.6 Roadbook (Rally mode)

Generated from the same route input as pace notes, but produces tulip-style waypoints instead of corner calls.

- **Waypoints**: every junction where the route turns onto a different OSM way (`name` change, or `highway` class change, or angle delta > 30°).
- **Tulip glyph**: SVG generated procedurally per waypoint: an entering line from the south (the road you're on), a junction node, the exit direction colored in the tier accent, faded crossing roads in grey. Glyph rendered in real-time React component, no pre-rendering.
- **Distance display**: huge `JetBrains Mono` number for distance-to-next, decreasing live.
- **Surface change cues**: when the next OSM way has `surface=gravel` (etc.) and current is paved, append `paved → gravel` to the waypoint subtitle.

### 3.7 Stage timing (Rally mode)

- **Setup**: user defines a stage by tapping a start point and a finish point on the map. Optionally adds split points along the route.
- **Detection**: when the live position crosses the start geofence (5m radius circle), timer starts. Each split geofence records a split. Finish geofence stops the timer and saves the result to the trip log.
- **Display**: live timer in the stage header bar; deltas vs the user's previous best on the same stage shown in green/red.
- **Storage**: stage definitions and run history stored locally; sync to Supabase when signed in.
- **Out of scope MVP**: per-car handicap; comparison with other users (UI hints only — "Compare with friends" pill, disabled).

### 3.8 Persistent tripmeter

- A single bottom strip, ~22px high, present on every screen except Ride Choice.
- Displays `TRIP · {km} · {hh:mm:ss} · RESET`.
- `RESET` returns trip distance and time to zero. Long-press for confirmation.
- Tripmeter state survives app reload (IndexedDB-backed).
- When the user finishes a drive (returns to Ride Choice), trip is saved as a record in the trip log; the strip resets only on explicit user action.

### 3.9 Trip log

Every drive is recorded as a `Trip` record in IndexedDB:

```ts
type Trip = {
  id: string,                 // uuid
  startTs: number, endTs: number,
  mode: 'basic' | 'rally-stage' | 'rally-roadbook',
  routeId?: string,           // FK to a planned route, if any
  samples: TelemetrySample[], // raw 10 Hz stream, gzipped before sync
  stageRunIds?: string[],
  syncedAt?: number,
}
```

Trips are visible in a "Recent drives" list accessed from Ride Choice → Settings. Each can be replayed (mock telemetry on the HUD) or exported as GPX.

When the user is signed in and online, trips are pushed to Supabase via the sync service.

### 3.10 Hazard report button (placeholder)

- Visible in Basic and Rally HUDs in the bottom-left corner.
- Greyed out, copy reads `⚠ REPORT (soon)`. Tap shows a tooltip: "Crowdsourced hazard reports launch with Beta. Tap to join the waitlist."
- The data model includes a `HazardReport` table from day one so the network can light up without migration: `{ id, type: 'cop' | 'hazard' | 'closure', lat, lon, ts, reporterId, votes }`.

---

## 4. Visual Design System

### 4.1 Palette

Four named palettes, all built from the same three CSS custom properties (`--bg`, `--fg`, `--accent`, plus `--bg-2`, `--fg-2`, `--border`):

| Palette | bg | fg | accent | When |
|---|---|---|---|---|
| `classic-wrc` | `#0a0a0a` | `#ffffff` | `#e10600` | Default; flagship |
| `stealth-cyan` | `#020617` | `#ffffff` | `#22d3ee` | User-selected alt |
| `amber-night` | `#0d0905` | `#fde68a` | `#f59e0b` | Auto: night driving |
| `snow-day` | `#f4f4f5` | `#0a0a0a` | `#e10600` | Auto: bright sun |

A `ThemeService` switches the active palette via a single `data-theme` attribute on `<html>`. All component styles reference CSS custom properties, never hardcoded colors.

### 4.2 Typography

- **Primary sans**: `-apple-system`, `Helvetica Neue`, sans-serif fallback. For headings, labels, body copy.
- **Telemetry mono**: `JetBrains Mono`, `SF Mono`, monospace fallback. For all numeric readouts (speed, time, distance, G-force).
- **Weights**: 300 (display numerals), 600 (body), 900 (hero numerals, labels).
- **Tracking**: 2–3px letter-spacing on small uppercase labels (the `.lbl` class).

### 4.3 Day / night auto-switch

- A `ThemeService` reads sunrise/sunset times from a daylight-calculation library (suncalc) using the user's current location.
- Two preference modes the user picks in Settings:
  - **Auto (default)**: daytime → `snow-day`, nighttime → `amber-night`. Switch points are sunrise + 30 min and sunset − 30 min.
  - **Always dark**: daytime → `classic-wrc`, nighttime → `amber-night`. For users who never want a light theme.
- The theme toggle in the top bar (sun/moon icon) lets the user manually override the current theme until the next auto-switch boundary.
- `stealth-cyan` is opt-in only — selectable in Settings, never auto-applied.

### 4.4 Component library

A small set of reusable React components, each scoped to one purpose:

- `<Tile>` — a labeled value tile with the left accent bar.
- `<HeroNumber>` — large mono numeric (speed, distance, time).
- `<CornerHero>` — severity number + direction + distance composition.
- `<PaceNoteRibbon>` — horizontally scrolling note sequence.
- `<TulipGlyph>` — procedurally-generated SVG waypoint icon.
- `<MapCanvas>` — MapLibre wrapper with telemetry-driven camera follow.
- `<Tripmeter>` — bottom strip.
- `<TopBar>` — brand + theme toggle + account.

---

## 5. Architecture

**Style**: local-first PWA with optional cloud sync. The application functions fully offline once installed and tile-cached.

```
┌─────────────────────────────────────────────────────────────┐
│  Browser (PWA)                                              │
│                                                             │
│  ┌──────────────┐   ┌──────────────┐   ┌──────────────┐     │
│  │ SensorService│──▶│  telemetry$  │──▶│ HUD Components│    │
│  └──────────────┘   └──────────────┘   └──────────────┘     │
│                            │                                │
│                            ▼                                │
│  ┌────────────────────────────────────────────────────────┐ │
│  │ IndexedDB (Dexie)                                      │ │
│  │  trips · routes · paceNotes · stageRuns · cameras      │ │
│  │  tileCache · settings · syncQueue                      │ │
│  └────────────────────────────────────────────────────────┘ │
│                            │                                │
│                            │ (when signed in + online)      │
│                            ▼                                │
│  ┌──────────────┐   ┌──────────────┐                        │
│  │ SyncService  │──▶│ Supabase API │                        │
│  └──────────────┘   └──────────────┘                        │
│                                                             │
│  Map: MapLibre GL  |  TTS: SpeechSynthesis                  │
│  Traffic: TomTom   |  Tiles: MapTiler                       │
└─────────────────────────────────────────────────────────────┘
                             │
                             ▼
                    ┌─────────────────┐
                    │   Supabase      │
                    │  Postgres       │
                    │  Auth           │
                    │  Stripe webhook │
                    └─────────────────┘
```

### 5.1 Components (client)

| Component | Responsibility | Inputs | Outputs |
|---|---|---|---|
| `SensorService` | Subscribe to all browser sensors, emit normalized telemetry | Permission state | `telemetry$` |
| `MapService` | Manage MapLibre instance, follow telemetry, draw overlays | `telemetry$`, theme | Map render |
| `RouteService` | Plan routes, fetch polylines from MapTiler routing | User input | `Route` records |
| `PaceNoteGenerator` | Polyline → pace-note token sequence | `Route` | `PaceNote[]` |
| `RoadbookGenerator` | Polyline → tulip waypoint sequence | `Route` | `Waypoint[]` |
| `TtsService` | Wrap `SpeechSynthesis`, manage queue and lead-time | Pace-note + position | Audio |
| `CameraIndex` | Spatial lookup of speed/red-light cameras | Position + heading | Alerts |
| `TripRecorder` | Buffer telemetry, persist as Trip | `telemetry$` | IDB writes |
| `SyncService` | Push local data to Supabase when signed in + online | IDB queue | Network |
| `ThemeService` | Compute active palette from sunrise/sunset + override | Position, settings | `data-theme` |
| `AuthService` | Wrap Supabase auth (Apple, Google, magic-link) | User action | Session |
| `BillingService` | Stripe checkout via Supabase Edge Function | Tier upgrade | Subscription |

### 5.2 Backend (Supabase)

**Postgres tables (with RLS):**
- `users` — Supabase-managed, plus `tier` (`'basic' | 'rally' | 'race'`), `stripe_customer_id`.
- `trips` — synced trip records. `(user_id, id)` primary key, append-only.
- `routes` — user's planned routes.
- `stage_definitions` — start/split/finish geofences.
- `stage_runs` — recorded times against a stage definition.
- `hazard_reports` — placeholder, RLS denies all writes in MVP. Schema only.
- `subscriptions` — Stripe sub state, updated by webhook.

**Edge functions:**
- `stripe-webhook` — receives Stripe events, updates `subscriptions` and `users.tier`.
- `create-checkout-session` — initiates Stripe Checkout for a tier upgrade.

### 5.3 Data flow — example: pace-note playback

1. User picks route in Ride Choice → Rally → "Plan stage". Enters start/finish.
2. `RouteService` calls MapTiler routing API, gets polyline, persists `Route` record locally.
3. `PaceNoteGenerator` runs the rule pipeline → `PaceNote[]`. Persists alongside route.
4. User taps `START DRIVE`. App enters Stage Rally HUD.
5. `SensorService` starts emitting `telemetry$` at 10 Hz.
6. HUD subscribes to telemetry, computes distance-to-next-corner against the route, updates the corner countdown.
7. `TtsService` watches the same projection; when distance < (lead_seconds × current_speed), plays the upcoming note via `SpeechSynthesis`.
8. `TripRecorder` buffers all samples; on drive end, writes a `Trip` record.
9. If signed in, `SyncService` queues the new `Trip` for upload; succeeds on next online window.

### 5.4 Offline behavior

- Tiles for the current map view + a 25km radius pre-cache the moment the user has connectivity, stored in Workbox's runtime cache.
- All HUD modes function with no network: positioning is GPS-only, pace notes are pre-generated, TTS is on-device, trip data writes locally.
- Traffic overlay disappears silently when offline (no error, no nag).
- On reconnect, `SyncService` flushes any queued writes.

### 5.5 Auth model

- **Anonymous**: Basic mode works fully without login. Trip data is local-only.
- **Optional sign-in**: after the first completed drive, a "Save your trips across devices" CTA appears (one time, dismissible). Sign-in providers: Apple, Google, email magic-link (all via Supabase Auth).
- **Required for paid tiers**: tapping `UPGRADE` on Rally redirects to sign-in if not authenticated, then to Stripe Checkout.
- **Tier resolution**: `users.tier` is the source of truth. The client gates Rally-mode features on tier. Server-side never trusts the client; Stripe webhook is the only mutation path.

### 5.6 Sync conflict policy

The data model is dominated by append-only records (trips, stage runs, telemetry samples), so conflicts are rare by construction. The policy:

- **Append-only data** (trips, stage runs, hazard reports): no conflict possible. Each record has a client-generated UUID; server inserts are idempotent on `(user_id, id)`.
- **Mutable data** (routes, stage definitions, settings): last-write-wins by `updated_at` timestamp. Each record carries an `updated_at` written by the client; sync compares and the newer value wins.
- **User profile / tier**: server is always authoritative. The client never writes `users.tier` directly — only the Stripe webhook does. The client reads tier from session on each app open.

This is intentionally simple. It works because there is one user per account and no real collaborative editing.

### 5.7 Payments

- Stripe subscription product per paid tier (Rally; Race added later).
- Pricing decided post-MVP — checkout button copy is generic until then ("Upgrade to Rally").
- Apple Pay / Google Pay enabled in Stripe Checkout (free, default).
- Webhook updates `subscriptions` table + `users.tier` field.

---

## 6. Tech Stack

| Layer | Choice |
|---|---|
| Frontend framework | Next.js 15 (App Router) + React + TypeScript |
| Styling | CSS Modules + CSS custom properties for theming |
| State | Zustand (UI state) + React Query (server state) |
| Map | MapLibre GL JS |
| Map tiles | MapTiler (free tier) |
| Traffic | TomTom Traffic Flow API (free tier) |
| Speed-camera dataset | OSM Overpass + curated US state DOT data, packaged as static JSON |
| TTS | Browser `SpeechSynthesis` API |
| On-device DB | Dexie (IndexedDB wrapper) |
| Backend | Supabase (Postgres, Auth, Edge Functions) |
| Auth providers | Apple, Google, Email magic-link |
| Payments | Stripe (via Supabase Edge Function) |
| PWA / offline | next-pwa + Workbox |
| Hosting | Vercel (frontend) + Supabase (backend) |
| Geometry / sun | Turf.js, suncalc |

---

## 7. Out of Scope (MVP) — explicit list

| Item | Status |
|---|---|
| Race tier (lap timing, sectors, traction circle) | Separate spec |
| Live crowdsourced hazard / police reports | UI placeholder only; data model present |
| Per-car performance handicap on stage times | v2 |
| Voice-recorded co-driver pace notes (recce mode) | v2 |
| Social leaderboards / friend comparisons | v2; UI hints only |
| Native iOS / Android apps | v3, only if PWA ceiling is hit |
| International (non-US) speed-camera data | v2 |
| OBD-II / external sensor integration | v2 |
| Audio alerts for speed cameras | v2 (opt-in) |
| LLM-polished pace notes | v2 (feature flag scaffolded) |

---

## 8. Testing Strategy

**Unit tests** (Vitest):
- `PaceNoteGenerator`: deterministic — feed canned polylines, assert exact token output. The pace-note grammar must not regress.
- `RoadbookGenerator`: same approach — canned routes, assert waypoint list.
- `CameraIndex`: spatial query correctness on a fixture dataset.
- `ThemeService`: sunrise/sunset boundary logic at fixed timestamps and locations.
- `SyncService`: queue ordering, last-write-wins resolution.
- `UnitsService`: locale defaults, conversions.

**Component tests** (Vitest + Testing Library):
- HUD components rendered against a mocked `telemetry$` stream — assert correct readouts at each tick.
- `<TulipGlyph>`: snapshot tests on a representative set of waypoint shapes.
- `<CornerHero>`: severity color grading at each band.

**Integration tests** (Playwright):
- Cold load → grant permissions (mocked) → enter Basic mode → simulate driving via injected telemetry → assert speed display, camera alert, trip recorded in IDB.
- Plan a route → generate pace notes → enter Stage Rally HUD → simulate driving along route → assert TTS calls fire at correct positions.
- Sign in via magic-link (mocked Supabase) → drive → confirm trip syncs.
- Offline test: disable network mid-drive, assert HUD continues, traffic disappears silently, sync queue grows; re-enable, assert flush.

**Manual device testing** (no substitute):
- iOS Safari + iOS Chrome on a real iPhone in a real dash mount, on a real drive (highway + twisty road) — verify sensor accuracy, screen-on, performance.
- Android Chrome on a Pixel and a Samsung — sensor parity check.
- A 30-minute airplane-mode drive on pre-cached tiles — verify offline promise.

**Out of scope for MVP**: load testing of Supabase (free tier is fine for early users), formal accessibility audit (commit to WCAG 2.1 AA but not formally tested in MVP).

---

## 9. Open Questions

These are resolvable during implementation, not blockers for the plan.

- Pricing point for Rally tier (placeholder copy in checkout button until decided).
- Exact severity-radius bands for the pace-note classifier — needs tuning runs on real roads.
- Default lead time for TTS playback (3 seconds is a starting guess; speed-adaptive formula likely better).
- Whether to ship the Stealth Cyan palette as a manual-only theme or include it in the auto-switch rotation.
- Region size for offline tile pre-cache (25km radius is a starting default).

---

## 10. Success Criteria

The MVP is shippable when:

1. A user can install the PWA on iOS and Android, grant sensor permissions, and complete a 10-minute Basic-mode drive that records a trip and shows correct speed, heading, G-force, and at least one accurate speed-camera proximity alert.
2. A user can plan a route, generate pace notes, and have them spoken via TTS at the correct corners on a real drive.
3. A user can define a stage, drive it twice, and see the second-run delta against the first.
4. A user can sign in via Apple, Google, or magic-link, and see their trips synced to a second device.
5. A user can complete a Stripe Checkout to upgrade to Rally, and the new tier unlocks immediately.
6. The app survives 30 minutes of driving in airplane mode (with pre-cached tiles) without crashing or losing data.
