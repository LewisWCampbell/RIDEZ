'use client';
import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { exchangeCodeForTokens, popReturnTo } from '@/services/SpotifyAuth';
import { db } from '@/db/schema';

/**
 * Client Component that performs the actual PKCE token exchange when
 * the user is bounced back from Spotify. Lives inside the parent page's
 * <Suspense> boundary so calling `useSearchParams()` doesn't break
 * static prerendering.
 *
 * Reads `?code=...` (success) or `?error=...` (denied / failed),
 * exchanges the code, persists tokens to Dexie, and bounces the user
 * back to wherever they came from.
 */
export function CallbackHandler() {
  const router = useRouter();
  const params = useSearchParams();
  const code = params.get('code');
  const errorParam = params.get('error');
  const stateParam = params.get('state');

  // Initial status + message derive from URL params during render — no
  // synchronous setState in the effect, just the async exchange.
  const [status, setStatus] = useState<'working' | 'ok' | 'error'>(() =>
    errorParam || !code ? 'error' : 'working',
  );
  const [message, setMessage] = useState<string>(() => {
    if (errorParam) return `Spotify denied the link: ${errorParam}`;
    if (!code) return 'No auth code returned from Spotify.';
    return 'Linking your Spotify account…';
  });

  useEffect(() => {
    if (!code || errorParam) return;

    let cancelled = false;
    (async () => {
      try {
        const tokens = await exchangeCodeForTokens(code, stateParam);
        if (cancelled) return;
        await db.spotifyTokens.put({
          id: 'singleton',
          accessToken: tokens.accessToken,
          refreshToken: tokens.refreshToken,
          expiresAtMs: tokens.expiresAtMs,
          scope: tokens.scope,
          linkedAtMs: Date.now(),
        });
        if (cancelled) return;
        setStatus('ok');
        setMessage('Linked. Bouncing back…');
        const returnTo = popReturnTo();
        window.setTimeout(() => router.replace(returnTo), 400);
      } catch (err) {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : String(err);
        setStatus('error');
        setMessage(`Link failed: ${msg}`);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [code, errorParam, router, stateParam]);

  return (
    <div>
      <div
        style={{
          fontSize: 14,
          letterSpacing: '0.2em',
          fontWeight: 900,
          textShadow: '0 0 8px rgba(30, 215, 96, 0.6)',
          marginBottom: 12,
        }}
      >
        ♫ SPOTIFY ·{' '}
        {status === 'working' ? 'LINKING…' : status === 'ok' ? 'LINKED' : 'ERROR'}
      </div>
      <div
        style={{
          fontSize: 12,
          color: status === 'error' ? '#ff6b6b' : '#aaa',
          maxWidth: 480,
        }}
      >
        {message}
      </div>
      {status === 'error' && (
        <button
          type="button"
          onClick={() => router.replace('/')}
          style={{
            marginTop: 24,
            padding: '8px 14px',
            background: 'transparent',
            border: '1px solid #1ed760',
            borderRadius: 6,
            color: '#1ed760',
            cursor: 'pointer',
            fontFamily: 'inherit',
            fontWeight: 800,
            letterSpacing: '0.15em',
            textTransform: 'uppercase',
          }}
        >
          Back to drive
        </button>
      )}
    </div>
  );
}
