import { test, expect } from '@playwright/test';

test('Basic mode: enter HUD, inject telemetry, see gauges respond', async ({ page, context }) => {
  // Allow geolocation up front; the in-app permission gate still appears for motion.
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 40.7128, longitude: -74.006, accuracy: 5 });

  await page.goto('/');
  // Entrance screen — "Driving HUD · PWA" subtitle is unique to the
  // landing hero (RIDEZ wordmark also appears in the TopBar so it
  // matches twice).
  await expect(page.getByText(/Driving HUD/i)).toBeVisible();

  // CTA label is "PREVIEW IN BROWSER" when running outside the
  // installed PWA (which is always true in Playwright/Chromium) and
  // "START DRIVE" when installed. Match either.
  await page.getByRole('button', { name: /start drive|preview in browser/i }).click();
  await page.getByRole('button', { name: /enable sensors/i }).click();

  // Wait for HUD to render (generous — covers Next.js dev cold-start compile of /drive/basic).
  await expect(page.getByText('BASIC · LIVE')).toBeVisible({ timeout: 30_000 });

  // Wait for the dev test bridge to be wired up by AppShellProvider's mount effect.
  await page.waitForFunction(
    () => Boolean((window as unknown as { __ridez_test?: unknown }).__ridez_test),
    { timeout: 10_000 },
  );

  // Fire a synthetic telemetry sample by directly poking the store.
  await page.evaluate(() => {
    // @ts-expect-error: accessing the global zustand store via dev hook
    const { useTelemetry } = window.__ridez_test;
    useTelemetry.getState().setSample({
      ts: Date.now(), lat: 40.7128, lon: -74.006, accuracy: 5,
      speedMps: 20, headingDeg: 90, altitudeM: null,
      gx: 0.4, gy: -0.1, gz: 9.8,
    });
  });

  // Cluster gauges should all be present after injecting telemetry.
  // The gauge names now render BOTH in the label strip above the bar
  // (visible) and inside each gauge component (hidden via display:none
  // in solid-bar mode). `.first()` grabs the strip's visible label.
  await expect(page.getByText('HEADING').first()).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText('G-FORCE').first()).toBeVisible();
  await expect(page.getByText('HORIZON').first()).toBeVisible();
  // The rating + records tile drops the duplicate sub-headers in favor of
  // a single unified panel — identify it by the tier label (initial
  // state is "cruising") and a representative record cell.
  await expect(page.getByText('CRUISING')).toBeVisible();
  await expect(page.getByText('TOP G')).toBeVisible();
});
