'use client';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import styles from './index.module.css';
import { useTutorial } from '@/stores/tutorialStore';
import { TUTORIAL_STEPS } from './steps';

/**
 * First-run + replay tutorial overlay.
 *
 * Mounted by BasicHud, renders nothing unless `useTutorial().visible`
 * is true. Spotlight cutout via SVG mask: a full-screen dim rect with
 * a rounded-rect hole punched at the current step's target. Caption
 * tile floats beside the hole and auto-flips above/below depending on
 * where the target sits on screen.
 *
 * Re-measures the target rect on:
 *  - step change (new target)
 *  - window resize (orientation flip, browser chrome show/hide)
 *  - ResizeObserver firing on the target (rare — HUD geometry is mostly
 *    static — but covers things like the TOP ROADS panel collapsing or
 *    the search bar expanding)
 *
 * Close paths:
 *  - SKIP TOUR  → useTutorial().skip()      (closes immediately)
 *  - ✕          → useTutorial().skip()
 *  - ESC key    → useTutorial().skip()
 *  - last NEXT  → useTutorial().complete()  (same end state, distinct
 *                 telemetry signal)
 *  - backdrop   → no-op (prevents accidental dismissal mid-step)
 *
 * On every close path, if source === 'first-run', stamp localStorage
 * so the auto-trigger never fires again. Replays don't stamp.
 */

const FIRST_RUN_KEY = 'ridez-tutorial-seen-v1';

