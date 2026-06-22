/**
 * Canvas primitives shared between the static share card ([ShareCard.ts])
 * and the animated replay clip ([renderClip.ts]). Extracted so the two
 * surfaces can NEVER visually diverge — same palette, same lon/lat
 * projection math, same brand stripe, same letter-spacing emulation.
 *
 * All pure: no DOM, no state, no side effects beyond the passed-in
 * canvas context.
 */

export type Palette = {
  bg: string;
  bg2: string;
  fg: string;
  fgMuted: string;
  fgDim: string;
  accent: string;
  accentSoft: string;
  border: string;
};

/**
 * Theme palette mirroring the snow-day / classic-wrc tokens. 'dark' uses
 * the red gauge accent; 'light' uses blue — same vocabulary as the HUD's
 * `--gauge-accent`.
 */
export function palette(theme: 'dark' | 'light'): Palette {
  return theme === 'light'
    ? {
        bg: '#f8fafc',
        bg2: '#e2e8f0',
        fg: '#0f172a',
        fgMuted: '#475569',
        fgDim: '#64748b',
        accent: '#2563eb',
        accentSoft: 'rgba(37, 99, 235, 0.18)',
        border: '#cbd5e1',
      }
    : {
        bg: '#0a0a0c',
        bg2: '#1c1f24',
        fg: '#ffffff',
        fgMuted: '#e7e5e4',
        fgDim: '#a8a29e',
        accent: '#ff1a35',
        accentSoft: 'rgba(255, 26, 53, 0.20)',
        border: '#2a2d33',
      };
}

export type Rect = { x: number; y: number; w: number; h: number };

/**
 * Projects lon/lat points into a canvas rect with equal aspect (so the
 * route shape isn't stretched). Longitude is scaled by cos(latitude) at
 * the bounds' centre so an east-west mile and a north-south mile read
 * the same length. Returns null when the polyline has < 2 points or a
 * degenerate (zero-area) span the caller can't meaningfully draw.
 *
 * Identical math to the original inline projection in ShareCard, lifted
 * verbatim so the card + clip place every point pixel-for-pixel alike.
 */
export type Projector = {
  project: (lon: number, lat: number) => { x: number; y: number };
  bounds: { minLon: number; maxLon: number; minLat: number; maxLat: number };
};

export function makeProjector(
  polyline: ReadonlyArray<readonly [number, number]>,
  rect: Rect,
  innerPadFrac = 0.08,
): Projector | null {
  if (polyline.length < 2) return null;

  let minLon = Infinity;
  let maxLon = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  for (const [lon, lat] of polyline) {
    if (lon < minLon) minLon = lon;
    if (lon > maxLon) maxLon = lon;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
  }

  const lonSpan = Math.max(1e-6, maxLon - minLon);
  const latSpan = Math.max(1e-6, maxLat - minLat);
  const latRad = ((minLat + maxLat) / 2) * (Math.PI / 180);
  const lonScale = Math.cos(latRad);
  const adjLonSpan = lonSpan * lonScale;

  const innerPad = Math.round(Math.min(rect.w, rect.h) * innerPadFrac);
  const innerW = rect.w - innerPad * 2;
  const innerH = rect.h - innerPad * 2;
  const scale = Math.min(innerW / adjLonSpan, innerH / latSpan);
  const projW = adjLonSpan * scale;
  const projH = latSpan * scale;
  const offX = rect.x + innerPad + (innerW - projW) / 2;
  const offY = rect.y + innerPad + (innerH - projH) / 2;

  return {
    project(lon: number, lat: number) {
      return {
        x: offX + (lon - minLon) * lonScale * scale,
        y: offY + (maxLat - lat) * scale,
      };
    },
    bounds: { minLon, maxLon, minLat, maxLat },
  };
}

/** The signature green → yellow → orange → red brand stripe, hard stops,
 *  drawn across the full width `W` at (x, y) with height `h`. */
export function drawBrandStripe(
  ctx: CanvasRenderingContext2D,
  W: number,
  x: number,
  y: number,
  h: number,
): void {
  const colors = ['#22c55e', '#facc15', '#f97316', '#e10600'];
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = colors[i] ?? '#fff';
    ctx.fillRect(x + Math.round((W * i) / 4), y, Math.ceil(W / 4) + 1, h);
  }
}

/**
 * Crude letter-spacing emulation: lays out a string one character at a
 * time with `extra` px between glyphs. Canvas `letterSpacing` is still
 * Chromium-only as of writing, so this manual fill keeps cards + clips
 * rendering identically across browsers. Honors the current
 * `ctx.textAlign` only for 'left' (callers use left for tracked labels).
 */
export function drawTrackedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  extra: number,
): void {
  let cx = x;
  for (const ch of text) {
    ctx.fillText(ch, cx, y);
    cx += ctx.measureText(ch).width + extra;
  }
}
