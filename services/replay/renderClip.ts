/**
 * Paints ONE frame of the drive-replay clip at playback progress
 * `t ∈ [0,1]` onto a 2D canvas context. This single pure-ish renderer
 * drives BOTH surfaces:
 *   • the in-app autoplay-loop player ([ReplayPlayer.tsx]) — called each
 *     rAF tick with t advancing over wall-clock, and
 *   • the exported video ([exportClip.ts]) — called at a fixed timestep
 *     while a MediaRecorder captures the canvas.
 *
 * Because both go through here, the clip you watch and the clip you
 * share are pixel-identical. Layout + palette + projection are shared
 * with the static share card via [shared.ts].
 *
 * Choreography (matches the approved mockup):
 *   t 0.00–0.55  route draws over the faint full track; leading dot;
 *                live G-meter + speed read from the warped timeline
 *   t 0.60–0.85  the four headline stats count up
 *   throughout   brand stripe, header, scrubber reflecting t
 */

import type { RecapStats } from '@/components/DriveRecap/stats';
import {
  fmtDistance,
  fmtG,
  fmtScoreOneDecimal,
  fmtSpeed,
} from '@/components/DriveRecap/stats';
import type { ReplayTimeline } from './timeline';
import {
  palette as makePalette,
  makeProjector,
  drawBrandStripe,
  drawTrackedText,
} from './shared';

export const CLIP_W = 720;
export const CLIP_H = 1280;

export type RenderClipOptions = {
  timeline: ReplayTimeline;
  stats: RecapStats;
  theme: 'dark' | 'light';
  unitSystem: 'metric' | 'imperial';
  /** Playback progress, 0 = start, 1 = end. */
  t: number;
  appIcon?: HTMLImageElement | null;
};

const easeOut = (x: number): number => 1 - Math.pow(1 - x, 3);
const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);

/** Phase boundaries — keep in sync with the doc comment above. */
const DRAW_END = 0.55;
const STAT_START = 0.6;
const STAT_END = 0.85;

