# RIDEZ: development guide

Phone-as-rally-navigator. PWA for road and (later) rally driving.

This repo currently ships **Milestone 1**: free-tier Basic mode (live HUD + map + speed cameras + traffic + offline tile cache). Rally mode, auth, sync, and Stripe are tracked in subsequent milestones.

## Develop

```bash
npm install
cp .env.local.example .env.local   # add Mapbox + TomTom keys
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

## Road Intelligence overlay (optional)

The HUD can overlay scored "fun driving roads" on the map, fetched from a
companion FastAPI backend (`information-systems-final-project/road-intelligence-pipeline/`).
Roads are colored green → amber → red by their `total_score` (70-100), and
clicking one shows a popup with curvature + elevation breakdowns.

### Run the backend locally

```bash
cd information-systems-final-project/road-intelligence-pipeline

# 1. Bring up PostGIS via Docker
docker-compose up -d

# 2. Install Python deps
pip install -e .

# 3. Populate the database for your region (defaults to LA)
python scripts/sync_to_db.py

# 4. Start the API
uvicorn road_intel.main:app --reload --host 0.0.0.0 --port 8000
```

API will be at `http://localhost:8000/api/v1`. Verify with `curl http://localhost:8000/`.

### Wire it to the frontend

In `.env.local`:

```
NEXT_PUBLIC_ROAD_INTEL_URL=http://localhost:8000/api/v1
```

Restart `npm run dev`. As you pan the map, the frontend hits
`GET /routes/search?min_lat=..&max_lat=..&min_lon=..&max_lon=..` debounced
at 400ms and renders the returned WKT LINESTRINGs as a colored line layer.

Leave `NEXT_PUBLIC_ROAD_INTEL_URL` blank to disable the overlay — the rest
of the HUD works as before.

### Backend CORS for production

For production deploys (frontend on Vercel, backend somewhere else), the
backend needs to send CORS headers. Add to `src/road_intel/main.py`:

```python
from fastapi.middleware.cors import CORSMiddleware

app.add_middleware(
    CORSMiddleware,
    allow_origins=["https://ridez-nine.vercel.app", "http://localhost:3000"],
    allow_methods=["GET"],
    allow_headers=["*"],
)
```

(Edit the partner repo separately — that's their codebase.)

## Documentation

- Spec: [docs/superpowers/specs/2026-04-25-ridez-mvp-design.md](docs/superpowers/specs/2026-04-25-ridez-mvp-design.md)
- M1 plan: [docs/superpowers/plans/2026-04-25-ridez-m1-basic-mode.md](docs/superpowers/plans/2026-04-25-ridez-m1-basic-mode.md)
