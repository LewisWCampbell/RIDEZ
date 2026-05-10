import { create } from 'zustand';
import type { NowPlayingTrack } from '@/services/SpotifyClient';

export type SpotifyConnectionState =
  | 'no-config' // env var missing
  | 'idle'      // configured but not authorized
  | 'authorizing'
  | 'connected' // tokens stored
  | 'error';

export type SpotifyState = {
  connection: SpotifyConnectionState;
  nowPlaying: NowPlayingTrack | null;
  /** Last error message surfaced to the UI (e.g. token exchange failed). */
  errorMessage: string | null;

  setConnection: (s: SpotifyConnectionState) => void;
  setNowPlaying: (t: NowPlayingTrack | null) => void;
  setError: (msg: string | null) => void;
};

export const useSpotify = create<SpotifyState>((set) => ({
  connection: 'no-config',
  nowPlaying: null,
  errorMessage: null,

  setConnection(connection) {
    set({ connection });
  },
  setNowPlaying(nowPlaying) {
    set({ nowPlaying });
  },
  setError(errorMessage) {
    set({ errorMessage });
  },
}));
