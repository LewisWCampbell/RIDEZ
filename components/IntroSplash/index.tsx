'use client';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import styles from './index.module.css';

/**
 * Full-screen intro splash that plays the RIDEZ logo + racing
 * stripes as a dramatic single animated beat BEFORE any of the
 * entry-screen tiles appear.
 *
 * Three lifecycle phases controlled by CSS animations on the
 * children:
 *
 *   1. The overlay renders immediately on mount, covering the
 *      entry screen in pure black.
 *   2. The wordmark scales in, stripes race in one-by-one
 *      (green → red), the tagline fades up. ~1.4 s of motion.
 *   3. At {@link SPLASH_DURATION_MS} − {@link FADE_OUT_MS}, a
 *      data-attribute flip triggers the overlay's own fade-out
 *      keyframe; at SPLASH_DURATION_MS the component unmounts,
 *      revealing the entry screen behind it (which has been
 *      mounted and ready the whole time — the splash is purely
 *      cosmetic, never blocks data fetching or hydration).
 *
 * Session-gated via sessionStorage so navigating away to /drive/
 * basic and back doesn't replay the splash. Cleared on full page
 * reload, which matches the "cinematic on first load" intent.
 *
 * `prefers-reduced-motion: reduce` skips the splash entirely and
 * marks it as "seen" so the rest of the session matches.
 *
 * Tap-anywhere-to-skip — the user can dismiss early; same flag
 * gets set so subsequent re-mounts don't replay.
 */

const SPLASH_DURATION_MS = 2200;
const FADE_OUT_MS = 400;
const SESSION_KEY = 'ridez-splash-seen';

export function IntroSplash() {
  // `null` = pre-effect (SSR / first render before we know the
  // session-storage state). `true` = playing. `false` = already
  // seen / dismissed / reduced-motion. Three-state so we don't
  // briefly flash the splash on hydration before the effect runs.
  const [visible, setVisible] = useState<boolean | null>(null);
  // `fading` flips ~400 ms before the unmount so the overlay's
  // CSS fade-out can play before the React tree removes it.
  const [fading, setFading] = useState(false);

  // Ref to the dismiss-timer so a tap-to-skip can clear it.
  const dismissTimerRef = useRef<number | null>(null);
  const fadeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    // ── Reduced-motion guard ────────────────────────────────────
    // Users who've opted out of motion at the OS level skip the
    // splash entirely. We still set the sessionStorage flag so
    // any later mounts in the same session also skip — it would
    // be jarring to play it later in the session if the user
    // happened to toggle reduced-motion off mid-flow.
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
    // If the user has already seen the splash this session
    // (e.g. they navigated to /drive/basic and back to /), don't
    // replay it.
    try {
      if (sessionStorage.getItem(SESSION_KEY) === '1') {
        setVisible(false);
        return;
      }
    } catch {
      /* sessionStorage may be unavailable — proceed without it,
       * which means the splash plays every mount in such cases.
       * Acceptable degradation. */
    }

    // First time this session — play the splash.
    setVisible(true);

    // Schedule the fade-out start, then the actual unmount. Two
    // timers so the fade-out CSS animation has time to finish
    // before the component is removed from the DOM.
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

  // Tap-to-skip — clear any pending timers, flag the session as
  // seen, and start the fade-out immediately. Same end state as
  // the natural unmount.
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
    // Let the CSS fade-out play before we tear down the tree.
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
       *  that animate slowly across the overlay, reinforcing the
       *  "HUD instrumentation" theme during the splash. Behind
       *  the logo block, decorative. */}
      <div className={styles.scanlines} aria-hidden="true" />

      <div className={styles.logoBlock}>
        <div className={styles.title}>RIDEZ</div>
        <div className={styles.stripes} aria-hidden="true">
          <span className={`${styles.stripe} ${styles.stripeGreen}`} />
          <span className={`${styles.stripe} ${styles.stripeYellow}`} />
          <span className={`${styles.stripe} ${styles.stripeOrange}`} />
          <span className={`${styles.stripe} ${styles.stripeRed}`} />
        </div>
        <div className={styles.tagline}>DRIVING HUD · PWA</div>
      </div>
    </div>
  );

  return createPortal(overlay, document.body);
}
