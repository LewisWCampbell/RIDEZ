'use client';
import { useState } from 'react';
import styles from './index.module.css';

/**
 * Spotify status pill, sized to sit next to the GPS/MOTION/WAKE status
 * bar in the top-left. UI-only scaffold for now — the actual OAuth +
 * now-playing wiring lands once `NEXT_PUBLIC_SPOTIFY_CLIENT_ID` is set
 * in the Vercel project (see docs/STATE.md).
 *
 * States we render:
 *   no-config  — env var missing; pill is disabled, prompts setup.
 *   idle       — configured but the user hasn't authorized yet.
 *   connected  — placeholder for "now playing" once auth is wired.
 */
export function SpotifyBar() {
  const clientId = process.env['NEXT_PUBLIC_SPOTIFY_CLIENT_ID'];
  const configured = Boolean(clientId);

  const [state, setState] = useState<'idle' | 'authorizing' | 'connected'>('idle');

  function handleClick() {
    if (!configured) {
      // Friendly hint until the dashboard is set up.
      window.alert(
        'Spotify is not yet configured. Create a Spotify app at developer.spotify.com, ' +
          'set NEXT_PUBLIC_SPOTIFY_CLIENT_ID in Vercel, and redeploy.',
      );
      return;
    }
    if (state === 'idle') {
      setState('authorizing');
      // TODO: PKCE OAuth flow → /spotify/callback → token in Dexie
      // For now just flip back so the pill doesn't get stuck.
      window.setTimeout(() => setState('idle'), 1200);
      return;
    }
  }

  // Visual state: disabled when no env var, otherwise active CTA.
  const stateLabel = !configured
    ? 'SETUP'
    : state === 'authorizing'
      ? 'CONNECTING…'
      : state === 'connected'
        ? 'LINKED'
        : 'CONNECT';

  return (
    <button
      type="button"
      className={styles.pill}
      onClick={handleClick}
      disabled={!configured}
      aria-label={
        configured
          ? 'Connect Spotify to show now-playing on the HUD'
          : 'Spotify integration setup pending'
      }
      data-state={!configured ? 'no-config' : state}
    >
      <svg
        className={styles.icon}
        viewBox="0 0 24 24"
        aria-hidden="true"
      >
        {/* Spotify bird-eye logo: outer circle + 3 stacked sound waves */}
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
      <span className={styles.subLabel}>{stateLabel}</span>
    </button>
  );
}
