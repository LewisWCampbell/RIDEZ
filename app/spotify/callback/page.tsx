import { Suspense } from 'react';
import { CallbackHandler } from './CallbackHandler';

/**
 * /spotify/callback — Spotify's OAuth redirect target.
 *
 * The actual `useSearchParams`-driven token exchange lives in
 * `CallbackHandler` (a Client Component). Per the Next.js 16 App Router
 * rule, anything calling `useSearchParams()` must sit inside a
 * `<Suspense>` boundary so the rest of the route can be prerendered.
 * Without this, `next build` bails out with a missing-suspense error.
 */
export default function SpotifyCallbackPage() {
  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'grid',
        placeItems: 'center',
        background: '#000',
        color: '#1ed760',
        fontFamily: 'var(--font-mono, monospace)',
        padding: 24,
        textAlign: 'center',
      }}
    >
      <Suspense fallback={<CallbackFallback />}>
        <CallbackHandler />
      </Suspense>
    </div>
  );
}

function CallbackFallback() {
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
        ♫ SPOTIFY · LINKING…
      </div>
      <div style={{ fontSize: 12, color: '#aaa' }}>
        Reading your auth code from Spotify…
      </div>
    </div>
  );
}
