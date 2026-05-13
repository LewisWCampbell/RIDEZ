'use client';
import { useEffect, useState } from 'react';
import styles from './index.module.css';

type ItemStatus = 'todo' | 'optional' | 'ok';

type ChecklistItem = {
  id: string;
  icon: string;
  title: string;
  why: string;
  /** Step-by-step path. Each entry is one tap/swipe. */
  steps?: string[];
  /** Optional action — typically a deep link into iOS Settings or
   *  an in-app handler (e.g. Spotify connect). */
  action?: { label: string; onClick: () => void };
  status: ItemStatus;
};

export type SetupChecklistProps = {
  /** Called when the user taps "Connect Spotify" — host (RideChoice
   *  or the AppShell route) decides whether to navigate, open a
   *  modal, or hand off to /spotify/callback. Optional; if absent
   *  the row hides itself. */
  onConnectSpotify?: () => void;
};

/**
 * Recommended-setup checklist shown on the entrance screen. Each
 * row explains a single iOS / browser setting the driver should
 * tweak before mounting the phone — what to change, where, and
 * why. The whole list is collapsible so it doesn't dominate the
 * brand block on return visits; once the user has read it, a
 * localStorage flag keeps it collapsed by default next time.
 */
export function SetupChecklist({ onConnectSpotify }: SetupChecklistProps = {}) {
  // Default-open on first visit; default-collapsed after the user
  // has seen it once. Persisted client-side only.
  const [open, setOpen] = useState(false);
  const [openItemId, setOpenItemId] = useState<string | null>(null);

  useEffect(() => {
    try {
      const seen = localStorage.getItem('ridez-setup-seen');
      setOpen(seen !== 'true');
    } catch {
      setOpen(true);
    }
  }, []);

  function markSeen(): void {
    try {
      localStorage.setItem('ridez-setup-seen', 'true');
    } catch {
      // localStorage not available — ignore.
    }
  }

  function toggleItem(id: string): void {
    setOpenItemId((prev) => (prev === id ? null : id));
  }

  function toggleListOpen(): void {
    setOpen((prev) => {
      if (prev) markSeen();
      return !prev;
    });
  }

  const items: ChecklistItem[] = [
    {
      id: 'sensors',
      icon: '📡',
      title: 'Sensor permissions',
      why: 'GPS, motion, and orientation drive every gauge on the HUD. We ask the first time you tap START DRIVE — nothing leaves the device.',
      status: 'todo',
    },
    {
      id: 'autolock',
      icon: '⏱',
      title: 'Disable Auto-Lock',
      why: 'Stops iOS from dimming the screen mid-drive. The HUD requests a Wake Lock too, but Auto-Lock = Never is the belt-and-suspenders fix.',
      steps: [
        'Settings → Display & Brightness',
        'Auto-Lock',
        'Pick “Never” (or 5 min if you’re worried about pocket-burns)',
      ],
      status: 'todo',
    },
    {
      id: 'focus',
      icon: '🔕',
      title: 'Turn on Focus / Do Not Disturb',
      why: 'Texts, calls, and app banners cover the HUD. Driving Focus auto-silences most of them.',
      steps: [
        'Swipe down from the top-right (Control Center)',
        'Long-press the Focus button (the crescent moon)',
        'Pick “Driving” — auto-enables when CarPlay or motion is detected',
      ],
      status: 'todo',
    },
    {
      id: 'brightness',
      icon: '☀',
      title: 'Crank brightness',
      why: 'Default brightness washes out in direct sunlight on a windshield mount. Manual override or auto-brightness both work.',
      steps: [
        'Control Center → drag the brightness slider up',
        'or Settings → Display & Brightness → enable True Tone + Auto-Brightness',
      ],
      status: 'todo',
    },
    {
      id: 'safari-motion',
      icon: '📐',
      title: 'Safari Motion & Orientation Access',
      why: 'iOS Safari blocks DeviceMotion by default. RIDEZ requests it on first use, but if you ever deny by accident you have to re-grant here.',
      steps: [
        'Open this page in Safari',
        'Tap the “AA” menu in the URL bar',
        'Website Settings → Motion & Orientation Access → Allow',
      ],
      status: 'todo',
    },
    {
      id: 'spotify',
      icon: '🎵',
      title: 'Connect Spotify (optional)',
      why: 'Skip / play / pause from the HUD without unlocking the phone. RIDEZ uses PKCE OAuth — no password stored.',
      ...(onConnectSpotify
        ? { action: { label: 'Connect →', onClick: onConnectSpotify } }
        : {}),
      status: 'optional',
    },
  ];

  return (
    <section className={styles.wrap} aria-labelledby="setup-checklist-header">
      <button
        type="button"
        className={styles.header}
        onClick={toggleListOpen}
        aria-expanded={open}
        aria-controls="setup-checklist-body"
      >
        <span className={styles.headerIcon}>⚙</span>
        <span id="setup-checklist-header" className={styles.headerTitle}>
          Recommended setup
        </span>
        <span className={styles.headerHint}>
          {open ? 'Hide' : 'Show'} {items.length}
        </span>
        <span className={styles.headerChevron} data-open={open ? 'true' : 'false'}>
          ▾
        </span>
      </button>

      {open && (
        <ul id="setup-checklist-body" className={styles.items}>
          {items.map((item) => {
            if (item.id === 'spotify' && !onConnectSpotify) return null;
            const expanded = openItemId === item.id;
            return (
              <li
                key={item.id}
                className={styles.item}
                data-status={item.status}
                data-expanded={expanded ? 'true' : undefined}
              >
                <button
                  type="button"
                  className={styles.itemHead}
                  onClick={() => toggleItem(item.id)}
                  aria-expanded={expanded}
                  aria-controls={`item-body-${item.id}`}
                >
                  <span className={styles.itemIcon} aria-hidden="true">
                    {item.icon}
                  </span>
                  <span className={styles.itemTitle}>{item.title}</span>
                  {item.status === 'optional' && (
                    <span className={styles.optionalBadge}>optional</span>
                  )}
                  <span
                    className={styles.itemChevron}
                    data-open={expanded ? 'true' : 'false'}
                  >
                    ▾
                  </span>
                </button>
                {expanded && (
                  <div id={`item-body-${item.id}`} className={styles.itemBody}>
                    <p className={styles.itemWhy}>{item.why}</p>
                    {item.steps && item.steps.length > 0 && (
                      <ol className={styles.itemSteps}>
                        {item.steps.map((step, i) => (
                          <li key={i}>{step}</li>
                        ))}
                      </ol>
                    )}
                    {item.action && (
                      <button
                        type="button"
                        className={styles.itemAction}
                        onClick={item.action.onClick}
                      >
                        {item.action.label}
                      </button>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
