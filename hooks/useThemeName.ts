import { useEffect, useState } from 'react';

/**
 * Returns the current theme name from <html data-theme="..."> and
 * re-renders whenever it changes (e.g. the user taps the in-HUD
 * theme toggle or the entry-screen toggle).
 *
 * ThemeService writes to the data-theme attribute directly via
 * document.documentElement.setAttribute — there's no event bus or
 * observable, so a MutationObserver is the only way for React to
 * react to mid-session theme flips. Cheap (one observer per
 * caller, watching one attribute on one element).
 *
 * Used by:
 *   - app/drive/basic/page.tsx → picks the Mapbox style URL
 *     (light-v11 in snow-day, dark-v11 elsewhere) so the basemap
 *     follows the theme.
 *   - components/BasicHud → renders the sun/moon icon on the
 *     in-HUD theme toggle so the user can see at a glance which
 *     direction the toggle will flip them.
 *
 * Safe to call from SSR — returns the default 'classic-wrc' during
 * server render (no document available), then re-syncs from the
 * real attribute on hydration.
 */
export function useThemeName(): string {
  const [theme, setTheme] = useState<string>(() =>
    typeof document !== 'undefined'
      ? (document.documentElement.getAttribute('data-theme') ?? 'classic-wrc')
      : 'classic-wrc',
  );
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const html = document.documentElement;
    const observer = new MutationObserver(() => {
      setTheme(html.getAttribute('data-theme') ?? 'classic-wrc');
    });
    observer.observe(html, { attributes: true, attributeFilter: ['data-theme'] });
    return () => observer.disconnect();
  }, []);
  return theme;
}
