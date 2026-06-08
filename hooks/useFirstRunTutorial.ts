'use client';
import { useEffect, useRef } from 'react';
import { useTutorial } from '@/stores/tutorialStore';
import { TUTORIAL_STEPS } from '@/components/Tutorial/steps';

/**
 * First-run gate for the Tutorial overlay.
 *
 * Called once from BasicHud (the HUD-ready surface; the entry screen
 * + permission gate already happened before this mounts). On mount,
 * checks localStorage:
 *  - flag set       → no-op; the user has seen it
 *  - flag not set   → schedules a 600 ms timer to open('first-run')
 *
 * The delay lets the HUD chassis finish animating in before the
 * spotlight starts measuring + cutting holes. Without it, the first
 * step's target rect would be wrong (transforms still in flight).
 *
 * The localStorage flag is stamped inside the Tutorial component on
 * close — NOT here — because the user might dismiss the overlay
 * before this hook would otherwise see it close. Centralising the
 * stamp on the close path keeps the contract simple: "tutorial saw
 * itself dismissed → don't show again".
 *
 * Replays via the "?" pill bypass this hook entirely; they call
 * useTutorial.getState().open('replay', N) directly.
 */
const FIRST_RUN_KEY = 'ridez-tutorial-seen-v1';
const SETTLE_DELAY_MS = 600;

export function useFirstRunTutorial(): void {
  // Guard against double-fire from React 18 strict-mode double-invoke
  // + remounts. Only ever try once per BasicHud lifetime.
  const triedRef = useRef(false);

  useEffect(() => {
    if (triedRef.current) return;
    triedRef.current = true;

    // SSR / Safari private mode safety. localStorage may not exist
    // or may throw on read.
    let seen = false;
    try {
      seen = localStorage.getItem(FIRST_RUN_KEY) === '1';
    } catch {
      // If we can't read the flag, prefer NOT showing the tour —
      // re-showing every session would be more annoying than missing
      // a first-run experience for some users.
      seen = true;
    }

    if (seen) return;

    const timerId = window.setTimeout(() => {
      useTutorial.getState().open('first-run', TUTORIAL_STEPS.length);
    }, SETTLE_DELAY_MS);

    return () => window.clearTimeout(timerId);
  }, []);
}
