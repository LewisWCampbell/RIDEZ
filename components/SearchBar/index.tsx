'use client';
import { useEffect, useRef, useState } from 'react';
import styles from './index.module.css';
import { useRoadIntelRoutes } from '@/stores/roadIntelRoutesStore';
import { useMapControl } from '@/stores/mapControlStore';
import type { RouteFeature } from '@/services/RoadIntelService';

const MAX_RESULTS = 8;

export type SearchBarProps = {
  /** Called the moment the user activates the search bar — typically
   *  the parent slides the HUD down to free up real estate for the
   *  results list. */
  onExpand: () => void;
  /** Called when the user dismisses the search bar (X, ESC, or
   *  selecting a result). Parent can restore the HUD here. */
  onCollapse?: () => void;
};

/**
 * Road search bar — collapsed pill in the HUD's top center until tapped,
 * then expands into a text input + results dropdown filtered against
 * whatever scored roads are currently in the routes store (i.e. the last
 * /routes/search bbox response). Selecting a result asks the map to
 * fit-bounds onto the road's geometry.
 *
 * Search is local-only — the backend doesn't expose a name-search
 * endpoint, so results are limited to roads already loaded on the map.
 * Pan/zoom + the moveend bbox refresh repopulates the candidate pool.
 */
export function SearchBar({ onExpand, onCollapse }: SearchBarProps) {
  const [expanded, setExpanded] = useState(false);
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  const routes = useRoadIntelRoutes((s) => s.routes);
  const flyToRoute = useMapControl((s) => s.flyToRoute);

  // ESC closes the expanded search bar.
  useEffect(() => {
    if (!expanded) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleCollapse();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expanded]);

  // Auto-focus the input once it's mounted in expanded state.
  useEffect(() => {
    if (expanded) inputRef.current?.focus();
  }, [expanded]);

  function handleActivate() {
    setExpanded(true);
    onExpand();
  }

  function handleCollapse() {
    setExpanded(false);
    setQuery('');
    onCollapse?.();
  }

  function handleSelect(route: RouteFeature) {
    flyToRoute?.(route);
    handleCollapse();
  }

  // Filter routes by name. De-dupe on name so multi-segment roads only
  // show once in the dropdown (we still fly to the first segment;
  // fitBounds covers the whole bbox of that LineString).
  const trimmed = query.trim().toLowerCase();
  const seen = new Set<string>();
  const filtered: RouteFeature[] = [];
  if (expanded && trimmed.length > 0) {
    for (const r of routes) {
      const key = (r.name ?? '').toLowerCase();
      if (!key || seen.has(key)) continue;
      if (key.includes(trimmed)) {
        seen.add(key);
        filtered.push(r);
        if (filtered.length >= MAX_RESULTS) break;
      }
    }
  }

  if (!expanded) {
    return (
      <button
        type="button"
        className={styles.collapsed}
        onClick={handleActivate}
        aria-label="Search roads"
      >
        <SearchIcon />
        <span>Search roads</span>
      </button>
    );
  }

  return (
    <div className={styles.expanded} role="dialog" aria-label="Search roads">
      <div className={styles.inputRow}>
        <SearchIcon />
        <input
          ref={inputRef}
          className={styles.input}
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by road name…"
          autoComplete="off"
          spellCheck={false}
        />
        <button
          type="button"
          className={styles.closeBtn}
          onClick={handleCollapse}
          aria-label="Close search"
        >
          ✕
        </button>
      </div>

      {trimmed.length === 0 && (
        <div className={styles.hint}>
          {routes.length === 0
            ? 'No scored roads loaded yet — pan the map or hit SCAN AREA.'
            : `${routes.length} scored road${routes.length === 1 ? '' : 's'} in view — start typing.`}
        </div>
      )}

      {trimmed.length > 0 && filtered.length === 0 && (
        <div className={styles.noResults}>No roads match “{query}”.</div>
      )}

      {filtered.length > 0 && (
        <ul className={styles.results}>
          {filtered.map((r, i) => (
            <li key={`${r.name ?? 'road'}-${i}`}>
              <button
                type="button"
                className={styles.resultRow}
                onClick={() => handleSelect(r)}
                data-tier={tierOf(r.total_score)}
              >
                <span className={styles.resultName}>
                  {r.name ?? 'Unnamed road'}
                </span>
                <span className={styles.resultScore}>
                  ★ {Math.round(r.total_score)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function tierOf(score: number): 'good' | 'great' | 'epic' {
  if (score >= 90) return 'epic';
  if (score >= 80) return 'great';
  return 'good';
}

function SearchIcon() {
  return (
    <svg
      className={styles.icon}
      viewBox="0 0 24 24"
      width="16"
      height="16"
      aria-hidden="true"
    >
      <circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" strokeWidth="2" />
      <line x1="15.7" y1="15.7" x2="20" y2="20" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