export function drawReplayFrame(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  opts: RenderClipOptions,
): void {
  const { timeline, stats, theme, unitSystem, t, appIcon } = opts;
  const pal = makePalette(theme);
  const frames = timeline.frames;
  const tt = clamp01(t);

  // ── Background + vignette ───────────────────────────────────────
  ctx.fillStyle = pal.bg;
  ctx.fillRect(0, 0, W, H);
  const grad = ctx.createRadialGradient(
    W / 2, H / 2, Math.min(W, H) * 0.1,
    W / 2, H / 2, Math.max(W, H) * 0.75,
  );
  grad.addColorStop(0, pal.bg2);
  grad.addColorStop(1, pal.bg);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // ── Brand stripe ────────────────────────────────────────────────
  const stripeH = Math.round(H * 0.012);
  drawBrandStripe(ctx, W, 0, 0, stripeH);

  const pad = Math.round(W * 0.06);
  let cursorY = stripeH + pad;

  // ── Header: icon + RIDEZ + DRIVE REPLAY kicker ──────────────────
  const headerH = Math.round(H * 0.06);
  const iconSize = Math.round(headerH * 1.05);
  if (appIcon) {
    ctx.drawImage(appIcon, pad, cursorY, iconSize, iconSize);
  } else {
    ctx.fillStyle = pal.accent;
    ctx.fillRect(pad, cursorY, iconSize, iconSize);
    ctx.fillStyle = '#fff';
    ctx.font = `900 ${Math.round(iconSize * 0.7)}px var(--font-mono), monospace`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.fillText('R', pad + iconSize / 2, cursorY + iconSize / 2);
  }
  ctx.fillStyle = pal.fg;
  ctx.font = `900 ${Math.round(headerH * 0.6)}px var(--font-mono), monospace`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText('R I D E Z', pad + iconSize + Math.round(pad * 0.4), cursorY + iconSize / 2);
  // DRIVE REPLAY kicker, cyan, right-aligned
  ctx.fillStyle = '#22d3ee';
  ctx.font = `800 ${Math.round(headerH * 0.26)}px var(--font-mono), monospace`;
  ctx.textAlign = 'right';
  drawTrackedTextRight(ctx, 'DRIVE REPLAY', W - pad, cursorY + iconSize / 2, Math.round(headerH * 0.26 * 0.18));
  cursorY += iconSize + pad;

  // ── Map area ────────────────────────────────────────────────────
  const mapX = pad;
  const mapY = cursorY;
  const mapW = W - pad * 2;
  const mapH = Math.round(H * 0.40);
  ctx.fillStyle = pal.bg2;
  ctx.fillRect(mapX, mapY, mapW, mapH);
  ctx.strokeStyle = pal.border;
  ctx.lineWidth = 2;
  ctx.strokeRect(mapX, mapY, mapW, mapH);

  const polyline = frames.map((f) => [f.lon, f.lat] as [number, number]);
  const proj = makeProjector(polyline, { x: mapX, y: mapY, w: mapW, h: mapH });

  // Frame index reached at this progress.
  const k = Math.round(tt * (frames.length - 1));

  if (proj) {
    // Faint full track (the whole route, always visible).
    ctx.beginPath();
    for (let i = 0; i < polyline.length; i++) {
      const { x, y } = proj.project(polyline[i]![0], polyline[i]![1]);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = pal.fg;
    ctx.globalAlpha = 0.10;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(8, Math.round(W * 0.012));
    ctx.stroke();
    ctx.globalAlpha = 1;

    // Bright drawn portion 0..k (glow under, crisp over).
    const drawnEnd = Math.max(1, k);
    ctx.beginPath();
    for (let i = 0; i <= drawnEnd && i < polyline.length; i++) {
      const { x, y } = proj.project(polyline[i]![0], polyline[i]![1]);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = pal.accent;
    ctx.lineWidth = Math.max(9, Math.round(W * 0.014));
    ctx.globalAlpha = 0.25;
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.lineWidth = Math.max(4, Math.round(W * 0.006));
    ctx.stroke();

    // Leading dot.
    const lead = frames[Math.min(k, frames.length - 1)]!;
    const lp = proj.project(lead.lon, lead.lat);
    ctx.save();
    ctx.shadowColor = pal.accent;
    ctx.shadowBlur = Math.round(W * 0.03);
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(lp.x, lp.y, Math.max(7, Math.round(W * 0.012)), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Live G-meter (left edge of map).
    const gNorm =
      timeline.peakG > 0 ? clamp01(lead.gMag / timeline.peakG) : 0;
    const meterW = Math.round(W * 0.022);
    const meterH = Math.round(mapH * 0.34);
    const meterX = mapX + Math.round(W * 0.02);
    const meterY = mapY + mapH - meterH - Math.round(W * 0.03);
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(meterX, meterY, meterW, meterH);
    const fillH = Math.round(meterH * gNorm);
    ctx.fillStyle = pal.accent;
    ctx.fillRect(meterX, meterY + meterH - fillH, meterW, fillH);
    ctx.fillStyle = pal.fgDim;
    ctx.font = `800 ${Math.round(W * 0.02)}px var(--font-mono), monospace`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('G', meterX, meterY - Math.round(W * 0.012));

    // Live speed (bottom-right of map).
    const liveDisplaySpeed =
      unitSystem === 'imperial'
        ? Math.round(lead.speedMps * 2.237)
        : Math.round(lead.speedMps * 3.6);
    ctx.fillStyle = pal.fg;
    ctx.font = `900 ${Math.round(W * 0.085)}px var(--font-mono), monospace`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(String(liveDisplaySpeed), mapX + mapW - Math.round(W * 0.03), mapY + mapH - Math.round(W * 0.035));
    ctx.fillStyle = pal.fgDim;
    ctx.font = `800 ${Math.round(W * 0.018)}px var(--font-mono), monospace`;
    ctx.fillText(unitSystem === 'imperial' ? 'MPH' : 'KM/H', mapX + mapW - Math.round(W * 0.03), mapY + mapH - Math.round(W * 0.014));
  }
  cursorY += mapH + Math.round(pad * 0.7);

  // ── Count-up stat grid (2×2) ────────────────────────────────────
  const reveal = easeOut(clamp01((tt - STAT_START) / (STAT_END - STAT_START)));
  const cells: Array<{ value: string; label: string; accent: string }> = [
    {
      value: fmtDistance(stats.distanceMeters * reveal, unitSystem),
      label: 'DISTANCE',
      accent: pal.accent,
    },
    {
      value: fmtSpeed(stats.topSpeedMps * reveal, unitSystem),
      label: 'TOP SPEED',
      accent: pal.accent,
    },
    {
      value: fmtG(stats.peakGMagnitude * reveal),
      label: 'PEAK G',
      accent: pal.accent,
    },
    {
      value: fmtScoreOneDecimal(stats.avgScore * reveal),
      label: 'AVG SCORE',
      accent: '#facc15',
    },
  ];
  const gap = Math.round(pad * 0.35);
  const cellW = Math.round((mapW - gap) / 2);
  const cellH = Math.round(H * 0.072);
  for (let i = 0; i < cells.length; i++) {
    const cell = cells[i]!;
    const col = i % 2;
    const row = Math.floor(i / 2);
    const x = mapX + col * (cellW + gap);
    const y = cursorY + row * (cellH + gap);
    ctx.fillStyle = pal.bg2;
    ctx.fillRect(x, y, cellW, cellH);
    ctx.fillStyle = cell.accent;
    ctx.fillRect(x, y, 4, cellH);
    ctx.fillStyle = cell.accent === '#facc15' ? '#facc15' : pal.fg;
    ctx.font = `900 ${Math.round(cellH * 0.42)}px var(--font-mono), monospace`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(cell.value, x + Math.round(cellW * 0.07), y + cellH * 0.4);
    ctx.fillStyle = pal.fgDim;
    ctx.font = `800 ${Math.round(cellH * 0.15)}px var(--font-mono), monospace`;
    drawTrackedText(
      ctx,
      cell.label,
      x + Math.round(cellW * 0.07),
      y + cellH * 0.76,
      Math.round(cellH * 0.15 * 0.25),
    );
  }
  cursorY += 2 * cellH + gap + pad;

  // ── Scrubber ────────────────────────────────────────────────────
  const barY = H - Math.round(pad * 1.1);
  const barX = pad + Math.round(W * 0.05);
  const barW = W - barX - pad;
  // Play triangle
  ctx.fillStyle = pal.accent;
  ctx.beginPath();
  const triS = Math.round(W * 0.022);
  ctx.moveTo(pad, barY - triS / 2);
  ctx.lineTo(pad, barY + triS / 2);
  ctx.lineTo(pad + triS, barY);
  ctx.closePath();
  ctx.fill();
  // Track + fill
  const trackH = Math.max(3, Math.round(H * 0.004));
  ctx.fillStyle = pal.border;
  ctx.fillRect(barX, barY - trackH / 2, barW, trackH);
  ctx.fillStyle = '#22d3ee';
  ctx.fillRect(barX, barY - trackH / 2, Math.round(barW * tt), trackH);
}

/** Right-aligned variant of tracked text: measures total width first so
 *  the string ends at `xRight`. */
function drawTrackedTextRight(
  ctx: CanvasRenderingContext2D,
  text: string,
  xRight: number,
  y: number,
  extra: number,
): void {
  let total = 0;
  for (const ch of text) total += ctx.measureText(ch).width + extra;
  total -= extra;
  const prevAlign = ctx.textAlign;
  ctx.textAlign = 'left';
  drawTrackedText(ctx, text, xRight - total, y, extra);
  ctx.textAlign = prevAlign;
}
