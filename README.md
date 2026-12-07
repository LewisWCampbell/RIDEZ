<p align="center">
  <img src="docs/readme/landing.jpg" alt="RIDEZ landing screen: neon R logo, live HUD preview with speed, compass, G-meter and driver score" width="360">
</p>

<p align="center">
  <a href="https://ridez.mobi"><img alt="Live app" src="https://img.shields.io/badge/%E2%96%B6_Open_the_live_app-ridez.mobi-e5322d?style=for-the-badge&labelColor=0a0a0a"></a>
  <img alt="Next.js 16" src="https://img.shields.io/badge/Next.js-16-f8f8f8?style=for-the-badge&labelColor=0a0a0a&logo=nextdotjs&logoColor=white">
  <img alt="React 19" src="https://img.shields.io/badge/React-19-61dafb?style=for-the-badge&labelColor=0a0a0a&logo=react&logoColor=61dafb">
  <img alt="TypeScript strict" src="https://img.shields.io/badge/TypeScript-strict-3178c6?style=for-the-badge&labelColor=0a0a0a&logo=typescript&logoColor=white">
  <img alt="Mapbox GL" src="https://img.shields.io/badge/Mapbox_GL-map-4264fb?style=for-the-badge&labelColor=0a0a0a&logo=mapbox&logoColor=white">
  <img alt="PWA" src="https://img.shields.io/badge/PWA-installable-f4c430?style=for-the-badge&labelColor=0a0a0a&logo=pwa&logoColor=white">
</p>

<h3 align="center">Your phone, turned into a rally navigator.</h3>

<p align="center">
RIDEZ is an installable driving HUD that reads your phone's GPS and motion sensors live, puts speed, heading and G-force on a glass-and-neon dashboard over a Mapbox map, and highlights the best driving roads around you. When you're on one of them, it scores how well you're driving it.
</p>

<p align="center"><b><a href="https://ridez.mobi">Try it at ridez.mobi</a></b>: open it on a phone, add it to your home screen, and launch from the icon.</p>

<br>

## What it does

- **Live HUD from raw phone sensors.** Geolocation, `DeviceMotion` and `DeviceOrientation` stream into a typed sensor service at about 1 Hz for position and about 30 Hz for motion. The HUD shows speed, heading, a G-force meter, a rev-counter style gauge and a trip meter, and holds a screen Wake Lock while you drive.
- **Scored "fun roads" overlay.** As you pan, the map fetches roads in view from a FastAPI + PostGIS road-intelligence service and colors them green to red by curvature and elevation score. Tap one for its breakdown, or scan a new area on demand.
- **Snap-to-road and a driver score.** Each GPS fix is matched to the nearest scored road within 30 m. While you're on one, motion data is turned into a live driver score that's capped by that road's quality, so a great drive on a dull road can't outscore a good drive on a great one.
- **Drive recap and video export.** Every drive is recorded locally. The recap replays it as an animated, G-aware clip on a canvas and exports it to MP4 or WebM with the browser's own `MediaRecorder`, no video libraries.
- **Speed cameras, traffic and offline.** Camera alerts from a spatially indexed dataset (R-tree via `rbush`), TomTom traffic, and an offline tile cache so the map keeps working in canyon dead zones.
- **Built for the car.** Installable PWA with fullscreen and safe-area handling, a guided setup checklist, a first-run spotlight tutorial, day/night theming from sun position, and optional Spotify controls.

<br>

## Architecture

```
 Phone sensors                               Road-intelligence API (FastAPI + PostGIS)
 ─────────────                               ────────────────────────────────────────
 Geolocation  ~1 Hz ─┐                        GET  /routes/search?bbox   scored roads in view
 DeviceMotion ~30 Hz ┼─▶ SensorService        POST /routes/sync          scan a new area
 Orientation        ─┤        │                          ▲
 Wake Lock          ─┘        ▼                          │ 400 ms debounced on map move
                     Zustand stores ◀──── MapCanvas (Mapbox GL) ──────────────┘
                     telemetry · motion ·        │
                     orientation · road          ▼
                              │             snapToRoad (≤ 30 m)  ──▶  current road
                              ▼                                          │
                     AppShell provider  ──────────────────────────▶  driver score
                              │
                     ┌────────┴─────────┬──────────────────┐
                     ▼                  ▼                  ▼
                 Basic HUD        TripRecorder (Dexie)   Drive recap ─▶ canvas replay ─▶ MP4/WebM
```

The app is local-first: telemetry never leaves the device. Only the map's bounding box is sent to the road-scoring API.

<br>

## Engineering notes

- **Stack:** Next.js 16 (App Router), React 19, TypeScript in strict mode, Mapbox GL JS, Zustand for state, Dexie on IndexedDB for recorded drives, `rbush` for spatial queries, `suncalc` for day/night.
- **Testing:** 124 Vitest unit and component tests cover the sensor math, snap-to-road, replay timeline and export, stores and services, plus a Playwright end-to-end test that drives a simulated route through the HUD.
- **Scale:** about 13.6K lines of TypeScript across 177 files and 230 commits, built from a written spec and milestone plan (see [`docs/`](docs/)).
- **Deployed** on Vercel at [ridez.mobi](https://ridez.mobi). The road-scoring API runs on Railway against Supabase Postgres with PostGIS.

<br>

## Run it locally

```bash
npm install
cp .env.local.example .env.local      # add a Mapbox public token and a TomTom key
npm run build:cameras:offline         # build the camera dataset from the curated CSV
npm run dev                           # http://localhost:3000
```

```bash
npm test           # Vitest unit + component tests
npm run test:e2e   # Playwright simulated drive
npm run typecheck
```

The scored-roads overlay is optional. Leave `NEXT_PUBLIC_ROAD_INTEL_URL` blank and everything else works. Full setup, including the backend, is in [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md).

<br>

## Credits

Built by [Lewis William Campbell](https://lewiswcampbell.com). The road-intelligence scoring backend was built by my project partner, Matthew Becker ([@mattbecker03](https://github.com/mattbecker03)), for our shared Information Systems final project. This repository is the frontend app, sensor pipeline, driver scoring, replay system and deployment.

<sub>Source is published for portfolio review. All rights reserved unless a license is added.</sub>
