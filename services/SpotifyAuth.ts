/**
 * Spotify OAuth 2.0 PKCE flow — the right pattern for browser-side apps
 * (no client secret stored client-side).
 *
 * Flow:
 *   1. User clicks the SpotifyBar pill.
 *   2. We generate a random code_verifier and its SHA-256 code_challenge.
 *      The verifier is stashed in sessionStorage; the challenge ships in
 *      the auth URL.
 *   3. We send the user to https://accounts.spotify.com/authorize.
 *   4. Spotify redirects back to /spotify/callback?code=... on success.
 *   5. The callback page POSTs { code, code_verifier } to Spotify's
 *      /api/token endpoint and gets back { access_token, refresh_token }.
 *   6. Tokens land in Dexie (db.spotifyTokens) and the user is bounced
 *      back to /. SpotifyBar picks them up and starts polling
 *      currently-playing.
 *
 * Refresh: when the access token is within 60s of expiry we POST the
 * refresh_token back for a new access_token. The refresh_token also
 * rotates per Spotify's docs and we save the new one if returned.
 */

const SPOTIFY_AUTH_BASE = 'https://accounts.spotify.com/authorize';
const SPOTIFY_TOKEN_URL = 'https://accounts.spotify.com/api/token';

/** Scopes we request — tuned for a HUD: see now-playing + control playback. */
export const SPOTIFY_SCOPES = [
  'user-read-currently-playing',
  'user-read-playback-state',
  'user-modify-playback-state',
].join(' ');

const PKCE_VERIFIER_KEY = 'ridez-spotify-pkce-verifier';
const PKCE_RETURN_TO_KEY = 'ridez-spotify-return-to';
const PKCE_STATE_KEY = 'ridez-spotify-state';

/** Pull the Client ID at call time so the test bridge can stub it. */
function getClientId(): string | undefined {
  return process.env['NEXT_PUBLIC_SPOTIFY_CLIENT_ID'];
}

/** Per-environment redirect URI. Must exactly match a URL registered in
 * the Spotify app dashboard. */
export function getRedirectUri(): string {
  if (typeof window === 'undefined') return '';
  return `${window.location.origin}/spotify/callback`;
}

/* ── PKCE helpers ──────────────────────────────────────────────────── */

function randomString(length: number): string {
  const possible =
    'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~';
  const values = new Uint8Array(length);
  crypto.getRandomValues(values);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += possible[values[i]! % possible.length];
  }
  return out;
}

async function sha256(input: string): Promise<ArrayBuffer> {
  const data = new TextEncoder().encode(input);
  return crypto.subtle.digest('SHA-256', data);
}

function base64UrlEncode(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]!);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function deriveCodeChallenge(verifier: string): Promise<string> {
  const hashed = await sha256(verifier);
  return base64UrlEncode(hashed);
}

/* ── Public API ────────────────────────────────────────────────────── */

/**
 * Kick off the OAuth flow by redirecting the browser to Spotify. The
 * code_verifier is stored in sessionStorage so the callback page can
 * complete the exchange when the user comes back.
 *
 * Throws if NEXT_PUBLIC_SPOTIFY_CLIENT_ID is not set.
 */
export async function startSpotifyLogin(returnTo = '/'): Promise<void> {
  const clientId = getClientId();
  if (!clientId) {
    throw new Error(
      'NEXT_PUBLIC_SPOTIFY_CLIENT_ID is not set. Configure it in Vercel.',
    );
  }

  const verifier = randomString(64);
  const challenge = await deriveCodeChallenge(verifier);
  // CSRF defense — random `state` value that Spotify will echo back
  // verbatim on the callback. The callback handler compares this
  // against the stored value before accepting the auth code. Without
  // it, an attacker who tricks the user into clicking a crafted
  // callback URL could potentially graft a different account's auth
  // code onto the user's session.
  const state = randomString(32);

  // Stash verifier + state + the page to bounce back to once auth
  // completes. sessionStorage survives the round-trip but clears on
  // tab close.
  sessionStorage.setItem(PKCE_VERIFIER_KEY, verifier);
  sessionStorage.setItem(PKCE_STATE_KEY, state);
  // Open-redirect defense — only same-origin paths are allowed.
  // Anything that isn't a leading-slash path falls back to "/".
  const safeReturnTo = /^\/[^/\\]/.test(returnTo) || returnTo === '/' ? returnTo : '/';
  sessionStorage.setItem(PKCE_RETURN_TO_KEY, safeReturnTo);

  const params = new URLSearchParams({
    client_id: clientId,
    response_type: 'code',
    redirect_uri: getRedirectUri(),
    code_challenge_method: 'S256',
    code_challenge: challenge,
    scope: SPOTIFY_SCOPES,
    state,
  });

  window.location.href = `${SPOTIFY_AUTH_BASE}?${params.toString()}`;
}

