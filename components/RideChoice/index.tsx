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
/**
 * The shape of the `beforeinstallprompt` event we receive from Chromium
 * browsers. Not declared in lib.dom.d.ts, so we declare the bit we use.
 * `prompt()` shows the native install dialog; `userChoice` resolves
 * with the user's decision (accepted/dismissed). Calling prompt() is
 * gated to a user-gesture handler — Chromium fires
 * `NotAllowedError` if you call it outside a click/tap.
 */
type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
};

export function RideChoice({ onStart, onToggleTheme }: RideChoiceProps) {
  const [isInstalled, setIsInstalled] = useState<boolean | null>(null);
  const [platform, setPlatform] = useState<'ios' | 'android' | 'other'>('other');

  /**
   * Captured `beforeinstallprompt` event — non-null when Chromium has
   * told us the PWA install criteria are met AND the browser is
   * willing to let us drive its native install dialog. iOS Safari
   * never fires this event, so iOS users always see the manual
   * "Add to Home Screen" instructions below regardless. */
  const [installPrompt, setInstallPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);

  /** Flips to true while the user has the native install dialog
   *  open (between prompt() and userChoice resolving). Drives the
   *  button's disabled state so a rapid second tap can't double-fire
   *  the dialog. */
  const [installing, setInstalling] = useState(false);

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

  // beforeinstallprompt + appinstalled — Chromium's programmatic
  // install flow. Available on Android Chrome, desktop Chrome /
  // Edge, etc. iOS Safari never fires either, so this useEffect is
  // a no-op there.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    function onBeforeInstall(e: Event): void {
      // preventDefault stops Chromium's built-in "Install RIDEZ?" mini-
      // infobar from auto-appearing. We want to drive the install via
      // our own button instead so the entry-screen call to action is
      // consistent — same target whether the browser is feeling
      // generous about the auto-prompt or not.
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    }
    function onAppInstalled(): void {
      // User completed the install (either via our button OR a
      // browser-menu install). Flip isInstalled so the entry screen
      // hides the install card + flips the CTA to START DRIVE on
      // their next visit (and immediately on this visit too).
      setInstallPrompt(null);
      setIsInstalled(true);
    }
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  /** User tapped INSTALL APP. Drives Chromium's native install
   *  dialog. Only fires if we have a captured prompt event (the
   *  button is gated on `installPrompt !== null` so the user
   *  shouldn't be able to call this without one). */
  async function handleInstallClick(): Promise<void> {
    if (!installPrompt || installing) return;
    setInstalling(true);
    try {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      // Either way the prompt is single-use — Chromium will fire a
      // fresh beforeinstallprompt event in a future session if the
      // user dismisses, but the SAME event can't be re-prompt()ed.
      // Drop the captured event so the button reflects state.
      setInstallPrompt(null);
      if (choice.outcome === 'accepted') {
        // The appinstalled handler above will also flip
        // isInstalled — this is belt-and-braces for browsers that
        // skip the appinstalled event.
        setIsInstalled(true);
      }
    } catch {
      // prompt() can throw if called outside a user gesture or if
      // the browser has already shown the prompt this session.
      // Silently clear so the button doesn't get stuck.
      setInstallPrompt(null);
    } finally {
      setInstalling(false);
    }
  }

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
            {/* One-tap install button — only renders when the browser
             *  fired `beforeinstallprompt` (Android Chrome, desktop
             *  Chrome / Edge). iOS Safari never fires that event so
             *  iOS users see only the manual "Add to Home Screen"
             *  steps below. Tapping calls the captured event's
             *  prompt() which opens Chromium's native install
             *  dialog — same UX as the browser's own menu-install
             *  option, just driven from our entry screen. */}
            {installPrompt && (
              <button
                type="button"
                className={styles.installNowBtn}
                onClick={() => void handleInstallClick()}
                disabled={installing}
                aria-label="Install RIDEZ on this device"
              >
                <span aria-hidden="true">⬇</span>
                {installing ? 'Installing…' : 'Install RIDEZ now'}
              </button>
            )}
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
