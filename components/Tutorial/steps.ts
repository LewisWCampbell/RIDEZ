/**
 * Step definitions for the first-run + replay tutorial.
 *
 * Each step describes ONE moment of the tour:
 *  - `kicker`        — small mono caps label above the title
 *                      (e.g. "STEP 2 / 7 · STATUS")
 *  - `title`         — short, bold headline shown in the caption tile
 *  - `body`          — one paragraph (25-50 words). Terse, mono, no
 *                      fluff. Matches the rest of the app's voice.
 *  - `targetSelector` — CSS selector for the element to spotlight.
 *                      `null` skips the spotlight entirely + centres
 *                      the caption (used for WELCOME + CLOSE).
 *  - `padding`       — extra pixels around the target rect when
 *                      cutting the spotlight hole. Lets us hug small
 *                      buttons tightly + give wide regions some
 *                      breathing room.
 *
 * Targets reference `data-tutorial-target="…"` attrs added to HUD
 * elements (status bar, tool column, bottom bar, EJECT). Using attrs
 * decouples the tour from CSS-module class hashes.
 */

export type TutorialStep = {
  id: string;
  kicker: string;
  title: string;
  body: string;
  /** CSS selector for the element to spotlight. Null = centered, no spotlight. */
  targetSelector: string | null;
  /** Extra pixels around the bounding rect when masking the hole. */
  padding: number;
};

export const TUTORIAL_STEPS: TutorialStep[] = [
  {
    id: 'welcome',
    kicker: 'Welcome',
    title: 'This is RIDEZ.',
    body:
      'A driving HUD that scores roads as you drive. Twisty + scenic + low-traffic = high score. Find great roads, drive them, share the run.',
    targetSelector: null,
    padding: 0,
  },
  {
    id: 'status',
    kicker: 'Sensor status',
    title: 'GPS · MOTION · WAKE',
    body:
      "These pills tell you which sensors are live. GREEN = working. GPS is your position, MOTION is the phone's accelerometer for G-force, WAKE keeps the screen on while driving.",
    targetSelector: '[data-tutorial-target="status-bar"]',
    padding: 6,
  },
  {
    id: 'tools',
    kicker: 'Discovery tools',
    title: 'Find roads to drive',
    body:
      "SEARCH a road by name (Mulholland, Highway 1, your favourite back-road). SCAN AREA pulls fun roads near you. Results land in the TOP ROADS panel — ranked by score.",
    targetSelector: '[data-tutorial-target="tool-column"]',
    padding: 10,
  },
  {
    id: 'map',
    kicker: 'The map',
    title: 'Green → red = boring → fun',
    body:
      'Scored roads light up by score: muted green through to bright red. Gold ⭐ pins are LEGENDARY California drives — Mulholland, PCH Big Sur, Angeles Crest. Tap one to fly there.',
    targetSelector: '[data-tutorial-target="map-container"]',
    padding: 0,
  },
  {
    id: 'gauges',
    kicker: 'Live telemetry',
    title: 'Your driving instruments',
    body:
      'Lateral G-force on the left, pitch/roll horizon centre, compass heading on the right. They light up as you move. Pure feedback — no scoring, no judgement.',
    targetSelector: '[data-tutorial-target="bottom-bar"]',
    padding: 8,
  },
  {
    id: 'eject',
    kicker: 'Ending a drive',
    title: 'EJECT when done',
    body:
      'Tap EJECT (or just stop moving for 5 min) to end the drive. You get a recap — distance, top road, peak G, a shareable card. Sub-driveway drives are filtered out.',
    targetSelector: '[data-tutorial-target="eject"]',
    padding: 12,
  },
  {
    id: 'close',
    kicker: "You're set",
    title: 'Go drive something fun.',
    body:
      'Tap the ? in the top-right anytime you want this tour again. Otherwise — windows down, find a road, send it.',
    targetSelector: null,
    padding: 0,
  },
];
