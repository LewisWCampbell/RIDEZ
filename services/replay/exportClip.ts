/**
 * Records the drive-replay clip to a video Blob using the browser's
 * built-in MediaRecorder + `canvas.captureStream` — no extra libraries.
 *
 * Format: we pick the best-supported container/codec, preferring MP4
 * (Safari / iOS + newer Chrome) and falling back to WebM (older Chrome /
 * Android). When nothing is supported — or MediaRecorder / captureStream
 * is missing entirely — we return `null` and the caller falls back to the
 * static PNG share card.
 *
 * Timing: MediaRecorder timestamps captured frames by wall-clock, so the
 * clip is recorded in REAL time (≈ `timeline.durationMs`). The recap
 * shows a "RENDERING CLIP…" state while this runs. (Encoding faster than
 * real-time would need WebCodecs with explicit frame timestamps — a
 * possible future upgrade; with MediaRecorder, compressing wall-clock
 * would just make playback too fast.)
 */

import {
  drawReplayFrame,
  CLIP_W,
  CLIP_H,
  type RenderClipOptions,
} from './renderClip';

const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);

export type ExportResult = {
  blob: Blob;
  mime: string;
  /** File extension matching the chosen mime ('mp4' | 'webm'). */
  ext: string;
};

export type ExportClipOptions = Omit<RenderClipOptions, 't'> & {
  /** Capture frame rate. 30 is plenty for this content. */
  fps?: number;
  /** Optional progress callback, 0→1, for a "RENDERING…" UI. */
  onProgress?: (p: number) => void;
};

const MIME_CANDIDATES: ReadonlyArray<{ mime: string; ext: string }> = [
  { mime: 'video/mp4;codecs=h264', ext: 'mp4' },
  { mime: 'video/mp4', ext: 'mp4' },
  { mime: 'video/webm;codecs=vp9', ext: 'webm' },
  { mime: 'video/webm;codecs=vp8', ext: 'webm' },
  { mime: 'video/webm', ext: 'webm' },
];

/** Best-supported container/codec, MP4 first. Null when unsupported. */
export function pickClipMime(): { mime: string; ext: string } | null {
  if (typeof MediaRecorder === 'undefined') return null;
  for (const c of MIME_CANDIDATES) {
    if (
      typeof MediaRecorder.isTypeSupported === 'function' &&
      MediaRecorder.isTypeSupported(c.mime)
    ) {
      return c;
    }
  }
  return null;
}

export async function exportReplayClip(
  opts: ExportClipOptions,
): Promise<ExportResult | null> {
  if (typeof document === 'undefined') return null;

  const picked = pickClipMime();
  if (!picked) return null;

  const canvas = document.createElement('canvas');
  canvas.width = CLIP_W;
  canvas.height = CLIP_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  if (typeof canvas.captureStream !== 'function') return null;
  // Pin to a non-null local so the rAF closure keeps the narrowed type.
  const c = ctx;

  const fps = opts.fps ?? 30;
  const durationMs = opts.timeline.durationMs;
  const renderOpts = {
    timeline: opts.timeline,
    stats: opts.stats,
    theme: opts.theme,
    unitSystem: opts.unitSystem,
    appIcon: opts.appIcon ?? null,
  };

  // Paint frame 0 before capture begins so the stream starts with content.
  drawReplayFrame(c, CLIP_W, CLIP_H, { ...renderOpts, t: 0 });

  let stream: MediaStream;
  try {
    stream = canvas.captureStream(fps);
  } catch {
    return null;
  }

  let recorder: MediaRecorder;
  try {
    recorder = new MediaRecorder(stream, {
      mimeType: picked.mime,
      videoBitsPerSecond: 6_000_000,
    });
  } catch {
    return null;
  }

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };
  const stopped = new Promise<void>((resolve) => {
    recorder.onstop = () => resolve();
  });

  recorder.start();

  // Real-time render loop — the captureStream samples the canvas at `fps`
  // while we advance `t` over wall-clock.
  const start = performance.now();
  await new Promise<void>((resolve) => {
    function tick() {
      const t = clamp01((performance.now() - start) / durationMs);
      drawReplayFrame(c, CLIP_W, CLIP_H, { ...renderOpts, t });
      opts.onProgress?.(t);
      if (t >= 1) {
        resolve();
        return;
      }
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  });

  // Let the recorder flush the final frame before stopping.
  await new Promise<void>((r) => setTimeout(r, 80));
  recorder.stop();
  await stopped;

  if (chunks.length === 0) return null;
  return {
    blob: new Blob(chunks, { type: picked.mime }),
    mime: picked.mime,
    ext: picked.ext,
  };
}
