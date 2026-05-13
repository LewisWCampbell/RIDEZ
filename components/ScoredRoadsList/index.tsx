'use client';
import { useEffect, useState } from 'react';
import styles from './index.module.css';
import { useRoadIntelRoutes } from '@/stores/roadIntelRoutesStore';
import { useMapControl } from '@/stores/mapControlStore';

const PAGE_SIZE = 20;

function tierOf(score: number): 'good' | 'great' | 'epic' {
  if (score >= 90) return 'epic';
  if (score >= 80) return 'great';
  return 'good';
}

/**
 * Compact list of the highest-scoring roads currently loaded
 * (merged bbox + sticky scan results). Pinned to the right side of
 * the HUD under the FOLLOW button. Tapping a row flies the map to
 * that road via the existing flyToRoute handler registered by
 * MapCanvas — same path the SearchBar uses on a result selection.
 */
export function ScoredRoadsList() {
  const routes = useRoadIntelRoutes((s) => s.routes);
  const flyToRoute = useMapControl((s) => s.flyToRoute);
  // Three visibility gates:
  //   - hasScannedRoads — flips true after the first successful scan
  //     returns at least one road. Keeps the panel out of the way
  //     until the user has actively discovered something.
  //   - scanPicker.active — hidden entirely while the user is in the
  //     middle of picking a new scan area (would visually compete
  //     with the radius picker overlay).
  //   - searchExpanded — hidden while the search panel is open so
  //     it's not competing with the search's own result dropdown.
  const hasScannedRoads = useMapControl((s) => s.hasScannedRoads);
  const pickerActive = useMapControl((s) => s.scanPicker.active);
  const searchExpanded = useMapControl((s) => s.searchExpanded);

  // Pagination — start at 20, "Load more" reveals PAGE_SIZE more
  // each tap. We never SHRINK visibleCount on this end; the effect
  // below only clamps it back down when the underlying route set
  // genuinely shrinks (so an old count can't outlive its data).
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  // De-dupe by name (multi-segment roads share a name), sorted by
  // total_score descending. Computed every render so "Load more"
  // reveals from the same stable order.
  const sorted = [...routes].sort((a, b) => b.total_score - a.total_score);
  const seen = new Set<string>();
  const deduped: typeof routes = [];
  for (const r of sorted) {
    const key = (r.name ?? '').toLowerCase() || r.geometry_wkt.slice(0, 32);
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(r);
  }

  // Clamp visibleCount when the deduped list shrinks below it. Run
  // after render so we don't setState during it.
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

  return (
    <div className={styles.list} role="region" aria-label="Top scored roads">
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
              <span className={styles.name}>{r.name ?? 'Unnamed road'}</span>
              <span className={styles.score}>★ {Math.round(r.total_score)}</span>
            </button>
          </li>
        ))}
        {/* "Load more" footer — only when the deduped list has more
            than what's currently shown. Lives inside the same scrolling
            <ul> so the user finds it after scrolling to the bottom. */}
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
}
