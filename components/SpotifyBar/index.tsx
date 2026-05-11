'use client';
import { useEffect, useRef, useState } from 'react';
import styles from './index.module.css';
import { useSpotify } from '@/stores/spotifyStore';
import { startSpotifyLogin } from '@/services/SpotifyAuth';
import {
  isLinked,
  getCurrentlyPlaying,
  play,
  pause,
  next as nextTrack,
  previous as previousTrack,
} from '@/services/SpotifyClient';

const POLL_INTERVAL_MS = 5000;
const CONTROLS_AUTO_DISMISS_MS = 10_000;

/**
 * Spotify status pill + playback controls panel.
 *
 * States:
 *   no-config  — env var missing; pill is disabled, prompts setup.
 *   idle       — configured but the user hasn't linked yet. Tap →
 *                Spotify OAuth (PKCE) → /spotify/callback → tokens in
 *                Dexie → connected.
 *   connected  — shows currently-playing track name (polled every 5s).
 *                Tap the pill to OPEN a small playback-controls panel
 *                (prev / play-pause / next). Panel auto-dismisses 10s
 *                after the last interaction, or on outside-click.
 *
 * Unlink: long-press / right-click the pill.
 */
export function SpotifyBar() {
  const clientId = process.env['NEXT_PUBLIC_SPOTIFY_CLIENT_ID'];
  const configured = Boolean(clientId);

  const connection = useSpotify((s) => s.connection);
  const nowPlaying = useSpotify((s) => s.nowPlaying);
  const setConnection = useSpotify((s) => s.setConnection);
  const setNowPlaying = useSpotify((s) => s.setNowPlaying);
  const setError = useSpotify((s) => s.setError);

  const [controlsOpen, setControlsOpen] = useState(false);
  const dismissTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);

  // Reset the 10s auto-dismiss timer — call on every panel interaction.
  function armDismissTimer() {
    if (dismissTimerRef.current) clearTimeout(dismissTimerRef.current);
    dismissTimerRef.current = setTimeout(() => {
      setControlsOpen(false);
    }, CONTROLS_AUTO_DISMISS_MS);
  }

  // Close the panel + clear the timer (used by outside-click and unmount).
  function closeControls() {
    if (dismissTimerRef.current) {
      clearTimeout(dismissTimerRef.current);
      dismissTimerRef.current = null;
    }
    setControlsOpen(false);
  }

  // Outside-click dismisses the controls panel.
  useEffect(() => {
    if (!controlsOpen) return;
    function handleDocClick(e: MouseEvent | TouchEvent) {
      if (!wrapperRef.current) return;
      if (wrapperRef.current.contains(e.target as Node)) return;
      closeControls();
    }
    document.addEventListener('mousedown', handleDocClick);
    document.addEventListener('touchstart', handleDocClick);
    return () => {
      document.removeEventListener('mousedown', handleDocClick);
      document.removeEventListener('touchstart', handleDocClick);
    };
  }, [controlsOpen]);

  // Cleanup the timer on unmount.
  useEffect(() => {
    return () => {
      if (dismissTimerRef.current) clearTimeout(dismissTimerRef.current);
    };
  }, []);

  // Initial connection-state resolution.
  useEffect(() => {
    if (!configured) {
      setConnection('no-config');
      return;
    }
    let cancelled = false;
    (async () => {
      const linked = await isLinked();
      if (cancelled) return;
      setConnection(linked ? 'connected' : 'idle');
    })();
    return () => {
      cancelled = true;
    };
  }, [configured, setConnection]);

  // Poll currently-playing while connected.
  useEffect(() => {
    if (connection !== 'connected') return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    async function tick() {
      try {
        const track = await getCurrentlyPlaying();
        if (cancelled) return;
        setNowPlaying(track);
      } catch (err) {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : String(err);
        if (msg === 'not-linked') {
          setConnection('idle');
          setNowPlaying(null);
        } else {
          setError(msg);
        }
      } finally {
        if (!cancelled) timer = setTimeout(tick, POLL_INTERVAL_MS);
      }
    }
    tick();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [connection, setNowPlaying, setConnection, setError]);

  async function handlePillClick(e: React.MouseEvent<HTMLButtonElement>) {
    if (!configured) {
      window.alert(
        'Spotify is not yet configured. Create a Spotify app at developer.spotify.com, ' +
          'add NEXT_PUBLIC_SPOTIFY_CLIENT_ID to Vercel, and redeploy.',
      );
      return;
    }

    // Alt-click → unlink (desktop shortcut; mobile uses long-press below).
    if (e.altKey && connection === 'connected') {
      const { unlink } = await import('@/services/SpotifyClient');
      await unlink();
      setConnection('idle');
      setNowPlaying(null);
      closeControls();
      return;
    }

    if (connection === 'idle') {
      setConnection('authorizing');
      try {
        await startSpotifyLogin(window.location.pathname);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setError(msg);
        setConnection('idle');
      }
      return;
    }

    if (connection === 'connected') {
      // Toggle the playback-controls panel.
      if (controlsOpen) {
        closeControls();
      } else {
        setControlsOpen(true);
        armDismissTimer();
      }
    }
  }

  async function handleContextMenu(e: React.MouseEvent<HTMLButtonElement>) {
    e.preventDefault();
    if (connection !== 'connected') return;
    if (!window.confirm('Unlink Spotify?')) return;
    const { unlink } = await import('@/services/SpotifyClient');
    await unlink();
    setConnection('idle');
    setNowPlaying(null);
    closeControls();
  }

  // Optimistic local toggle so the play/pause icon flips instantly even
  // before the next 5s poll catches up.
  function setOptimisticIsPlaying(isPlaying: boolean) {
    if (!nowPlaying) return;
    setNowPlaying({ ...nowPlaying, isPlaying });
  }

  async function handlePlayPause() {
    armDismissTimer();
    try {
      if (nowPlaying?.isPlaying) {
        await pause();
        setOptimisticIsPlaying(false);
      } else {
        await play();
        setOptimisticIsPlaying(true);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
    }
  }
  async function handleNext() {
    armDismissTimer();
    try {
      await nextTrack();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }
  async function handlePrev() {
    armDismissTimer();
    try {
      await previousTrack();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  const subLabel = (() => {
    if (!configured) return 'SETUP';
    if (connection === 'authorizing') return 'CONNECTING…';
    if (connection === 'connected') {
      if (!nowPlaying) return 'IDLE';
      return nowPlaying.name;
    }
    return 'CONNECT';
  })();

  const isPlaying = nowPlaying?.isPlaying ?? false;

  return (
    <div ref={wrapperRef} className={styles.wrapper}>
      <button
        type="button"
        className={styles.pill}
        onClick={handlePillClick}
        onContextMenu={handleContextMenu}
        disabled={!configured}
        aria-label={
          connection === 'connected' && nowPlaying
            ? `Now playing: ${nowPlaying.name} by ${nowPlaying.artists}. Tap for playback controls.`
            : configured
              ? 'Connect Spotify to show now-playing on the HUD'
              : 'Spotify integration setup pending'
        }
        aria-expanded={controlsOpen}
        data-state={connection}
      >
        <svg className={styles.icon} viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="10" fill="currentColor" />
          <path d="M7 9.5 Q12 8 17 10.5" stroke="#000" strokeWidth="1.6" strokeLinecap="round" fill="none" />
          <path d="M7.5 12.5 Q12 11.2 16.5 13.5" stroke="#000" strokeWidth="1.4" strokeLinecap="round" fill="none" />
          <path d="M8 15.2 Q12 14.2 15.8 16" stroke="#000" strokeWidth="1.2" strokeLinecap="round" fill="none" />
        </svg>
        <span className={styles.label}>SPOTIFY</span>
        <span className={styles.subLabel}>{subLabel}</span>
      </button>

      {/* Playback controls — only when connected AND user opened them.
       * Auto-dismisses 10s after the last button press or outside-click. */}
      {controlsOpen && connection === 'connected' && (
        <div
          className={styles.controls}
          role="group"
          aria-label="Spotify playback controls"
          onClick={armDismissTimer}
          onTouchStart={armDismissTimer}
        >
          {nowPlaying && (
            <div className={styles.trackMeta}>
              <div className={styles.trackName}>{nowPlaying.name}</div>
              <div className={styles.trackArtist}>{nowPlaying.artists}</div>
            </div>
          )}
          <div className={styles.controlsRow}>
            <button
              type="button"
              className={styles.ctrlBtn}
              onClick={handlePrev}
              aria-label="Previous track"
            >
              <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                <path d="M6 5h2v14H6zM9.5 12L20 5v14z" fill="currentColor" />
              </svg>
            </button>
            <button
              type="button"
              className={`${styles.ctrlBtn} ${styles.ctrlPrimary}`}
              onClick={handlePlayPause}
              aria-label={isPlaying ? 'Pause' : 'Play'}
            >
              {isPlaying ? (
                <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                  <rect x="6" y="5" width="4" height="14" fill="currentColor" />
                  <rect x="14" y="5" width="4" height="14" fill="currentColor" />
                </svg>
              ) : (
                <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                  <path d="M7 5v14l12-7z" fill="currentColor" />
                </svg>
              )}
            </button>
            <button
              type="button"
              className={styles.ctrlBtn}
              onClick={handleNext}
              aria-label="Next track"
            >
              <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                <path d="M16 5h2v14h-2zM4 5l10.5 7L4 19z" fill="currentColor" />
              </svg>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
