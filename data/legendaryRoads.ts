/**
 * Hardcoded "Legendary California Roads" — pinned on the map and
 * permanently at the top of the scored-roads list, regardless of
 * scan state. Mirrors the curated list from the partner's
 * fun_finder.html (mattbecker03/Ridez @ 63043a2) so the two surfaces
 * stay in sync.
 *
 * These are single-point references, not full road geometries.
 * Tapping one flies the camera to the lat/lon at a zoom that gives
 * a sense of the road in context; the user can then scan from there
 * to pull the actual scored geometry from the backend. When that
 * geometry comes back, we match it against `matchKeywords` below to
 * paint it with a distinctive gold halo so the user sees the
 * legendary road stand out from the regular score-coloured network.
 */

export type LegendaryRoad = {
  id: string;
  name: string;
  /** Short identifier shown on the map pin and list row, e.g. "CA-1". */
  shortName: string;
  lat: number;
  lon: number;
  /**
   * Lowercase substring patterns used to match this legendary road
   * against names that come back from OSM via osmnx. OSM names
   * vary wildly ("Pacific Coast Highway", "California State Route 1",
   * "CA-1", "Highway 1", …) so we keep several candidates per road
   * and treat any substring match as a hit. Comparison is done
   * case-insensitively in services/RoadIntelService.ts. */
  matchKeywords: string[];
  /** One-sentence "why this road is famous" — shown in the popup
   *  and the list row's expanded state. */
  why: string;
};

export const LEGENDARY_ROADS: LegendaryRoad[] = [
  {
    id: 'pch-big-sur',
    name: 'Pacific Coast Highway — Big Sur',
    shortName: 'CA-1 / PCH',
    lat: 36.3718,
    lon: -121.9018,
    matchKeywords: ['pacific coast highway', 'state route 1', 'ca-1', 'cabrillo highway', 'highway 1'],
    why: "One of the world's greatest drives. Bixby Creek Bridge, dramatic cliffs, and 90 miles of wild coastline.",
  },
  {
    id: 'pch-malibu',
    name: 'Pacific Coast Highway — Malibu',
    shortName: 'CA-1 / PCH',
    lat: 34.0435,
    lon: -118.8755,
    matchKeywords: ['pacific coast highway', 'state route 1', 'ca-1', 'highway 1'],
    why: 'Legendary SoCal coastal run. El Matador Beach, Point Mugu, open ocean on one side, Santa Monica Mountains on the other.',
  },
  {
    id: 'mulholland',
    name: 'Mulholland Drive',
    shortName: 'Mulholland Dr',
    lat: 34.1256,
    lon: -118.3344,
    matchKeywords: ['mulholland'],
    why: '24-mile ridge road above LA. Featured in countless films. Epic city views at night, tight technical canyon bends.',
  },
  {
    id: 'angeles-crest',
    name: 'Angeles Crest Highway',
    shortName: 'CA-2',
    lat: 34.2258,
    lon: -118.0587,
    matchKeywords: ['angeles crest', 'state route 2', 'ca-2'],
    why: '66 miles through the San Gabriel Mountains to 7,900 ft. Tight sweepers, Mount Wilson Observatory, no traffic.',
  },
  {
    id: 'ortega',
    name: 'Ortega Highway',
    shortName: 'CA-74',
    lat: 33.6175,
    lon: -117.4897,
    matchKeywords: ['ortega', 'state route 74', 'ca-74'],
    why: "The tightest, most technical road in SoCal. Blind hairpins through the Santa Ana Mountains — a driver's road.",
  },
  {
    id: 'ca33',
    name: 'CA-33 — Ojai to Ventucopa',
    shortName: 'CA-33',
    lat: 34.5484,
    lon: -119.2901,
    matchKeywords: ['state route 33', 'ca-33', 'maricopa highway'],
    why: '100 miles of near-empty curves through Los Padres National Forest. Possibly the best road in Southern California.',
  },
  {
    id: 'hwy9',
    name: 'Highway 9 — Santa Cruz Mountains',
    shortName: 'CA-9',
    lat: 37.1261,
    lon: -122.1219,
    matchKeywords: ['state route 9', 'ca-9', 'highway 9', 'big basin way'],
    why: 'Redwood canyon sweepers connecting Silicon Valley to the coast. A NorCal classic — flowing, fast, and scenic.',
  },
  {
    id: 'palomar',
    name: 'Palomar Mountain Road',
    shortName: 'S6 / S7',
    lat: 33.3561,
    lon: -116.8651,
    matchKeywords: ['palomar mountain', 'south grade road', 'east grade road', 's-6', 's-7'],
    why: 'Tight, technical climb to 5,500 ft in San Diego County. Home of the Palomar Observatory. Regularly listed in top US driving roads.',
  },
  {
    id: 'stunt',
    name: 'Stunt Road — Malibu Hills',
    shortName: 'Stunt Rd',
    lat: 34.0834,
    lon: -118.6275,
    matchKeywords: ['stunt road', 'stunt rd'],
    why: 'Short but intense. Tight switchbacks above Malibu with sweeping Pacific views. A local enthusiast secret.',
  },
  {
    id: 'nacimiento',
    name: 'Nacimiento-Fergusson Road',
    shortName: 'Nacimiento-Fergusson',
    lat: 35.9967,
    lon: -121.4653,
    matchKeywords: ['nacimiento', 'fergusson', 'nacimiento-fergusson'],
    why: 'The only road cutting inland from Big Sur. Dramatic ridge-top switchbacks with views from the mountains to the Pacific.',
  },
];

/**
 * Pre-computed flat list of all legendary keywords (lowercased) for
 * fast substring matching against an OSM road name. Used by
 * services/RoadIntelService.ts to set the is_legendary flag on a
 * route feature when its name matches any keyword. Exported because
 * MapCanvas and the search code may want to reuse the same matcher
 * later. */
export const LEGENDARY_KEYWORDS_LOWER: ReadonlyArray<string> =
  LEGENDARY_ROADS.flatMap((r) => r.matchKeywords).map((k) => k.toLowerCase());

/** True if a road name (e.g. from OSM) matches any of the legendary
 *  keyword patterns. Returns false for null / undefined / empty
 *  names. Case-insensitive substring match. */
export function isLegendaryRoadName(name: string | null | undefined): boolean {
  if (!name) return false;
  const lower = name.toLowerCase();
  return LEGENDARY_KEYWORDS_LOWER.some((kw) => lower.includes(kw));
}
