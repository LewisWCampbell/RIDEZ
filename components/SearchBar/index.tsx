'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import styles from './index.module.css';
import { useRoadIntelRoutes } from '@/stores/roadIntelRoutesStore';
import { useMapControl } from '@/stores/mapControlStore';
import {
  createRoadIntelClient,
  fmtScore,
  type RoadIntelClient,
  type RouteFeature,
} from '@/services/RoadIntelService';

const MAX_RESULTS = 8;
const BACKEND_DEBOUNCE_MS = 220;
const ROAD_INTEL_URL = process.env['NEXT_PUBLIC_ROAD_INTEL_URL'] ?? '';

export type SearchBarProps = {
  /** Called the moment the user activates the search bar — typically
   *  the parent slides the HUD down to free up real estate for the
   *  results list. */
  onExpand: () => void;
  /** Called when the user dismisses the search bar (X, ESC, or
   *  selecting a result). Parent can restore the HUD here. */
  onCollapse?: () => void;
  /**
   * Whether THIS instance owns the expanded-panel portal. Multiple
   * SearchBar instances coexist (one in the HUD bar's toolColumn,
   * one in the floating tool stack above the bar's peek when slid
   * down) but only the primary one should render the portal —
   * otherwise we'd get duplicate panels OR a panel that self-
   * destructs when its parent floatingTools div unmounts after
   * searchExpanded flips. The expanded state lives in the shared
   * store so both instances stay in sync regardless of which the
   * user actually tapped.
   */
  isPrimary?: boolean;
};

/**
 * Road search bar — collapsed pill in the HUD's top center until tapped,
 * then expands into a text input + results dropdown filtered against
 * whatever scored roads are currently in the routes store (i.e. the last
 * /routes/search bbox response). Selecting a result asks the map to
 * fit-bounds onto the road's geometry.
 *
 * Expanded state is in `useMapControl((s) => s.searchExpanded)` so
 * both SearchBar instances (HUD-bar copy + floating-tools copy)
 * share it. Only the primary instance actually renders the expanded
 * panel — see `isPrimary` prop above.
 */
export function SearchBar({
  onExpand,
  onCollapse,
  isPrimary = false,
}: SearchBarProps) {
  const expanded = useMapControl((s) => s.searchExpanded);
  const setSearchExpanded = useMapControl((s) => s.setSearchExpanded);
  const [query, setQuery] = useState('');
  const [remoteResults, setRemoteResults] = useState<RouteFeature[]>([]);
  const [remoteLoading, setRemoteLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const routes = useRoadIntelRoutes((s) => s.routes);
  const flyToRoute = useMapControl((s) => s.flyToRoute);

  // Cache one client per env URL. Memo'd so HMR doesn't recreate it.
  const client: RoadIntelClient | null = useMemo(
    () => (ROAD_INTEL_URL ? createRoadIntelClient(ROAD_INTEL_URL) : null),
    [],
  );

  // Debounced backend name-search — fires whenever the user types
  // something non-empty. Backend hit returns DB-wide matches so a
  // driver can find a road even if it isn't in the current map view.
  useEffect(() => {
    const trimmed = query.trim();
    if (!expanded || !client || trimmed.length === 0) {
      setRemoteResults([]);
      setRemoteLoading(false);
      return;
    }
    setRemoteLoading(true);
    const ac = new AbortController();
    const id = setTimeout(async () => {
      const results = await client.searchByName(trimmed, MAX_RESULTS, ac.signal);
      if (!ac.signal.aborted) {
        setRemoteResults(results);
        setRemoteLoading(false);
      }
    }, BACKEND_DEBOUNCE_MS);
    return () => {
      clearTimeout(id);
      ac.abort();
    };
  }, [query, expanded, client]);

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
    setSearchExpanded(true);
    onExpand();
  }

  function handleCollapse() {
    setSearchExpanded(false);
    setQuery('');
    onCollapse?.();
  }

  function handleSelect(route: RouteFeature) {
    flyToRoute?.(route);
    handleCollapse();
  }

  // Merge LOCAL (already-loaded bbox results) + REMOTE (DB-wide
   // name search) routes into one de-duped list. Local matches surface
   // first since they're instant; remote backfills with everything else
   // in the DB so the user can fly to roads outside the current view.
  const trimmed = query.trim().toLowerCase();
  const seen = new Set<string>();
  const filtered: RouteFeature[] = [];
  function pushIfNew(r: RouteFeature): void {
    const key = (r.name ?? '').toLowerCase();
    if (!key || seen.has(key)) return;
    seen.add(key);
    filtered.push(r);
  }
  if (expanded && trimmed.length > 0) {
    for (const r of routes) {
      const key = (r.name ?? '').toLowerCase();
      if (key.includes(trimmed)) pushIfNew(r);
      if (filtered.length >= MAX_RESULTS) break;
    }
    if (filtered.length < MAX_RESULTS) {
      for (const r of remoteResults) {
        pushIfNew(r);
        if (filtered.length >= MAX_RESULTS) break;
      }
    }
  }

  // Mount gate so the portal'd expanded panel doesn't try to render
  // against document.body during SSR.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const collapsedPill = (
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

  if (!expanded) return collapsedPill;

  // Only the primary instance renders the panel — see isPrimary
  // prop docs at the top of the file. Non-primary instances
  // return null while expanded so the floatingTools (or wherever
  // the non-primary lives) doesn't show a dead pill alongside
  // the panel.
  if (!isPrimary) return null;

  const expandedPanel = (
    <div
      className={styles.expandedWrap}
      role="dialog"
      aria-label="Search roads"
    >
    <div className={styles.expanded}>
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
          Type a road name — the search hits the live DB so you can find
          roads even if they aren't currently in view.
        </div>
      )}

      {trimmed.length > 0 && filtered.length === 0 && (
        <div className={styles.noResults}>
          {remoteLoading
            ? `Searching for “${query}”…`
            : `No roads match “${query}”.`}
        </div>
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
                  ★ {fmtScore(r.total_score)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
    </div>
  );

  if (mounted) {
    return createPortal(expandedPanel, document.body);
  }
  return collapsedPill;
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
