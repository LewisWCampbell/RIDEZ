/**
 * Canvas-rendered share card for the drive recap. Pure function: takes
 * a RecapStats + theme + units, returns a Blob (or two — story +
 * landscape sizes) the consumer hands to `navigator.share` / a
 * download.
 *
 * No external API calls — the route preview is a pure SVG-style stroke
 * over the trip's lat/lon polyline, computed from the stats object
 * itself, so the card works offline and never blocks on Mapbox tiles.
 *
 * Two sizes are baked in to cover the share targets users actually
 * hit:
 *   • 1080 × 1920 — Instagram / TikTok story (9:16)
 *   • 1200 × 630  — X / Open Graph link preview (~1.9:1)
 *
 * Both fit the same layout DSL below; only the sizing pass differs.
 */

import type { RecapStats } from '@/components/DriveRecap/stats';
import {
  fmtDistance,
  fmtDuration,
  fmtG,
  fmtScoreOneDecimal,
  fmtSpeed,
} from '@/components/DriveRecap/stats';

export type ShareCardOptions = {
  stats: RecapStats;
  /** 'dark' uses red gauge accent; 'light' uses blue. Mirrors the
   *  app's gauge-accent vocabulary. */
  theme: 'dark' | 'light';
  unitSystem: 'metric' | 'imperial';
  /** Optional pre-loaded HTMLImageElement for the app icon. When
   *  omitted, the card renders a fallback "R" wordmark in its place.
   *  Callers can preload via `loadAppIcon()` once at mount time. */
  appIcon?: HTMLImageElement | null;
};

export type ShareCardSize = '1080x1920' | '1200x630';

/**
 * Preload the app icon once at component mount time. Returns null
 * synchronously when run on the server; resolves to an HTMLImageElement
 * (or null on load error) in the browser.
 */
export function loadAppIcon(): Promise<HTMLImageElement | null> {
  if (typeof window === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = '/icons/icon-512.png';
  });
}

/**
 * Render one card size to a Blob. Caller picks which size based on
 * the share intent (story-sized for native share, landscape for
 * X/OG). Synchronous-ish — canvas operations are all immediate; the
 * blob conversion is the only async step.
 */
export async function renderShareCard(
  size: ShareCardSize,
  opts: ShareCardOptions,
): Promise<Blob | null> {
  const [w, h] = size === '1080x1920' ? [1080, 1920] : [1200, 630];
  const canvas = typeof OffscreenCanvas !== 'undefined'
    ? new OffscreenCanvas(w, h)
    : Object.assign(document.createElement('canvas'), { width: w, height: h });
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  paintCard(ctx as CanvasRenderingContext2D, w, h, opts);

  // OffscreenCanvas + HTMLCanvasElement use different blob APIs.
  if (canvas instanceof OffscreenCanvas) {
    return canvas.convertToBlob({ type: 'image/png' });
  }
  return new Promise<Blob | null>((res) => {
    (canvas as HTMLCanvasElement).toBlob((b) => res(b), 'image/png');
  });
}

/** Render BOTH sizes in one call. Convenient for the "primary share
 *  uses story + falls back to landscape" path. */
export async function renderShareCardSet(
  opts: ShareCardOptions,
): Promise<{ story: Blob | null; landscape: Blob | null }> {
  const [story, landscape] = await Promise.all([
    renderShareCard('1080x1920', opts),
    renderShareCard('1200x630', opts),
  ]);
  return { story, landscape };
}

// ── Painting ─────────────────────────────────────────────────────────

