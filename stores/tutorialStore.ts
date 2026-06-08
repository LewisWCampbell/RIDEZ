import { create } from 'zustand';

/**
 * Tutorial overlay state. Drives the first-run spotlight tour + the
 * "?" replay pill on the HUD. Kept independent of every other store
 * so opening / closing the tour can't accidentally tug on the trip
 * meter, the drive recap, or anything else.
 *
 * Flow:
 *   useFirstRunTutorial() → checks localStorage on first HUD mount,
 *     calls open('first-run') if the flag isn't set.
 *   "?" replay pill        → calls open('replay'); always available
 *     regardless of whether the user has seen the tour before.
 *   Tutorial component     → drives next() / back() / skip() /
 *     complete() from its UI.
 *
 * `source` lets the close handlers tell first-run from replay so
 * only first-run completions stamp localStorage (replays don't need
 * to — the flag is already set, and we want repeat replays to be
 * silent).
 */

export type TutorialSource = 'first-run' | 'replay';

type State = {
  /** When true, BasicHud renders the Tutorial overlay. */
  visible: boolean;
  /** Zero-indexed step. The component reads steps[stepIndex]. */
  stepIndex: number;
  /** What opened this run. Used by the close handler. */
  source: TutorialSource | null;

  /** Total number of steps. Set by the Tutorial component on mount
   *  so the store doesn't need to import the step list. */
  totalSteps: number;

  /** Open the overlay at step 0. Idempotent — opening while already
   *  visible just resets to step 0 with the new source. */
  open: (source: TutorialSource, totalSteps: number) => void;
  /** Advance to the next step, or call complete() if at the last one. */
  next: () => void;
  /** Step back one (clamped at 0). */
  back: () => void;
  /** Dismiss + mark as "user chose not to finish". Closes silently. */
  skip: () => void;
  /** Dismiss + mark as "user reached the end". Same close behaviour
   *  as skip — the distinction is only there for future analytics. */
  complete: () => void;
};

export const useTutorial = create<State>((set, get) => ({
  visible: false,
  stepIndex: 0,
  source: null,
  totalSteps: 0,

  open(source, totalSteps) {
    set({ visible: true, stepIndex: 0, source, totalSteps });
  },

  next() {
    const { stepIndex, totalSteps } = get();
    if (stepIndex >= totalSteps - 1) {
      get().complete();
      return;
    }
    set({ stepIndex: stepIndex + 1 });
  },

  back() {
    const { stepIndex } = get();
    if (stepIndex <= 0) return;
    set({ stepIndex: stepIndex - 1 });
  },

  skip() {
    set({ visible: false, stepIndex: 0, source: null });
  },

  complete() {
    set({ visible: false, stepIndex: 0, source: null });
  },
}));
