import { create } from 'zustand';
import type { RecapStats } from '@/components/DriveRecap/stats';
import type { TripSample } from '@/db/schema';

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
  /** Raw trip samples for the drive — fed to the replay timeline
   *  builder so the recap can play + export the animated clip. Null
   *  while dismissed. Kept separate from `stats` (which is the
   *  derived, serializable summary). */
  samples: TripSample[] | null;
  /** Reason the recap opened — surfaces in console logs + can drive
   *  small copy tweaks ("drive complete" vs. "you've been parked"). */
  reason: 'manual' | 'idle' | 'arrival' | null;

  /** Open the modal with a fresh set of stats + the raw samples that
   *  produced them. Idempotent — calling again while already visible
   *  replaces the displayed drive (the lifecycle hook guards against
   *  repeated triggers anyway). */
  open: (
    stats: RecapStats,
    reason: State['reason'],
    samples: TripSample[],
  ) => void;

  /** Close the modal + clear the stats. Called by the modal's own
   *  dismiss controls (✕ / DISMISS / start-new-drive). */
  dismiss: () => void;
};

export const useDriveRecap = create<State>((set) => ({
  visible: false,
  stats: null,
  samples: null,
  reason: null,

  open(stats, reason, samples) {
    set({ visible: true, stats, samples, reason });
  },

  dismiss() {
    set({ visible: false, stats: null, samples: null, reason: null });
  },
}));
