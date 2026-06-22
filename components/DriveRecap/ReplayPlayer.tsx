'use client';
import { useEffect, useRef } from 'react';
import styles from './ReplayPlayer.module.css';
import {
  drawReplayFrame,
  CLIP_W,
  CLIP_H,
} from '@/services/replay/renderClip';
import type { ReplayTimeline } from '@/services/replay/timeline';
import type { RecapStats } from './stats';

/**
 * In-app drive-replay player. Renders the SAME canvas frames as the
 * exported video ([renderClip.ts]) into an autoplay-looping `<canvas>`,
 * shown at the top of the recap as a centred phone-preview (the clip is
 * 9:16 — a share format — so we cap its height rather than letting it
 * dominate the modal).
 *
 * • Auto-loops with a short hold on the final frame so the counted-up
 *   stats sit a beat before restarting.
 * • Tap to replay from the top.
 * • `prefers-reduced-motion` → paints the final frame once, no loop.
 */
export type ReplayPlayerProps = {
  timeline: ReplayTimeline;
  stats: RecapStats;
  theme: 'dark' | 'light';
  unitSystem: 'metric' | 'imperial';
  appIcon?: HTMLImageElement | null;
};

/** Extra ms held on the final frame before the loop restarts. */
const LOOP_HOLD_MS = 1000;

export function ReplayPlayer({
  timeline,
  stats,
  theme,
  unitSystem,
  appIcon,
}: ReplayPlayerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const startRef = useRef<number>(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    // Pin to a non-null local so the rAF closures below keep the
    // narrowed type (TS doesn't carry the null-check into closures).
    const c = ctx;

    const renderOpts = {
      timeline,
      stats,
      theme,
      unitSystem,
      appIcon: appIcon ?? null,
    };

    const reduceMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (reduceMotion) {
      // Static poster — the final, fully-counted-up frame.
      drawReplayFrame(c, CLIP_W, CLIP_H, { ...renderOpts, t: 1 });
      return;
    }

    let raf = 0;
    startRef.current = performance.now();
    const loopMs = timeline.durationMs + LOOP_HOLD_MS;

    function frame(now: number) {
      const elapsed = (now - startRef.current) % loopMs;
      const t = Math.min(1, elapsed / timeline.durationMs);
      drawReplayFrame(c, CLIP_W, CLIP_H, { ...renderOpts, t });
      raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [timeline, stats, theme, unitSystem, appIcon]);

  function handleReplay() {
    startRef.current = performance.now();
  }

  return (
    <div className={styles.wrap}>
      <button
        type="button"
        className={styles.canvasBtn}
        onClick={handleReplay}
        aria-label="Replay drive animation"
        title="Tap to replay"
      >
        <canvas
          ref={canvasRef}
          width={CLIP_W}
          height={CLIP_H}
          className={styles.canvas}
        />
      </button>
    </div>
  );
}
