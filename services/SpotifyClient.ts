import { db, type SpotifyTokensRecord } from '@/db/schema';
import { refreshAccessToken } from './SpotifyAuth';

const API = 'https://api.spotify.com/v1';

export type NowPlayingTrack = {
  id: string;
  name: string;
  artists: string;
  albumArtUrl: string | null;
  durationMs: number;
  progressMs: number;
  isPlaying: boolean;
};

/**
 * Get the persisted tokens and refresh if the access token is within
 * 60 seconds of expiry. Returns null if the user has never linked or if
 * the refresh fails (in which case we wipe the row so the UI flips back
 * to "connect").
 */
async function getValidTokens(): Promise<SpotifyTokensRecord | null> {
  const stored = await db.spotifyTokens.get('singleton');
  if (!stored) return null;

  const REFRESH_THRESHOLD_MS = 60_000;
  if (stored.expiresAtMs - Date.now() > REFRESH_THRESHOLD_MS) {
    return stored;
  }

  try {
    const refreshed = await refreshAccessToken(stored.refreshToken);
    const next: SpotifyTokensRecord = {
      id: 'singleton',
      accessToken: refreshed.accessToken,
      refreshToken: refreshed.refreshToken,
      expiresAtMs: refreshed.expiresAtMs,
      scope: refreshed.scope,
      linkedAtMs: stored.linkedAtMs,
    };
    await db.spotifyTokens.put(next);
    return next;
  } catch (err) {
    console.warn('[spotify] refresh failed, dropping tokens', err);
    await db.spotifyTokens.delete('singleton');
    return null;
  }
}

async function spotifyFetch(path: string, init?: RequestInit): Promise<Response> {
  const tokens = await getValidTokens();
  if (!tokens) throw new Error('not-linked');
  return fetch(`${API}${path}`, {
    ...init,
    headers: {
      ...(init?.headers ?? {}),
      Authorization: `Bearer ${tokens.accessToken}`,
    },
  });
}

/**
 * GET /me/player/currently-playing — returns null when nothing is playing
 * (Spotify returns 204 No Content in that case). Throws "not-linked" if
 * the user hasn't authorized.
 */
export async function getCurrentlyPlaying(): Promise<NowPlayingTrack | null> {
  const res = await spotifyFetch('/me/player/currently-playing');
  if (res.status === 204) return null;
  if (res.status === 401) {
    // Token rejected even after refresh — drop it.
    await db.spotifyTokens.delete('singleton');
    throw new Error('not-linked');
  }
  if (!res.ok) {
    throw new Error(`Spotify currently-playing failed: ${res.status}`);
  }
  const json = await res.json();
  const item = json.item;
  if (!item || item.type !== 'track') return null;
  return {
    id: item.id,
    name: item.name,
    artists: (item.artists ?? []).map((a: { name: string }) => a.name).join(', '),
    albumArtUrl: item.album?.images?.[item.album.images.length - 1]?.url ?? null,
    durationMs: item.duration_ms,
    progressMs: json.progress_ms ?? 0,
    isPlaying: !!json.is_playing,
  };
}

/* ── Playback controls (Premium-only, but the API call is fire-and-
 * forget — Spotify just 403s for free accounts and we can surface that
 * in the UI later). */

export async function play(): Promise<void> {
  await spotifyFetch('/me/player/play', { method: 'PUT' });
}
export async function pause(): Promise<void> {
  await spotifyFetch('/me/player/pause', { method: 'PUT' });
}
export async function next(): Promise<void> {
  await spotifyFetch('/me/player/next', { method: 'POST' });
}
export async function previous(): Promise<void> {
  await spotifyFetch('/me/player/previous', { method: 'POST' });
}

export async function isLinked(): Promise<boolean> {
  const stored = await db.spotifyTokens.get('singleton');
  return !!stored;
}

export async function unlink(): Promise<void> {
  await db.spotifyTokens.delete('singleton');
}
