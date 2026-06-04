import { create } from 'zustand';
import type { RecapStats } from '@/components/DriveRecap/stats';

/**
 * Drive-recap modal state. Holds the computed RecapStats for the
 * just-ended drive + visibility flag. Cleared on dismiss.
 *
 * Kept independent from tripmeterStore + driverScoreStore so:
 *  - the recap modal can mount/unmount without forcing those stores
 *    into transient states the rest of the HUD shouldn't see, and
 *  - a future "recent drives" panel can read RecapStats objects from
 *    the same shape this store uses without first running through
 *    the live stores.
 */

type State = {
  /** When true, BasicHud renders the DriveRecap modal. */
  visible: boolean;
  /** The computed stats for the drive being shown. Null while the
   *  modal is dismissed; populated alongside flipping `visible` true. */
  stats: RecapStats | null;
  /** Reason the recap opened — surfaces in console logs + can drive
   *  small copy tweaks ("drive complete" vs. "you've been parked"). */
  reason: 'manual' | 'idle' | 'arrival' | null;

  /** Open the modal with a fresh set of stats. Idempotent — calling
   *  again while already visible replaces the displayed stats (the
   *  lifecycle hook guards against repeated triggers anyway). */
  open: (stats: RecapStats, reason: State['reason']) => void;

  /** Close the modal + clear the stats. Called by the modal's own
   *  dismiss controls (✕ / DISMISS / start-new-drive). */
  dismiss: () => void;
};

export const useDriveRecap = create<State>((set) => ({
  visible: false,
  stats: null,
  reason: null,

  open(stats, reason) {
    set({ visible: true, stats, reason });
  },

  dismiss() {
    set({ visible: false, stats: null, reason: null });
  },
}));
