'use client';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import styles from './index.module.css';
import { useMapControl } from '@/stores/mapControlStore';

/**
 * Best-effort warmup ping fired on picker mount, mirroring the
 * one in services/RoadIntelService.ts. By the time the user has
 * dragged the radius slider and tapped SCAN HERE (typically a
 * few seconds), the Railway container is awake — even if it
 * happened to be in cold-start state when the user opened the
 * app. Fire-and-forget, no error handling needed.
 */
function pingBackend(): void {
  const url = process.env['NEXT_PUBLIC_ROAD_INTEL_URL'];
  if (!url || typeof window === 'undefined') return;
  try {
    const serverRoot = url.replace(/\/$/, '').replace(/\/api\/v\d+$/, '');
    void fetch(`${serverRoot || url}/`, { method: 'GET' }).catch(() => {});
  } catch {
    /* ignored — purely opportunistic */
  }
}

export type ScanPickerProps = {
  /** Fires when the user dismisses the picker (cancel OR after a
   *  successful confirm). BasicHud uses this to slide the HUD back
   *  up and clear the picker overlay. */
  onClose?: () => void;
};

/**
 * Floating confirm/cancel overlay for the scan-picker. Anchored to
 * the bottom-centre of the viewport (above where the slid-down bar
 * peeks), portal'd to document.body so the bar's transform doesn't
 * trap it. Shows the live radius (driven by the map-side handle
 * drag) and runs the fun-finder on CONFIRM.
 */
