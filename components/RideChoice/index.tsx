'use client';
import { useEffect, useState } from 'react';
import styles from './index.module.css';
import { TopBar } from '@/components/TopBar';
import { BasicPreview } from '@/components/ModePreview';
import { SetupChecklist } from '@/components/SetupChecklist';
import { startSpotifyLogin } from '@/services/SpotifyAuth';

type ModeKey = 'basic';

export type RideChoiceProps = {
  onStart: (mode: ModeKey) => void;
  onToggleTheme?: () => void;
};

/**
 * Entrance screen.
 *
 * The earlier multi-mode picker (BASIC / RALLY / RACE) is gone — only
 * one mode is actually built out, so the carousel was just dressing.
 * This screen now does two things:
 *
 *   1. Detects whether the page is running as an installed PWA. If
 *      not, it surfaces "Add to Home Screen" instructions front-and-
 *      center, because `viewport-fit=cover`, safe-area insets, and
 *      fullscreen behavior all depend on the PWA install.
 *   2. Always offers a "START DRIVE" button so users in Safari can
 *      preview the app without committing to the install.
 */
export function RideChoice({ onStart, onToggleTheme }: RideChoiceProps) {
  const [isInstalled, setIsInstalled] = useState<boolean | null>(null);
  const [platform, setPlatform] = useState<'ios' | 'android' | 'other'>('other');

  useEffect(() => {
    // PWA detection — `display-mode: standalone` for Android/Chrome,
    // `navigator.standalone` for iOS Safari home-screen installs.
    const standalone = window.matchMedia('(display-mode: standalone)').matches;
    const iosStandalone =
      (window.navigator as { standalone?: boolean }).standalone === true;
    setIsInstalled(standalone || iosStandalone);

    // Platform sniff for the install copy. UA-based is fine here —
    // we only need to swap the wording, not gate features on it.
    const ua = window.navigator.userAgent;
    if (/iPhone|iPad|iPod/.test(ua)) setPlatform('ios');
    else if (/Android/.test(ua)) setPlatform('android');
  }, []);

  return (
    <div className={styles.root}>
      <TopBar onToggleTheme={onToggleTheme ?? (() => {})} />

      <div className={styles.hero}>
        <div className={styles.brand}>
          {/* App logo — the actual PWA install icon (striped-R mark
              served from /icons/icon-512.png, same image used on the
              home screen + intro splash). Integrated above the
              wordmark so the opening menu leads with the real brand
              mark. fetchPriority high since it's the visual anchor of
              the first screen. */}
          <img
            src="/icons/icon-512.png"
            alt="RIDEZ"
            className={styles.brandLogo}
            decoding="async"
            fetchPriority="high"
          />
          <div className={styles.title}>RIDEZ</div>
          {/* Racing stripes — green → yellow → orange → red, mirroring
              the road-score colour gradient elsewhere in the app
              (low-score → high-score) and the stripes baked into the
              logo above. Purely decorative, no interaction. */}
          <div className={styles.brandStripes} aria-hidden="true">
            <span className={`${styles.stripe} ${styles.stripeGreen}`} />
            <span className={`${styles.stripe} ${styles.stripeYellow}`} />
            <span className={`${styles.stripe} ${styles.stripeOrange}`} />
            <span className={`${styles.stripe} ${styles.stripeRed}`} />
          </div>
          <div className={styles.subtitle}>Driving HUD · PWA</div>
        </div>

        <div className={styles.preview}>
          <BasicPreview />
        </div>

        {/* Install prompt — only when we know the user is in a browser
         * tab. While `isInstalled` is still null (initial render before
         * the effect runs) we render nothing here to avoid a flash. */}
        {isInstalled === false && (
          <div className={styles.installCard} role="region" aria-label="Install instructions">
            <div className={styles.installHead}>
              Install to your home screen first
            </div>
            <div className={styles.installSub}>
              The HUD relies on fullscreen + safe-area handling that only
              works when RIDEZ is installed as a Progressive Web App.
            </div>
            <ol className={styles.installSteps} data-platform={platform}>
              {platform === 'ios' ? (
                <>
                  <li>
                    Tap the <strong>Share</strong> button{' '}
                    <span className={styles.iconShare} aria-hidden="true">
                      <svg viewBox="0 0 24 24" width="14" height="14">
                        <path
                          fill="currentColor"
                          d="M12 3 8 7l1.4 1.4L11 6.8V16h2V6.8l1.6 1.6L16 7l-4-4Zm-7 9v8a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-8h-2v8H7v-8H5Z"
                        />
                      </svg>
                    </span>{' '}
                    at the bottom of Safari.
                  </li>
                  <li>
                    Scroll down → tap <strong>Add to Home Screen</strong>.
                  </li>
                  <li>
                    Tap <strong>Add</strong> in the top-right corner.
                  </li>
                  <li>
                    Open RIDEZ from the new home-screen icon — not from
                    Safari.
                  </li>
                </>
              ) : platform === 'android' ? (
                <>
                  <li>
                    Tap the <strong>⋮</strong> menu in Chrome (top-right).
                  </li>
                  <li>
                    Tap <strong>Install app</strong> (or{' '}
                    <strong>Add to Home screen</strong>).
                  </li>
                  <li>Confirm to add RIDEZ to your home screen.</li>
                  <li>
                    Open RIDEZ from the home-screen icon for fullscreen.
                  </li>
                </>
              ) : (
                <>
                  <li>
                    Open this page in <strong>Safari (iOS)</strong> or{' '}
                    <strong>Chrome (Android)</strong> on a phone.
                  </li>
                  <li>
                    Use the browser's <strong>"Add to Home Screen"</strong>{' '}
                    option to install.
                  </li>
                  <li>Launch from the home-screen icon.</li>
                </>
              )}
            </ol>
          </div>
        )}

        {isInstalled === true && (
          <div className={styles.readyHint}>
            <span className={styles.readyDot} /> Installed — ready to drive.
          </div>
        )}

        {/* Recommended-setup checklist — explains the iOS / browser
            settings that matter for the driving HUD (Auto-Lock,
            Focus mode, brightness, Safari motion access, optional
            Spotify) so new users don't bounce off the first time
            their screen dims or notifications cover the gauges.
            Wrapped in a RideChoice-scoped slot so the landscape
            grid can position it explicitly. */}
        <div className={styles.checklistSlot}>
          <SetupChecklist
            onConnectSpotify={() => {
              void startSpotifyLogin('/');
            }}
          />
        </div>

        <button
          className={styles.primaryCta}
          onClick={() => onStart('basic')}
          data-installed={isInstalled === true ? 'true' : 'false'}
        >
          {isInstalled === false ? 'PREVIEW IN BROWSER ▶' : 'START DRIVE ▶'}
        </button>
      </div>
    </div>
  );
}
