'use client';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import styles from './index.module.css';
import { useRoadIntelRoutes } from '@/stores/roadIntelRoutesStore';
import { useMapControl } from '@/stores/mapControlStore';
import { useTelemetry } from '@/stores/telemetryStore';
import type { RouteFeature } from '@/services/RoadIntelService';

const PAGE_SIZE = 20;
// Same threshold BasicHud uses to flip out of search/scan mode when
// the user starts actually driving. Below this we assume the phone
// is parked and the user is surveying; above this we collapse to
// the right-stack tile so the centered overlay doesn't block their
// view of the road ahead.
const DRIVE_SPEED_MPS = 5; // ≈ 11 mph

function tierOf(score: number): 'good' | 'great' | 'epic' {
  if (score >= 90) return 'epic';
  if (score >= 80) return 'great';
  return 'good';
}

/**
 * Two-mode results list for scored roads.
 *
 *   - `centered` mode: large overlay in the middle of the viewport,
 *     portal'd to document.body so it escapes the right-stack column
 *     and covers the map. This is the initial "you just finished a
 *     scan, here are your results" state — survey-friendly, with a
 *     wider track and room for ~6 rows visible at once.
 *
 *   - `tile` mode: the original compact panel docked into the right
 *     stack under the FOLLOW button. Reached either by tapping a
 *     road (the map flies to it, list shrinks out of the way so the
 *     user can look around) or by hitting the minimize chevron in
 *     the centered header.
 *
 * Mode resets to `centered` on every fresh mount — and since the
 * component is conditionally rendered based on `pickerActive` and
 * `hasScannedRoads`, the picker-close + re-mount cycle on each new
 * scan naturally puts a fresh centered list in front of the user.
 *
 * Legendary California roads still render as gold pins on the map
 * itself, not as a list section.
 */
export function ScoredRoadsList() {
  const routes = useRoadIntelRoutes((s) => s.routes);
  const flyToRoute = useMapControl((s) => s.flyToRoute);
  const hasScannedRoads = useMapControl((s) => s.hasScannedRoads);
  const pickerActive = useMapControl((s) => s.scanPicker.active);
  const searchExpanded = useMapControl((s) => s.searchExpanded);

  // Pagination — start at 20, "Load more" reveals PAGE_SIZE more
  // each tap.
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  // 'centered' on every fresh mount; user actions (select a road,
  // hit minimize) collapse it to 'tile'.
  const [mode, setMode] = useState<'centered' | 'tile'>('centered');

  // SSR / portal safety gate — createPortal needs document.body
  // which doesn't exist during server render.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  // Auto-collapse to tile when the user starts driving — the
  // centered overlay would block the view of the road ahead. Same
  // threshold BasicHud uses to flip out of search/scan mode.
  const speedMps = useTelemetry((s) => s.sample?.speedMps ?? null);
  useEffect(() => {
    if (
      speedMps !== null &&
      speedMps > DRIVE_SPEED_MPS &&
      mode === 'centered'
    ) {
      setMode('tile');
    }
  }, [speedMps, mode]);

  // De-dupe scored routes by name, sorted by total_score desc.
  const sorted = [...routes].sort((a, b) => b.total_score - a.total_score);
  const seen = new Set<string>();
  const deduped: typeof routes = [];
  for (const r of sorted) {
    const key = (r.name ?? '').toLowerCase() || r.geometry_wkt.slice(0, 32);
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(r);
  }

  useEffect(() => {
    if (visibleCount > deduped.length && deduped.length > 0) {
      setVisibleCount(Math.min(PAGE_SIZE, deduped.length));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deduped.length]);

  if (!hasScannedRoads || pickerActive || searchExpanded) return null;
  if (deduped.length === 0) return null;

  const visible = deduped.slice(0, visibleCount);
  const remaining = deduped.length - visibleCount;
  const nextReveal = Math.min(PAGE_SIZE, remaining);

  function handleSelect(r: RouteFeature): void {
    flyToRoute?.(r);
    // Shrink to tile so the user can actually see the map's flyTo
    // animation play out without a big overlay blocking it. Small
    // delay so the press feels acknowledged before the layout
    // change kicks in.
    if (mode === 'centered') {
      window.setTimeout(() => setMode('tile'), 180);
    }
  }

  const content = (
    <div
      className={styles.list}
      data-mode={mode}
      role="region"
      aria-label="Top scored roads"
    >
      <div className={styles.header}>
        <span className={styles.headerTitle}>TOP ROADS</span>
        <span className={styles.headerCount}>
          {visible.length}
          {remaining > 0 ? ` / ${deduped.length}` : ''}
        </span>
        {mode === 'centered' && (
          <button
            type="button"
            className={styles.minimizeBtn}
            onClick={() => setMode('tile')}
            aria-label="Minimize results list"
            title="Minimize"
          >
            ⌃
          </button>
        )}
      </div>
      <ul className={styles.items}>
        {visible.map((r, i) => (
          <li key={`${r.name ?? 'road'}-${i}`}>
            <button
              type="button"
              className={styles.row}
              onClick={() => handleSelect(r)}
              data-tier={tierOf(r.total_score)}
            >
              <span className={styles.name}>{r.name ?? 'Unnamed road'}</span>
              <span className={styles.score}>★ {Math.round(r.total_score)}</span>
            </button>
          </li>
        ))}
        {remaining > 0 && (
          <li className={styles.loadMoreSlot}>
            <button
              type="button"
              className={styles.loadMoreBtn}
              onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
            >
              Load {nextReveal} more
            </button>
          </li>
        )}
      </ul>
    </div>
  );

  // Centered mode escapes the right-stack column and overlays the
  // map; tile mode stays in the right stack where BasicHud put us.
  if (mode === 'centered' && mounted) {
    return createPortal(content, document.body);
  }
  return content;
}
