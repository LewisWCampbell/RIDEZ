'use client';
import { useEffect, useState } from 'react';
import styles from './index.module.css';
import { useRoadIntelRoutes } from '@/stores/roadIntelRoutesStore';
import { useMapControl } from '@/stores/mapControlStore';
import { LEGENDARY_ROADS } from '@/data/legendaryRoads';

const PAGE_SIZE = 20;

function tierOf(score: number): 'good' | 'great' | 'epic' {
  if (score >= 90) return 'epic';
  if (score >= 80) return 'great';
  return 'good';
}

/**
 * Compact list of roads pinned to the right side of the HUD under
 * the FOLLOW button. Two sections:
 *
 *   1. LEGENDARY — the curated California list, always at the top,
 *      always visible (no scan required). Each row flies the camera
 *      to that road's reference point via flyToPoint.
 *
 *   2. TOP ROADS — discovered roads (merged bbox + sticky scan
 *      results), sorted by total_score descending, paginated 20 at
 *      a time via a "Load more" footer. Only appears after the user
 *      has actually scanned something.
 *
 * Hidden entirely while the scan picker or search panel is open so
 * it isn't competing with their UIs.
 */
export function ScoredRoadsList() {
  const routes = useRoadIntelRoutes((s) => s.routes);
  const flyToRoute = useMapControl((s) => s.flyToRoute);
  const flyToPoint = useMapControl((s) => s.flyToPoint);
  const hasScannedRoads = useMapControl((s) => s.hasScannedRoads);
  const pickerActive = useMapControl((s) => s.scanPicker.active);
  const searchExpanded = useMapControl((s) => s.searchExpanded);

  // Pagination state for the scored-roads section.
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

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

  if (pickerActive || searchExpanded) return null;
  // The panel renders whenever EITHER section has content. Legendary
  // is hardcoded so it's always non-empty; the scored section is
  // gated on hasScannedRoads as before.
  const showScored = hasScannedRoads && deduped.length > 0;

  const visible = deduped.slice(0, visibleCount);
  const remaining = deduped.length - visibleCount;
  const nextReveal = Math.min(PAGE_SIZE, remaining);

  return (
    <div className={styles.list} role="region" aria-label="Roads">
      {/* ── Legendary section — always at the top, always visible ── */}
      <div className={`${styles.header} ${styles.headerLegendary}`}>
        ⭐ LEGENDARY
        <span className={styles.headerCount}>{LEGENDARY_ROADS.length}</span>
      </div>
      <ul className={styles.items}>
        {LEGENDARY_ROADS.map((r) => (
          <li key={r.id}>
            <button
              type="button"
              className={`${styles.row} ${styles.legendaryRow}`}
              onClick={() => flyToPoint?.(r.lat, r.lon, 12)}
              title={r.why}
            >
              <span className={styles.legendaryStar} aria-hidden="true">⭐</span>
              <span className={styles.name}>{r.name}</span>
              <span className={styles.legendaryTag}>{r.shortName}</span>
            </button>
          </li>
        ))}
      </ul>

      {/* ── Scored / discovered section — populated by scans ─────── */}
      {showScored && (
        <>
          <div className={styles.header}>
            TOP ROADS
            <span className={styles.headerCount}>
              {visible.length}
              {remaining > 0 ? ` / ${deduped.length}` : ''}
            </span>
          </div>
          <ul className={styles.items}>
            {visible.map((r, i) => (
              <li key={`${r.name ?? 'road'}-${i}`}>
                <button
                  type="button"
                  className={styles.row}
                  onClick={() => flyToRoute?.(r)}
                  data-tier={tierOf(r.total_score)}
                >
                  <span className={styles.name}>
                    {r.name ?? 'Unnamed road'}
                  </span>
                  <span className={styles.score}>
                    ★ {Math.round(r.total_score)}
                  </span>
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
        </>
      )}
    </div>
  );
}
