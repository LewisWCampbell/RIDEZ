# RIDEZ

Progressive Web App that turns a phone into a rally-style navigator.

## Stack

- Next.js 16 (App Router) + TypeScript (strict)
- Zustand, Dexie, MapLibre GL, rbush, suncalc
- Vitest, Testing Library, Playwright, Prettier

## Development

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Build

```bash
npm run build
```

## Project layout

- `app/` — Next.js App Router routes
- `docs/` — spec and plan documents (under `docs/superpowers/`) plus design assets
- `public/cameras/` — runtime camera JSON (gitignored, populated at runtime)
