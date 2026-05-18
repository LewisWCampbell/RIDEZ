'use client';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import styles from './index.module.css';

/**
 * Full-screen intro splash that plays the RIDEZ app icon (the
 * striped-R logo served from /icons/icon-512.png) as an animated
 * cinematic beat BEFORE the entry-screen tiles appear.
 *
 * Animation has three visible phases:
 *
 *   1. Spin-in (100 → 1200 ms): icon rotates one full turn
 *      counter-clockwise from -360° → 0° while scaling from
 *      0.6× → 1.0× and fading in. Glow ramps up over the same
 *      window. The decel curve (cubic-bezier(0.16, 1, 0.3, 1))
 *      front-loads the rotation speed so the icon visibly spins
 *      hard then settles into place rather than crawling around.
 *
 *   2. Shine sweep (1200 → 2000 ms): a diagonal white light
 *      gradient travels across the icon from bottom-left to
 *      top-right. The shine is clipped to the icon's alpha shape
 *      via CSS `mask-image: url(/icons/icon-512.png)`, so the
 *      light only appears WHERE THE ICON IS — even though the
 *      icon has transparent rounded corners. This is the moment
 *      that visibly "animates" the image surface itself rather
 *      than just the bounding box.
 *
 *   3. Tagline + fade-out (1100 → 2200 ms): the "DRIVING HUD ·
 *      PWA" caption fades up after the spin lands, and the
 *      whole overlay fades to transparent in the last 400 ms.
 *
 * Session-gated via `sessionStorage` so navigating away and back
 * doesn't replay. `prefers-reduced-motion: reduce` skips entirely.
 * Tap-anywhere-to-skip — clears the dismiss timers, plays the
 * fade-out, sets the seen flag.
 */

const SPLASH_DURATION_MS = 2200;
const FADE_OUT_MS = 400;
/* Bumped to `-spin-v1` so users who saw the previous icon-with-
 * zoom-in version get exactly one replay of the spin + shine
 * iteration before the gate locks them out again. The previous
 * key was `-icon-v1`; next animation revision bumps this again. */
const SESSION_KEY = 'ridez-splash-seen-spin-v1';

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
       *  that drift across the overlay during the splash, ties
       *  back to the "HUD instrumentation" theme. */}
      <div className={styles.scanlines} aria-hidden="true" />

      <div className={styles.logoBlock}>
        {/* `.iconWrap` is the relative container that anchors the
         *  shine overlay. The `<img>` and the `.shine` element are
         *  sized to the same wrapper so the shine's alpha mask
         *  lines up pixel-for-pixel with the visible icon. */}
        <div className={styles.iconWrap}>
          <img
            src="/icons/icon-512.png"
            alt=""
            aria-hidden="true"
            className={styles.icon}
            decoding="async"
            /* fetchPriority high so the icon loads before any
             * less-critical assets the entry screen might be
             * pulling — the splash is cosmetic but sits on the
             * critical path between the user landing and seeing
             * usable UI. */
            fetchPriority="high"
          />
          {/* Shine overlay — animated gradient clipped to the
           *  icon's alpha mask. See the .shine rule in CSS for the
           *  mask-image + animation details. Pointer-events:none
           *  so it doesn't intercept the tap-to-skip handler on
           *  the overlay. */}
          <div className={styles.shine} aria-hidden="true" />
        </div>
        <div className={styles.tagline}>DRIVING HUD · PWA</div>
      </div>
    </div>
  );

  return createPortal(overlay, document.body);
}
