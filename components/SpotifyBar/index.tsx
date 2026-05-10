'use client';
import { useEffect } from 'react';
import styles from './index.module.css';
import { useSpotify } from '@/stores/spotifyStore';
import { startSpotifyLogin } from '@/services/SpotifyAuth';
import { isLinked, getCurrentlyPlaying } from '@/services/SpotifyClient';

const POLL_INTERVAL_MS = 5000;

/**
 * Spotify status pill. Sits next to the GPS/MOTION/WAKE status bar in
 * the top-left and surfaces one of three states:
 *
 *   no-config  — env var missing; pill is disabled, prompts setup.
 *   idle       — configured but the user hasn't linked yet. Click →
 *                Spotify OAuth (PKCE) → /spotify/callback → tokens in
 *                Dexie → connected.
 *   connected  — show "♫ TRACK NAME" of currently-playing (polled
 *                every 5s). When nothing's playing, show "IDLE".
 *
 * The pill is also the unlink path — long-tap (or Alt+click on
 * desktop) clears tokens and flips back to idle.
 */
export function SpotifyBar() {
  const clientId = process.env['NEXT_PUBLIC_SPOTIFY_CLIENT_ID'];
  const configured = Boolean(clientId);

  const connection = useSpotify((s) => s.connection);
  const nowPlaying = useSpotify((s) => s.nowPlaying);
  const setConnection = useSpotify((s) => s.setConnection);
  const setNowPlaying = useSpotify((s) => s.setNowPlaying);
  const setError = useSpotify((s) => s.setError);

  // On mount: figure out the initial state. If no env var → no-config.
  // If tokens are in Dexie → connected (and start polling). Otherwise
  // idle (configured, awaiting user click).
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

  // Poll currently-playing while connected. Spotify doesn't push events
  // server→client for free apps; polling every 5s is well under the
  // 180-req/30s rate limit and feels responsive enough for a HUD.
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
          // Tokens were dropped (auth failed) — flip back to idle.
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

  async function handleClick(e: React.MouseEvent<HTMLButtonElement>) {
    if (!configured) {
      window.alert(
        'Spotify is not yet configured. Create a Spotify app at developer.spotify.com, ' +
          'add NEXT_PUBLIC_SPOTIFY_CLIENT_ID to Vercel, and redeploy.',
      );
      return;
    }

    // Alt-click (or long-press on mobile, see onContextMenu) → unlink.
    if (e.altKey && connection === 'connected') {
      const { unlink } = await import('@/services/SpotifyClient');
      await unlink();
      setConnection('idle');
      setNowPlaying(null);
      return;
    }

    if (connection === 'idle') {
      setConnection('authorizing');
      try {
        await startSpotifyLogin(window.location.pathname);
        // The browser navigates away — anything below this won't run
        // unless startSpotifyLogin throws.
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setError(msg);
        setConnection('idle');
      }
    }
  }

  // Long-press on mobile → unlink. We use contextmenu since touch
  // browsers don't reliably surface alt key.
  async function handleContextMenu(e: React.MouseEvent<HTMLButtonElement>) {
    e.preventDefault();
    if (connection !== 'connected') return;
    if (!window.confirm('Unlink Spotify?')) return;
    const { unlink } = await import('@/services/SpotifyClient');
    await unlink();
    setConnection('idle');
    setNowPlaying(null);
  }

  // What text to show in the right-hand sub-label position
  const subLabel = (() => {
    if (!configured) return 'SETUP';
    if (connection === 'authorizing') return 'CONNECTING…';
    if (connection === 'connected') {
      if (!nowPlaying) return 'IDLE';
      // Truncate: bar is narrow; show track name first, fall back to
      // "ARTIST — TRACK" if there's room (the CSS clamps anyway).
      return nowPlaying.name;
    }
    return 'CONNECT';
  })();

  return (
    <button
      type="button"
      className={styles.pill}
      onClick={handleClick}
      onContextMenu={handleContextMenu}
      disabled={!configured}
      aria-label={
        connection === 'connected' && nowPlaying
          ? `Now playing: ${nowPlaying.name} by ${nowPlaying.artists}`
          : configured
            ? 'Connect Spotify to show now-playing on the HUD'
            : 'Spotify integration setup pending'
      }
      data-state={connection}
    >
      <svg className={styles.icon} viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="10" fill="currentColor" />
        <path
          d="M7 9.5 Q12 8 17 10.5"
          stroke="#000"
          strokeWidth="1.6"
          strokeLinecap="round"
          fill="none"
        />
        <path
          d="M7.5 12.5 Q12 11.2 16.5 13.5"
          stroke="#000"
          strokeWidth="1.4"
          strokeLinecap="round"
          fill="none"
        />
        <path
          d="M8 15.2 Q12 14.2 15.8 16"
          stroke="#000"
          strokeWidth="1.2"
          strokeLinecap="round"
          fill="none"
        />
      </svg>
      <span className={styles.label}>SPOTIFY</span>
      <span className={styles.subLabel}>{subLabel}</span>
    </button>
  );
}