export type ExchangeResult = {
  accessToken: string;
  refreshToken: string;
  expiresAtMs: number;
  scope: string;
};

/**
 * Exchange the auth code (received on /spotify/callback) for the actual
 * tokens. Reads the verifier from sessionStorage where startSpotifyLogin
 * stashed it, and validates the `state` echoed back by Spotify to
 * prevent CSRF. Throws if anything is missing, the state doesn't match,
 * or Spotify rejects the code.
 */
export async function exchangeCodeForTokens(
  code: string,
  returnedState: string | null,
): Promise<ExchangeResult> {
  const clientId = getClientId();
  if (!clientId) throw new Error('NEXT_PUBLIC_SPOTIFY_CLIENT_ID missing');

  const verifier = sessionStorage.getItem(PKCE_VERIFIER_KEY);
  if (!verifier) {
    throw new Error('PKCE verifier missing — did the auth flow start in this tab?');
  }

  const expectedState = sessionStorage.getItem(PKCE_STATE_KEY);
  // Always clear the state, regardless of validation outcome — it's
  // single-use. Validation happens against the snapshot we took above.
  sessionStorage.removeItem(PKCE_STATE_KEY);
  if (!expectedState || !returnedState || expectedState !== returnedState) {
    throw new Error(
      'OAuth state mismatch — possible CSRF. Restart the link from RIDEZ.',
    );
  }

  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    redirect_uri: getRedirectUri(),
    client_id: clientId,
    code_verifier: verifier,
  });

  const res = await fetch(SPOTIFY_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  if (!res.ok) {
    const err = await res.text().catch(() => '');
    throw new Error(`Spotify token exchange failed (${res.status}): ${err}`);
  }
  const json = (await res.json()) as {
    access_token: string;
    refresh_token: string;
    expires_in: number;
    scope: string;
  };

  // Verifier served its purpose; clear it.
  sessionStorage.removeItem(PKCE_VERIFIER_KEY);

  return {
    accessToken: json.access_token,
    refreshToken: json.refresh_token,
    expiresAtMs: Date.now() + json.expires_in * 1000,
    scope: json.scope,
  };
}

/**
 * Trade a refresh_token for a new access_token. Returns the rotated
 * refresh token if Spotify gave us one (sometimes they do, sometimes
 * they don't — fall back to the previous one when not returned).
 */
export async function refreshAccessToken(
  oldRefreshToken: string,
): Promise<ExchangeResult> {
  const clientId = getClientId();
  if (!clientId) throw new Error('NEXT_PUBLIC_SPOTIFY_CLIENT_ID missing');

  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: oldRefreshToken,
    client_id: clientId,
  });

  const res = await fetch(SPOTIFY_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  if (!res.ok) {
    const err = await res.text().catch(() => '');
    throw new Error(`Spotify refresh failed (${res.status}): ${err}`);
  }
  const json = (await res.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in: number;
    scope: string;
  };

  return {
    accessToken: json.access_token,
    refreshToken: json.refresh_token ?? oldRefreshToken,
    expiresAtMs: Date.now() + json.expires_in * 1000,
    scope: json.scope,
  };
}

export function popReturnTo(): string {
  const v = sessionStorage.getItem(PKCE_RETURN_TO_KEY) ?? '/';
  sessionStorage.removeItem(PKCE_RETURN_TO_KEY);
  // Defense-in-depth: even though startSpotifyLogin already filters
  // returnTo at write-time, re-validate at read-time. Only same-origin
  // path-style values pass; anything else (full URLs, protocol-relative
  // URLs, encoded redirects) falls back to "/".
  if (v === '/' || /^\/[^/\\]/.test(v)) return v;
  return '/';
}
