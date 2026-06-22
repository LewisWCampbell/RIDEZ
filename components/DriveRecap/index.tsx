'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import styles from './index.module.css';
import { useDriveRecap } from '@/stores/driveRecapStore';
import {
  fmtDistance,
  fmtDuration,
  fmtG,
  fmtScoreOneDecimal,
  fmtSpeed,
} from './stats';
import {
  loadAppIcon,
  renderShareCard,
  renderShareCardSet,
} from '@/services/ShareCard';
import { useThemeName } from '@/hooks/useThemeName';
import { ReplayPlayer } from './ReplayPlayer';
import { buildTimeline } from '@/services/replay/timeline';
import { exportReplayClip } from '@/services/replay/exportClip';
import { type UnitSystem } from '@/services/UnitsService';

/**
 * The "drive is over" modal. Mounted by BasicHud; only renders when
 * `useDriveRecap().visible` is true. Portal'd to document.body so it
 * floats over the map regardless of where in the tree it's mounted.
 *
 * Five user paths exit the modal:
 *   • SHARE     — generates the canvas PNG card + opens the native
 *                 share sheet (with text + URL fallback). Modal stays
 *                 open until the share dialog dismisses, so the user
 *                 can share to multiple targets without re-opening.
 *   • NEW DRIVE — dismiss + (the lifecycle hook already reset the
 *                 tripmeter / score store before opening). Equivalent
 *                 to "dismiss" from the user's POV but reads as the
 *                 intentional next step.
 *   • DISMISS   — close the modal silently.
 *   • ✕         — same as DISMISS.
 *   • backdrop  — same as DISMISS.
 */
export type DriveRecapProps = {
  /** UnitSystem from AppShell. Affects distance + speed formatting. */
  unitSystem: UnitSystem;
};

