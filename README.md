# RIDEZ

Phone-as-rally-navigator. PWA for road and (later) rally driving.

This repo currently ships **Milestone 1**: free-tier Basic mode (live HUD + map + speed cameras + traffic + offline tile cache). Rally mode, auth, sync, and Stripe are tracked in subsequent milestones.

## Develop

```bash
npm install
cp .env.local.example .env.local   # add MapTiler + TomTom keys
npm run build:cameras:offline      # generate /public/cameras/la-oc-*.json from curated CSV (no network)
npm run dev
```

Open `http://localhost:3000`.

## Tests

```bash
npm test           # vitest unit + component
npm run test:e2e   # Playwright simulated drive
npm run typecheck
```

## Build a real camera dataset

`npm run build:cameras` (online — fetches from OSM Overpass plus the curated CSV in `data/`).

## Documentation

- Spec: [docs/superpowers/specs/2026-04-25-ridez-mvp-design.md](docs/superpowers/specs/2026-04-25-ridez-mvp-design.md)
- M1 plan: [docs/superpowers/plans/2026-04-25-ridez-m1-basic-mode.md](docs/superpowers/plans/2026-04-25-ridez-m1-basic-mode.md)