function paintCard(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  { stats, theme, unitSystem, appIcon }: ShareCardOptions,
): void {
  const isStory = H > W;

  // Theme palette mirrors the snow-day / classic-wrc tokens so the
  // share card matches whichever theme the user is in.
  const palette =
    theme === 'light'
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

  // ── Background ────────────────────────────────────────────────
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle radial vignette toward the centre — sells "rendered card"
  // vs flat fill.
  const grad = ctx.createRadialGradient(
    W / 2, H / 2, Math.min(W, H) * 0.1,
    W / 2, H / 2, Math.max(W, H) * 0.75,
  );
  grad.addColorStop(0, palette.bg2);
  grad.addColorStop(1, palette.bg);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // ── Brand stripe (green → yellow → orange → red) ──────────────
  const stripeH = Math.round(H * 0.012);
  const stripeColors = ['#22c55e', '#facc15', '#f97316', '#e10600'];
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = stripeColors[i] ?? '#fff';
    ctx.fillRect(Math.round((W * i) / 4), 0, Math.ceil(W / 4) + 1, stripeH);
  }

  const pad = Math.round(W * 0.06);
  let cursorY = stripeH + pad;

  // ── Header: icon + RIDEZ wordmark + ridez.mobi ────────────────
  const headerH = isStory ? Math.round(H * 0.07) : Math.round(H * 0.16);
  if (appIcon) {
    const iconSize = Math.round(headerH * 0.95);
    ctx.drawImage(appIcon, pad, cursorY, iconSize, iconSize);
  } else {
    // Fallback "R" tile when icon couldn't preload.
    const tile = Math.round(headerH * 0.95);
    ctx.fillStyle = palette.accent;
    ctx.fillRect(pad, cursorY, tile, tile);
    ctx.fillStyle = palette.fg;
    ctx.font = `900 ${Math.round(tile * 0.7)}px var(--font-mono), monospace`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.fillText('R', pad + tile / 2, cursorY + tile / 2);
  }
  // RIDEZ wordmark to the right of the icon
  const iconWidthEst = Math.round(headerH * 0.95);
  ctx.fillStyle = palette.fg;
  ctx.font = `900 ${Math.round(headerH * 0.55)}px var(--font-mono), "JetBrains Mono", monospace`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(
    'R I D E Z',
    pad + iconWidthEst + Math.round(pad * 0.4),
    cursorY + headerH / 2,
  );

  // ridez.mobi on the right edge of the header row
  ctx.fillStyle = palette.fgDim;
  ctx.font = `700 ${Math.round(headerH * 0.18)}px var(--font-mono), monospace`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'right';
  ctx.fillText('ridez.mobi', W - pad, cursorY + headerH / 2);

  cursorY += headerH + pad;

  // ── Hero stat ─────────────────────────────────────────────────
  // Pick the most-impressive thing about the drive: top score (if any
  // road was actually driven), otherwise distance.
  const heroLabel =
    stats.topRoad !== null && stats.avgScore > 50
      ? 'AVG SCORE'
      : 'DISTANCE';
  const heroValue =
    stats.topRoad !== null && stats.avgScore > 50
      ? fmtScoreOneDecimal(stats.avgScore)
      : fmtDistance(stats.distanceMeters, unitSystem);

  const heroFontSize = isStory ? Math.round(W * 0.22) : Math.round(W * 0.13);
  ctx.font = `900 ${heroFontSize}px var(--font-mono), monospace`;
  ctx.fillStyle = palette.accent;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.fillText(heroValue, pad, cursorY);

  // Label under the hero
  ctx.font = `700 ${Math.round(heroFontSize * 0.16)}px var(--font-mono), monospace`;
  ctx.fillStyle = palette.fgDim;
  // Wide letter-spacing on the label via per-char fill since canvas
  // doesn't support letter-spacing pre-2024 in most browsers.
  drawTrackedText(
    ctx,
    heroLabel,
    pad,
    cursorY + heroFontSize + 4,
    Math.round(heroFontSize * 0.16 * 0.25),
  );

  cursorY += heroFontSize + Math.round(heroFontSize * 0.16 * 1.8);

  // ── Top road row ──────────────────────────────────────────────
  if (stats.topRoad !== null) {
    const rowH = Math.round(H * (isStory ? 0.05 : 0.10));
    ctx.fillStyle = palette.accentSoft;
    ctx.fillRect(pad, cursorY, W - pad * 2, rowH);
    ctx.font = `900 ${Math.round(rowH * 0.48)}px var(--font-mono), monospace`;
    ctx.fillStyle = palette.fg;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(stats.topRoad.name, pad + Math.round(rowH * 0.3), cursorY + rowH / 2);
    ctx.fillStyle = palette.accent;
    ctx.textAlign = 'right';
    ctx.fillText(
      `★ ${fmtScoreOneDecimal(stats.topRoad.total_score)}`,
      W - pad - Math.round(rowH * 0.3),
      cursorY + rowH / 2,
    );
    cursorY += rowH + Math.round(pad * 0.5);
  }

  // ── Stat grid (4 cells) ───────────────────────────────────────
  const cells = [
    { label: 'DISTANCE', value: fmtDistance(stats.distanceMeters, unitSystem) },
    { label: 'DURATION', value: fmtDuration(stats.inMotionSec) },
    { label: 'TOP SPEED', value: fmtSpeed(stats.topSpeedMps, unitSystem) },
    { label: 'PEAK G', value: fmtG(stats.peakGMagnitude) },
  ];

  const cols = isStory ? 2 : 4;
  const rows = Math.ceil(cells.length / cols);
  const cellW = Math.round((W - pad * 2 - (cols - 1) * pad * 0.4) / cols);
  const cellH = Math.round((isStory ? H * 0.09 : H * 0.18));

  for (let i = 0; i < cells.length; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = pad + col * (cellW + Math.round(pad * 0.4));
    const y = cursorY + row * (cellH + Math.round(pad * 0.4));

    ctx.fillStyle = palette.bg2;
    ctx.fillRect(x, y, cellW, cellH);
    // 3px accent strip on the left edge — same "left-bar pill" cue
    // the entry-screen install card uses.
    ctx.fillStyle = palette.accent;
    ctx.fillRect(x, y, 3, cellH);

    ctx.font = `800 ${Math.round(cellH * 0.5)}px var(--font-mono), monospace`;
    ctx.fillStyle = palette.fg;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(
      cells[i]?.value ?? '',
      x + Math.round(cellW * 0.07),
      y + cellH * 0.42,
    );
    ctx.font = `700 ${Math.round(cellH * 0.16)}px var(--font-mono), monospace`;
    ctx.fillStyle = palette.fgDim;
    drawTrackedText(
      ctx,
      cells[i]?.label ?? '',
      x + Math.round(cellW * 0.07),
      y + cellH * 0.72,
      Math.round(cellH * 0.16 * 0.25),
    );
  }

  cursorY += rows * cellH + (rows - 1) * Math.round(pad * 0.4) + pad;

  // ── Route polyline preview ────────────────────────────────────
  if (stats.polyline.length >= 2) {
    const mapH = H - cursorY - Math.round(pad * 1.5);
    const mapY = cursorY;
    const mapX = pad;
    const mapW = W - pad * 2;
    if (mapH > 100) {
      // Border + faint fill
      ctx.fillStyle = palette.bg2;
      ctx.fillRect(mapX, mapY, mapW, mapH);
      ctx.strokeStyle = palette.border;
      ctx.lineWidth = 2;
      ctx.strokeRect(mapX, mapY, mapW, mapH);

      // Project polyline lon/lat into the map rect with equal aspect.
      let minLon = Infinity, maxLon = -Infinity;
      let minLat = Infinity, maxLat = -Infinity;
      for (const [lon, lat] of stats.polyline) {
        if (lon < minLon) minLon = lon;
        if (lon > maxLon) maxLon = lon;
        if (lat < minLat) minLat = lat;
        if (lat > maxLat) maxLat = lat;
      }
      const lonSpan = Math.max(1e-6, maxLon - minLon);
      const latSpan = Math.max(1e-6, maxLat - minLat);
      // Aspect-correct longitude span at the centre latitude.
      const latRad = ((minLat + maxLat) / 2) * (Math.PI / 180);
      const lonScale = Math.cos(latRad);
      const adjLonSpan = lonSpan * lonScale;

      // Fit both spans inside mapW/mapH with padding.
      const innerPad = Math.round(Math.min(mapW, mapH) * 0.08);
      const innerW = mapW - innerPad * 2;
      const innerH = mapH - innerPad * 2;
      const scale = Math.min(innerW / adjLonSpan, innerH / latSpan);
      const projW = adjLonSpan * scale;
      const projH = latSpan * scale;
      const offX = mapX + innerPad + (innerW - projW) / 2;
      const offY = mapY + innerPad + (innerH - projH) / 2;

      // Glow underlayer
      ctx.beginPath();
      for (let i = 0; i < stats.polyline.length; i++) {
        const pt = stats.polyline[i];
        if (!pt) continue;
        const [lon, lat] = pt;
        const x = offX + (lon - minLon) * lonScale * scale;
        const y = offY + (maxLat - lat) * scale;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = palette.accent;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(8, Math.round(W * 0.012));
      ctx.globalAlpha = 0.25;
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.lineWidth = Math.max(3, Math.round(W * 0.005));
      ctx.stroke();

      // Endpoint dot
      const last = stats.polyline[stats.polyline.length - 1];
      if (last) {
        const [lon, lat] = last;
        const x = offX + (lon - minLon) * lonScale * scale;
        const y = offY + (maxLat - lat) * scale;
        ctx.fillStyle = palette.accent;
        ctx.beginPath();
        ctx.arc(x, y, Math.max(6, Math.round(W * 0.012)), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

/**
 * Crude letter-spacing emulation for the canvas: lays out a string
 * one character at a time with `extra` px between glyphs. Canvas
 * letterSpacing is Chromium-only as of writing, so this manual fill
 * keeps the cards rendering identically across browsers.
 */
function drawTrackedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  extra: number,
): void {
  let cx = x;
  for (const ch of text) {
    ctx.fillText(ch, cx, y);
    const w = ctx.measureText(ch).width;
    cx += w + extra;
  }
}