export function DriveRecap({ unitSystem }: DriveRecapProps) {
  const visible = useDriveRecap((s) => s.visible);
  const stats = useDriveRecap((s) => s.stats);
  const samples = useDriveRecap((s) => s.samples);
  const reason = useDriveRecap((s) => s.reason);
  const dismiss = useDriveRecap((s) => s.dismiss);

  const themeName = useThemeName();
  const isLight = themeName === 'snow-day';

  // Build the replay timeline from the raw samples once per drive. Null
  // when there isn't enough positional data — the modal then falls back
  // to the static hero stat. Memoized so the autoplay-loop player + the
  // export share the exact same warped timeline.
  const timeline = useMemo(
    () => (samples && samples.length >= 2 ? buildTimeline(samples) : null),
    [samples],
  );

  // SSR / portal safety gate.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  // Preload the app icon for the share card once. The image is small
  // (76 KB) and cached by the browser, but preloading lets us avoid
  // an async hop inside the share-button handler.
  const appIconRef = useRef<HTMLImageElement | null>(null);
  useEffect(() => {
    void loadAppIcon().then((img) => {
      appIconRef.current = img;
    });
  }, []);

  const [sharing, setSharing] = useState(false);

  if (!visible || !stats || !mounted) return null;

  const tone: 'metric' | 'imperial' =
    unitSystem === 'metric' ? 'metric' : 'imperial';

  async function handleShare(): Promise<void> {
    if (sharing || !stats) return;
    setSharing(true);
    try {
      const text = buildShareText(stats, tone);
      const url = 'https://ridez.mobi';

      // Prefer the animated clip (MP4/WebM). When the browser can't
      // record one — or there's no timeline — fall back to the static
      // PNG card, then text, then download. Never worse than the
      // original PNG-only flow.
      let file: File | null = null;
      let pngFallback: Blob | null = null;

      if (timeline) {
        const clip = await exportReplayClip({
          timeline,
          stats,
          theme: isLight ? 'light' : 'dark',
          unitSystem: tone,
          appIcon: appIconRef.current,
        });
        if (clip) {
          file = new File([clip.blob], `ridez-replay.${clip.ext}`, {
            type: clip.mime,
          });
        }
      }

      if (!file) {
        pngFallback = await renderShareCard('1080x1920', {
          stats,
          theme: isLight ? 'light' : 'dark',
          unitSystem: tone,
          appIcon: appIconRef.current,
        });
        if (pngFallback) {
          file = new File([pngFallback], 'ridez-recap.png', {
            type: 'image/png',
          });
        }
      }

      if (
        file &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [file] })
      ) {
        await navigator.share({ files: [file], text, url, title: 'RIDEZ' });
      } else if (typeof navigator.share === 'function') {
        await navigator.share({ text, url, title: 'RIDEZ' });
      } else if (file) {
        // Desktop / unsupported share — download whatever we produced.
        downloadBlob(file, file.name);
      }
    } catch (e) {
      // User cancelled the share sheet or some other error. Don't
      // surface — share-sheet UX expects silent dismissal.
      if ((e as Error)?.name !== 'AbortError') {
        console.warn('[DriveRecap] share failed', e);
      }
    } finally {
      setSharing(false);
    }
  }

  async function handleDownloadCards(): Promise<void> {
    if (sharing || !stats) return;
    setSharing(true);
    try {
      const set = await renderShareCardSet({
        stats,
        theme: isLight ? 'light' : 'dark',
        unitSystem: tone,
        appIcon: appIconRef.current,
      });
      if (set.story) downloadBlob(set.story, 'ridez-recap-story.png');
      if (set.landscape) downloadBlob(set.landscape, 'ridez-recap.png');
    } finally {
      setSharing(false);
    }
  }

  function handleTweet(): void {
    if (!stats) return;
    const text = buildShareText(stats, tone);
    const url = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent('https://ridez.mobi')}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  const overlay = (
    <div
      className={styles.backdrop}
      role="presentation"
      onClick={dismiss}
    >
      <div
        className={styles.card}
        role="dialog"
        aria-modal="true"
        aria-label="Drive recap"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Brand stripe across the top — same green→yellow→orange→red
            signature as the entry screen + TOP ROADS tile design
            language. Crisp hard stops. */}
        <div className={styles.brandStripe} aria-hidden="true" />

        <div className={styles.header}>
          <span className={styles.headerKicker}>
            {reason === 'idle' ? 'Drive complete · auto-detected' : 'Drive recap'}
          </span>
          <button
            type="button"
            className={styles.dismissBtn}
            onClick={dismiss}
            aria-label="Close recap"
          >
            ✕
          </button>
        </div>

        {/* Hero — the animated replay clip when we have a timeline,
            otherwise the static headline stat (short/no-GPS drives). */}
        {timeline ? (
          <ReplayPlayer
            timeline={timeline}
            stats={stats}
            theme={isLight ? 'light' : 'dark'}
            unitSystem={tone}
            appIcon={appIconRef.current}
          />
        ) : (
          <div className={styles.hero}>
            <div className={styles.heroValue}>
              {stats.topRoad !== null && stats.avgScore > 50
                ? fmtScoreOneDecimal(stats.avgScore)
                : fmtDistance(stats.distanceMeters, tone)}
            </div>
            <div className={styles.heroLabel}>
              {stats.topRoad !== null && stats.avgScore > 50
                ? 'Avg score'
                : 'Distance'}
            </div>
          </div>
        )}

        {/* Top road row — when present, sits between hero + grid */}
        {stats.topRoad !== null && (
          <div className={styles.topRoadRow}>
            <span className={styles.topRoadLabel}>Most time on</span>
            <span className={styles.topRoadName}>{stats.topRoad.name}</span>
            <span className={styles.topRoadScore}>
              ★ {fmtScoreOneDecimal(stats.topRoad.total_score)}
            </span>
          </div>
        )}

        {/* Stats grid */}
        <div className={styles.statsGrid}>
          <Stat
            label="Distance"
            value={fmtDistance(stats.distanceMeters, tone)}
          />
          <Stat label="Duration" value={fmtDuration(stats.inMotionSec)} />
          <Stat
            label="Top speed"
            value={fmtSpeed(stats.topSpeedMps, tone)}
          />
          <Stat label="Peak G" value={fmtG(stats.peakGMagnitude)} />
          <Stat
            label="Avg score"
            value={fmtScoreOneDecimal(stats.avgScore)}
          />
          <Stat
            label="On scored roads"
            value={fmtDuration(stats.secondsOnScoredRoads)}
          />
        </div>

        {/* Primary actions */}
        <div className={styles.actions}>
          <button
            type="button"
            className={styles.shareBtn}
            onClick={() => void handleShare()}
            disabled={sharing}
          >
            {sharing ? 'RENDERING…' : 'SHARE ↗'}
          </button>
          <button
            type="button"
            className={styles.newDriveBtn}
            onClick={dismiss}
            disabled={sharing}
          >
            NEW DRIVE ▶
          </button>
        </div>

        {/* Desktop / unsupported-share fallback row.
            Rendered always so users on desktop can post to X, copy,
            or grab the PNG without going through navigator.share. */}
        <div className={styles.fallbackRow}>
          <button
            type="button"
            className={styles.fallbackBtn}
            onClick={handleTweet}
            disabled={sharing}
          >
            POST ON X
          </button>
          <button
            type="button"
            className={styles.fallbackBtn}
            onClick={() => void handleDownloadCards()}
            disabled={sharing}
          >
            DOWNLOAD PNG
          </button>
        </div>
      </div>
    </div>
  );

  return createPortal(overlay, document.body);
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className={styles.stat}>
      <div className={styles.statValue}>{value}</div>
      <div className={styles.statLabel}>{label}</div>
    </div>
  );
}

function buildShareText(
  stats: NonNullable<ReturnType<typeof useDriveRecap.getState>['stats']>,
  unitSystem: 'metric' | 'imperial',
): string {
  const dist = fmtDistance(stats.distanceMeters, unitSystem);
  const top = fmtSpeed(stats.topSpeedMps, unitSystem);
  const lead = stats.topRoad
    ? `Just drove ${stats.topRoad.name} — ${fmtScoreOneDecimal(stats.topRoad.total_score)}★ road.`
    : `Just drove ${dist} on RIDEZ.`;
  const tail = ` Top ${top}, avg score ${fmtScoreOneDecimal(stats.avgScore)}. 🏎️`;
  return lead + tail;
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 5_000);
}
