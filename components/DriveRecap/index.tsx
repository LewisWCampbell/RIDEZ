'use client';
import { useEffect, useRef, useState } from 'react';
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
  const reason = useDriveRecap((s) => s.reason);
  const dismiss = useDriveRecap((s) => s.dismiss);

  const themeName = useThemeName();
  const isLight = themeName === 'snow-day';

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
      // Try native share with the story-sized card as a file (the
      // pattern Strava / Spotify use). Fall back to text-only share,
      // then to download + intent buttons (rendered below as
      // separate UI).
      const story = await renderShareCard('1080x1920', {
        stats,
        theme: isLight ? 'light' : 'dark',
        unitSystem: tone,
        appIcon: appIconRef.current,
      });
      const file = story
        ? new File([story], 'ridez-recap.png', { type: 'image/png' })
        : null;
      const url = 'https://ridez.mobi';

      if (
        file &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [file] })
      ) {
        await navigator.share({ files: [file], text, url, title: 'RIDEZ' });
      } else if (typeof navigator.share === 'function') {
        await navigator.share({ text, url, title: 'RIDEZ' });
      } else {
        // Desktop / unsupported — surface the download flow below
        // by toggling the fallback UI on. Auto-trigger download once.
        if (story) downloadBlob(story, 'ridez-recap.png');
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

        {/* Hero stat — most-impressive thing about the drive. */}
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
            {sharing ? 'PREPARING…' : 'SHARE ↗'}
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
