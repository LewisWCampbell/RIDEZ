'use client';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import styles from './index.module.css';

/**
 * Full-screen intro splash that plays the RIDEZ app icon (the
 * striped-R logo used as the PWA install image, served from
 * /icons/icon-512.png) as an animated cinematic beat BEFORE the
 * entry-screen tiles appear.
 *
 * Lifecycle:
 *
 *   1. Overlay mounts on first render, covering the entry screen
 *      in pure black with a faint scanline texture.
 *   2. The 512×512 icon zooms in from 1.55× scale + transparent →
 *      1.0× + fully bright, with a neon-red drop-shadow ramping
 *      up so the logo reads as "glowing on a HUD instrument
 *      panel" rather than a flat raster.
 *   3. "DRIVING HUD · PWA" tagline fades up below the icon.
 *   4. The icon does one gentle pulse (~1.0 → 1.05 → 1.0) to
 *      sell the "alive" feel before dismissing.
 *   5. Overlay fades out over 400 ms and the component unmounts;
 *      entry screen is revealed (it's been mounted + ready behind
 *      the splash the whole time, no perceived load delay).
 *
 * Session-gated via `sessionStorage` so navigating away and back
 * doesn't replay. `prefers-reduced-motion: reduce` skips entirely.
 * Tap-anywhere-to-skip — clears the dismiss timers, plays the
 * fade-out, sets the seen flag.
 */

const SPLASH_DURATION_MS = 2200;
const FADE_OUT_MS = 400;
/* Bumped to `-icon-v1` when we switched from the text wordmark
 * + racing-stripes splash to the PWA app-icon image splash.
 * Users with a stale `ridez-splash-seen` flag from the previous
 * version would otherwise skip the new splash on their next
 * mount in the same tab session; the version suffix forces one
 * replay so they see the new icon-based intro. Bump again the
 * next time the splash design changes meaningfully. */
const SESSION_KEY = 'ridez-splash-seen-icon-v1';

export function IntroSplash() {
  // `null` = pre-effect (SSR / first render before we know the
  // session-storage state). `true` = playing. `false` = already
  // seen / dismissed / reduced-motion. Three-state so we don't
  // briefly flash the splash on hydration before the effect runs.
  const [visible, setVisible] = useState<boolean | null>(null);
  // `fading` flips ~400 ms before the unmount so the overlay's
  // CSS fade-out can play before React removes the tree.
  const [fading, setFading] = useState(false);

  const dismissTimerRef = useRef<number | null>(null);
  const fadeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    // ── Reduced-motion guard ────────────────────────────────────
    // Users who've opted out of motion at the OS level skip the
    // splash entirely. We still set the sessionStorage flag so
    // any later mount in the same session also skips.
    const prefersReducedMotion =
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) {
      setVisible(false);
      try {
        sessionStorage.setItem(SESSION_KEY, '1');
      } catch {
        /* sessionStorage can throw in private-browsing edge cases */
      }
      return;
    }

    // ── Session-storage gate ────────────────────────────────────
    try {
      if (sessionStorage.getItem(SESSION_KEY) === '1') {
        setVisible(false);
        return;
      }
    } catch {
      /* sessionStorage may be unavailable — proceed without it. */
    }

    // First time this session — play the splash.
    setVisible(true);

    fadeTimerRef.current = window.setTimeout(() => {
      setFading(true);
    }, SPLASH_DURATION_MS - FADE_OUT_MS);
    dismissTimerRef.current = window.setTimeout(() => {
      setVisible(false);
      try {
        sessionStorage.setItem(SESSION_KEY, '1');
      } catch {
        /* see above */
      }
    }, SPLASH_DURATION_MS);

    return () => {
      if (fadeTimerRef.current !== null)
        window.clearTimeout(fadeTimerRef.current);
      if (dismissTimerRef.current !== null)
        window.clearTimeout(dismissTimerRef.current);
    };
  }, []);

  // Tap-to-skip — clear pending timers, flag as seen, fade out
  // immediately. Same end state as the natural unmount.
  function handleSkip(): void {
    if (fadeTimerRef.current !== null) {
      window.clearTimeout(fadeTimerRef.current);
      fadeTimerRef.current = null;
    }
    if (dismissTimerRef.current !== null) {
      window.clearTimeout(dismissTimerRef.current);
      dismissTimerRef.current = null;
    }
    setFading(true);
    window.setTimeout(() => {
      setVisible(false);
      try {
        sessionStorage.setItem(SESSION_KEY, '1');
      } catch {
        /* see above */
      }
    }, FADE_OUT_MS);
  }

  if (visible !== true) return null;
  if (typeof document === 'undefined') return null;

  const overlay = (
    <div
      className={styles.overlay}
      data-fading={fading ? 'true' : 'false'}
      role="presentation"
      aria-hidden="true"
      onClick={handleSkip}
    >
      {/* Subtle scanline backdrop — repeating low-opacity stripes
       *  that drift across the overlay, reinforcing the "HUD
       *  instrumentation" theme behind the icon. */}
      <div className={styles.scanlines} aria-hidden="true" />

      <div className={styles.logoBlock}>
        {/* The PWA install icon — striped-R logo served from
         *  /icons/icon-512.png. Sized via CSS, NOT the source's
         *  512 px native, so the displayed splash size adapts to
         *  phone vs tablet via the @media breakpoint. */}
        <img
          src="/icons/icon-512.png"
          alt=""
          aria-hidden="true"
          className={styles.icon}
          decoding="async"
          /* `fetchpriority="high"` so the icon loads before any
           * less-critical assets the rest of the page might be
           * pulling — the splash is purely cosmetic but it sits
           * on the critical path between the user landing and
           * seeing usable UI, so we want its image up fast. */
          fetchPriority="high"
        />
        <div className={styles.tagline}>DRIVING HUD · PWA</div>
      </div>
    </div>
  );

  return createPortal(overlay, document.body);
}