export function ScanPicker({ onClose }: ScanPickerProps = {}) {
  const active = useMapControl((s) => s.scanPicker.active);
  const radiusM = useMapControl((s) => s.scanPicker.radiusM);
  const scan = useMapControl((s) => s.scan);
  const setScanPicker = useMapControl((s) => s.setScanPicker);

  const [scanning, setScanning] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  // Three distinct outcome states from the user's POV — the
  // backend's DB-cache fallback is deliberately *not* surfaced;
  // a user just wants "the roads in my radius", they don't need
  // to know whether those came from a fresh osmnx pull or a
  // stored snapshot. We keep the `source` field in the data
  // layer (and in console logs) for our own debugging, but the
  // UI treats live + cache identically:
  //   - idle:     pre-scan or after a successful close (green theme)
  //   - empty:    backend was reached, returned 0 roads matching
  //               min_score (amber theme, auto-dismiss after a beat)
  //   - failed:   request actually broke — both live AND cache
  //               miss, or transport error (red theme, retry CTA)
  const [outcome, setOutcome] = useState<'idle' | 'empty' | 'failed'>('idle');

  // Tracks the in-flight scan so the ✕ button can cancel a stuck
  // request mid-flight instead of forcing the user to wait out the
  // funFinder's 55 s × 2-attempt retry budget. A fresh controller
  // is created per CONFIRM tap; ref-stored so a re-render from
  // setScanning(true) doesn't lose the reference.
  const abortControllerRef = useRef<AbortController | null>(null);

  // Wall-clock start of the active scan + a ticking elapsed
  // counter. Drives the "SCANNING 8s…" label so the user can see
  // the request is making progress, not frozen — which is the
  // single biggest perceived-latency win when Overpass is slow
  // (the actual scan takes the same wall-clock time, but a
  // counting label feels meaningfully faster than a static one).
  const [scanStartTime, setScanStartTime] = useState<number | null>(null);
  const [scanElapsed, setScanElapsed] = useState(0);

  // SSR / portal-safety gate.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  // Best-effort warmup ping the moment the picker mounts. The
  // picker is conditionally rendered by BasicHud (mounts fresh on
  // each SCAN-button tap), so this fires exactly once per picker
  // session — the same number of warmups as user-initiated scans.
  // By the time the user finishes adjusting the radius slider and
  // taps SCAN HERE, the Railway container should be awake even if
  // it happened to be in cold-start state when the picker opened.
  useEffect(() => {
    pingBackend();
  }, []);

  // Tick the elapsed-seconds counter every 500 ms while a scan is
  // active. 500 ms (instead of 1000 ms) means the displayed second
  // updates within ~half a second of the real elapsed value —
  // closer to the user's intuition of a stopwatch and avoids the
  // visual stutter where the counter could otherwise sit on the
  // same value for ~999 ms.
  useEffect(() => {
    if (scanStartTime === null) {
      setScanElapsed(0);
      return;
    }
    const id = window.setInterval(() => {
      setScanElapsed(Math.floor((Date.now() - scanStartTime) / 1000));
    }, 500);
    return () => window.clearInterval(id);
  }, [scanStartTime]);

  if (!active || !mounted) return null;

  async function handleConfirm(): Promise<void> {
    if (!scan || scanning) return;

    // Per-confirm AbortController — gets aborted by handleCancel if
    // the user taps ✕ while the request is still in flight.
    // Ref-stored so handleCancel can reach it without re-rendering.
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setScanning(true);
    setMessage(null);
    setOutcome('idle');
    setScanStartTime(Date.now());
    setScanElapsed(0);

    let result: Awaited<ReturnType<typeof scan>> | null = null;
    try {
      result = await scan(radiusM, undefined, undefined, controller.signal);
    } catch (e) {
      // funFinder swallows aborts internally and returns null, but
      // defend against an upstream throw just in case.
      if (!controller.signal.aborted) {
        console.error('[ScanPicker] scan handler threw', e);
      }
    }

    // If the user cancelled mid-scan, handleCancel has already
    // aborted this controller and called setScanPicker({ active:
    // false }) — the picker is unmounting on the next render. Bail
    // before setScanning(false) etc., so we don't fire state
    // updates on a component that's about to disappear and don't
    // flash a phantom "SCAN FAILED" while the dismiss is in flight.
    if (controller.signal.aborted) return;

    setScanning(false);
    setScanStartTime(null);

    // ── Success with at least one road — flash + auto-dismiss ────
    //
    // Live and cache success look identical from the user's
    // perspective — they asked for roads in their radius and got
    // them. The source distinction is recorded in console logs +
    // available in the data layer for our own debugging, but the
    // user shouldn't have to think about whether the result came
    // from a fresh osmnx pull or a stored snapshot.
    //
    // Was 2500 ms; trimmed to 500 ms so the TOP ROADS list (which
    // is hidden behind the slid-down BasicHud while the picker is
    // active) appears almost immediately after a successful scan.
    // The "+X ROADS" flash is still readable as a confirmation —
    // half a second is plenty for a 2-3 word glance — and the
    // BasicHud slide-up animation (~280 ms in BasicHud's CSS) plus
    // this 500 ms delay still feels paced rather than abrupt.
    if (result?.status === 'ok' && result.synced && result.synced > 0) {
      setMessage(`+${result.synced} ROAD${result.synced === 1 ? '' : 'S'}`);
      window.setTimeout(() => {
        setScanPicker({ active: false });
        onClose?.();
      }, 500);
      return;
    }

    // ── Backend reached, but no roads matched the min-score floor.
    //    This is NOT a failure — the user's area just doesn't have
    //    fun roads on file. Show a soft amber message and auto-
    //    dismiss; no retry CTA (a retry won't change the answer).
    //
    // Empty result gets a longer dismiss (1500 ms vs 500 for
    // success) because the message — "No fun roads here" — is the
    // ONLY indication to the user that nothing was found. If we
    // dismissed in 500 ms they'd see the picker close without
    // anything appearing and wonder if it broke. 1500 ms gives the
    // sentence time to register.
    if (result?.status === 'ok' && (!result.synced || result.synced === 0)) {
      setOutcome('empty');
      setMessage('No fun roads here');
      window.setTimeout(() => {
        setScanPicker({ active: false });
        onClose?.();
      }, 1500);
      return;
    }

    // ── Actual failure — request broke (network / 5xx / timeout).
    //    Keep the picker open with a red retry button so the user
    //    can try again without redoing the drag + confirm flow.
    setOutcome('failed');
    if (!result) setMessage('NO MAP REF');
    else if (result.status === 'skipped') setMessage('COVERED');
    else if (result.status === 'error') setMessage('SCAN FAILED');
    else setMessage('SCAN FAILED');
  }

  function handleCancel(): void {
    // Cancel mid-scan: abort the in-flight fetch so the user
    // doesn't have to wait out the funFinder's ~110 s retry budget
    // for the picker to free up. handleConfirm sees signal.aborted
    // and bails before touching any state. The store update +
    // onClose run unconditionally so the picker tears down right
    // away regardless of whether a scan was running.
    if (scanning && abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    setScanPicker({ active: false });
    onClose?.();
  }

  // While scanning, show "SCANNING 7s…" so the user can see the
  // request is in flight rather than frozen. Drops the count for
  // the first second so the label doesn't flash "SCANNING 0s…"
  // (would feel like a glitch); past 1 s the running count gives
  // a clear sense that work is happening.
  const confirmLabel = scanning
    ? scanElapsed > 0
      ? `SCANNING ${scanElapsed}s…`
      : 'SCANNING…'
    : outcome === 'failed'
      ? (message ?? 'RETRY')
      : (message ?? 'SCAN HERE');

  const hint =
    outcome === 'failed'
      ? 'Request didn’t make it through. Try a smaller radius or a different spot, then retry.'
      : outcome === 'empty'
        ? 'No roads here scored above the fun threshold. Try a different area.'
        : 'Drag the map to centre the scan area · tap a chip to set radius';

  // ── Radius presets ──────────────────────────────────────────────
  //
  // The picker used to expose every 50 m increment between 160 m
  // and 8047 m (158 stops) on a vertical native <input type="range">.
  // That was a UX trap on phones — the native vertical thumb is
  // tiny, easy to slip off horizontally, and impossible to nudge
  // one-handed without two-thumb-typing. Worst of all, the
  // precision didn't match the use case: nobody scans at 1.37 mi
  // and gets a meaningfully different result than at 1.0 mi or
  // 2.0 mi.
  //
  // Replacing it with five tap-able preset chips at the most
  // useful mileages: short single-intersection scans, neighborhood
  // sweeps, area-wide sweeps. Each chip is a 44+ pt tall hit
  // target (well past Apple HIG minimums). The on-map orange
  // circle still resizes when the user taps a chip — same store
  // subscription, just snaps between discrete values now instead
  // of dragging continuously.
  //
  // Order matches the user's mental model "smaller → bigger" top-
  // to-bottom on the right-side stack, so the natural thumb
  // motion (down for bigger) matches the chip arrangement.
  const RADIUS_PRESETS_M: ReadonlyArray<{ m: number; label: string }> = [
    { m: 805,  label: '0.5 mi' },
    { m: 1609, label: '1 mi' },
    { m: 3219, label: '2 mi' },
    { m: 4828, label: '3 mi' },
    { m: 8047, label: '5 mi' },
  ];

  function handleRadiusPreset(m: number): void {
    // Same store path the slider used — MapCanvas's subscriber
    // redraws the on-map circle + refits the camera zoom whenever
    // radiusM changes, so the user sees the circle grow / shrink
    // the moment they tap a chip.
    setScanPicker({ radiusM: m });
  }

  // Which preset is currently selected? The store's radiusM may be
  // a stale value from a previous session that doesn't match any
  // chip exactly, so we pick whichever preset is closest in
  // metres. Ties go to the smaller value (safer for an unintended
  // tap to mis-target a huge scan).
  const selectedPresetM = RADIUS_PRESETS_M.reduce((best, p) =>
    Math.abs(p.m - radiusM) < Math.abs(best.m - radiusM) ? p : best,
  ).m;

  // Picker UI is two surfaces, both portal'd to body:
  //
  //   1. .hintPill   — long thin horizontal pill at top-left,
  //                     UNDER the status pills + Spotify row.
  //                     Carries the context-aware hint copy
  //                     (idle / failed / empty).
  //
  //   2. .rightStack — vertical stack anchored to the right edge,
  //                     vertically centred. Contains:
  //                       - .radiusChipsWrap (vertical column of
  //                          tap-able preset chips replacing the
  //                          old native vertical slider — see the
  //                          RADIUS_PRESETS_M comment above)
  //                       - .actionWrap (compact horizontal pill
  //                          below the chips: SCAN button + ✕)
  //                     Both pills share the same right edge and
  //                     stack vertically with a small gap — they
  //                     read as a coordinated pair on the right
  //                     side, leaving the rest of the map clear.
  //
  // All pills share state-aware tinting via `data-state` — failed
  // gets a red theme, empty gets amber, idle stays neon green.
  const overlay = (
    <>
      <div
        className={styles.hintPill}
        data-state={outcome}
        role="status"
        aria-live="polite"
      >
        {hint}
      </div>

      <div
        className={styles.rightStack}
        role="dialog"
        aria-label="Scan area picker"
      >
        <div
          className={styles.radiusChipsWrap}
          data-state={outcome}
          role="radiogroup"
          aria-label="Scan radius"
        >
          {RADIUS_PRESETS_M.map(({ m, label }) => {
            const selected = m === selectedPresetM;
            return (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={selected}
                className={styles.radiusChip}
                data-selected={selected ? 'true' : 'false'}
                disabled={scanning}
                onClick={() => handleRadiusPreset(m)}
              >
                {label}
              </button>
            );
          })}
        </div>

        <div className={styles.actionWrap} data-state={outcome}>
          <button
            type="button"
            className={styles.confirmBtn}
            onClick={handleConfirm}
            disabled={scanning || outcome === 'empty'}
          >
            {confirmLabel}
          </button>
          <button
            type="button"
            className={styles.cancelBtn}
            onClick={handleCancel}
            // Intentionally NOT disabled while scanning — clicking ✕
            // mid-scan aborts the in-flight fetch via the
            // abortControllerRef instead of waiting out the full
            // retry budget. That's the single biggest "scanning
            // takes forever" escape hatch.
            aria-label={scanning ? 'Cancel scan in progress' : 'Cancel scan'}
          >
            ✕
          </button>
        </div>
      </div>
    </>
  );

  return createPortal(overlay, document.body);
}