type TargetRect = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export function Tutorial() {
  const visible = useTutorial((s) => s.visible);
  const stepIndex = useTutorial((s) => s.stepIndex);
  const source = useTutorial((s) => s.source);
  const next = useTutorial((s) => s.next);
  const back = useTutorial((s) => s.back);
  const skip = useTutorial((s) => s.skip);

  const step = TUTORIAL_STEPS[stepIndex];

  // SSR / portal safety gate.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  // Measured rect of the spotlight target (null = no target = centered
  // caption / no cutout).
  const [targetRect, setTargetRect] = useState<TargetRect | null>(null);

  // Viewport size — needed to size the SVG overlay + decide where the
  // caption tile sits (above vs below the spotlight).
  const [viewport, setViewport] = useState(() => ({
    w: typeof window === 'undefined' ? 0 : window.innerWidth,
    h: typeof window === 'undefined' ? 0 : window.innerHeight,
  }));
  useEffect(() => {
    function onResize() {
      setViewport({ w: window.innerWidth, h: window.innerHeight });
    }
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Re-measure target on step change + on resize + via a
  // ResizeObserver on the target. Synchronous useLayoutEffect so the
  // first paint of the new step already has the right cutout.
  useLayoutEffect(() => {
    if (!visible || !step) {
      setTargetRect(null);
      return;
    }
    // Destructure into locals so the inner closures don't have to
    // re-narrow `step` (TS doesn't propagate narrowing across closures).
    const { targetSelector, padding } = step;
    if (targetSelector === null) {
      setTargetRect(null);
      return;
    }

    let observer: ResizeObserver | null = null;
    let rafId = 0;

    function measure() {
      const el = document.querySelector(targetSelector as string);
      if (!el) {
        setTargetRect(null);
        return;
      }
      const r = el.getBoundingClientRect();
      setTargetRect({
        x: r.left - padding,
        y: r.top - padding,
        width: r.width + padding * 2,
        height: r.height + padding * 2,
      });
    }

    // First measure on next frame so any transition/animation that
    // just started (e.g. the HUD chassis sliding up) has settled.
    rafId = requestAnimationFrame(measure);

    const el = document.querySelector(targetSelector);
    if (el && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => measure());
      observer.observe(el);
    }

    return () => {
      cancelAnimationFrame(rafId);
      observer?.disconnect();
    };
  }, [visible, step, viewport.w, viewport.h]);

  // ESC to skip. Only attached while the overlay is visible.
  useEffect(() => {
    if (!visible) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleSkip();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        next();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        back();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, stepIndex]);

  function stampSeen() {
    try {
      localStorage.setItem(FIRST_RUN_KEY, '1');
    } catch {
      // Safari private mode etc. — non-fatal, the tour just shows
      // again next session.
    }
  }

  function handleSkip() {
    if (source === 'first-run') stampSeen();
    skip();
  }

  function handleNext() {
    const isLast = stepIndex >= TUTORIAL_STEPS.length - 1;
    if (isLast && source === 'first-run') stampSeen();
    next();
  }

  if (!visible || !mounted || !step) return null;

  const totalSteps = TUTORIAL_STEPS.length;
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === totalSteps - 1;

  // Decide caption position. With a target, place the caption on the
  // opposite half of the screen from the spotlight; without a target,
  // centre it. Captions get a sensible max-width so they don't stretch
  // edge-to-edge on landscape.
  let captionStyle: React.CSSProperties;
  if (!targetRect) {
    captionStyle = {
      left: '50%',
      top: '50%',
      transform: 'translate(-50%, -50%)',
    };
  } else {
    const targetCenterY = targetRect.y + targetRect.height / 2;
    const placeBelow = targetCenterY < viewport.h / 2;
    if (placeBelow) {
      captionStyle = {
        left: '50%',
        top: `${Math.min(targetRect.y + targetRect.height + 20, viewport.h - 220)}px`,
        transform: 'translate(-50%, 0)',
      };
    } else {
      captionStyle = {
        left: '50%',
        bottom: `${Math.min(viewport.h - targetRect.y + 20, viewport.h - 220)}px`,
        transform: 'translate(-50%, 0)',
      };
    }
  }

  const overlay = (
    <div
      className={styles.root}
      role="dialog"
      aria-modal="true"
      aria-label={`Tutorial: ${step.title}`}
    >
      {/* SVG overlay — fills the viewport. When there's a target, a
       *  rounded-rect mask cutout reveals the actual HUD element
       *  underneath; without a target, the whole screen dims uniformly. */}
      <svg
        className={styles.spotlightSvg}
        width={viewport.w}
        height={viewport.h}
        viewBox={`0 0 ${viewport.w} ${viewport.h}`}
        aria-hidden="true"
      >
        <defs>
          <mask id="ridez-tutorial-spotlight">
            {/* White = dimmed area, black = cutout (revealed). */}
            <rect x={0} y={0} width={viewport.w} height={viewport.h} fill="white" />
            {targetRect && (
              <rect
                x={targetRect.x}
                y={targetRect.y}
                width={targetRect.width}
                height={targetRect.height}
                rx={10}
                ry={10}
                fill="black"
              />
            )}
          </mask>
        </defs>
        <rect
          x={0}
          y={0}
          width={viewport.w}
          height={viewport.h}
          fill="rgba(0, 0, 0, 0.72)"
          mask="url(#ridez-tutorial-spotlight)"
        />
        {/* Bright outline around the cutout — same cyan as the rest of
         *  the HUD chrome. Reads as a "look here" frame around the
         *  highlighted element. */}
        {targetRect && (
          <rect
            x={targetRect.x}
            y={targetRect.y}
            width={targetRect.width}
            height={targetRect.height}
            rx={10}
            ry={10}
            fill="none"
            stroke="var(--neon-cyan)"
            strokeWidth={1.5}
            strokeOpacity={0.85}
            className={styles.spotlightFrame}
          />
        )}
      </svg>

      {/* Caption tile — boxy 4 px radius, brand stripe top, mono caps
       *  kicker. Same visual vocabulary as the Drive Recap modal so
       *  the two surfaces feel like siblings. */}
      <div className={styles.caption} style={captionStyle}>
        <div className={styles.brandStripe} aria-hidden="true" />

        <button
          type="button"
          className={styles.closeBtn}
          onClick={handleSkip}
          aria-label="Close tutorial"
        >
          ✕
        </button>

        <div className={styles.kicker}>
          STEP {stepIndex + 1} / {totalSteps} · {step.kicker.toUpperCase()}
        </div>
        <div className={styles.title}>{step.title}</div>
        <p className={styles.body}>{step.body}</p>

        {/* Progress dots — visual reinforcement for which step you're
         *  on. Each dot is non-interactive (taps are a footgun mid-tour). */}
        <div className={styles.dots} aria-hidden="true">
          {TUTORIAL_STEPS.map((s, i) => (
            <span
              key={s.id}
              className={styles.dot}
              data-active={i === stepIndex ? 'true' : undefined}
              data-past={i < stepIndex ? 'true' : undefined}
            />
          ))}
        </div>

        <div className={styles.nav}>
          <button
            type="button"
            className={styles.skipBtn}
            onClick={handleSkip}
          >
            SKIP TOUR
          </button>
          <div className={styles.navRight}>
            {!isFirst && (
              <button
                type="button"
                className={styles.backBtn}
                onClick={back}
              >
                ← BACK
              </button>
            )}
            <button
              type="button"
              className={styles.nextBtn}
              onClick={handleNext}
            >
              {isLast ? 'START DRIVING ▶' : 'NEXT →'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return createPortal(overlay, document.body);
}
