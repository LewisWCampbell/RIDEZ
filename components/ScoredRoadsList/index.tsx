'use client';
import styles from './index.module.css';
import { useRoadIntelRoutes } from '@/stores/roadIntelRoutesStore';
import { useMapControl } from '@/stores/mapControlStore';

const MAX_ITEMS = 8;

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

  // De-dupe by name (multi-segment roads share a name), then keep
  // the top MAX_ITEMS by total_score descending.
  const sorted = [...routes].sort((a, b) => b.total_score - a.total_score);
  const seen = new Set<string>();
  const top: typeof routes = [];
  for (const r of sorted) {
    const key = (r.name ?? '').toLowerCase() || r.geometry_wkt.slice(0, 32);
    if (seen.has(key)) continue;
    seen.add(key);
    top.push(r);
    if (top.length >= MAX_ITEMS) break;
  }

  if (top.length === 0) return null;

  return (
    <div className={styles.list} role="region" aria-label="Top scored roads">
      <div className={styles.header}>TOP ROADS</div>
      <ul className={styles.items}>
        {top.map((r, i) => (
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
      </ul>
    </div>
  );
}
