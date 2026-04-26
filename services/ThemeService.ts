import SunCalc from 'suncalc';

export type ThemeName = 'classic-wrc' | 'stealth-cyan' | 'amber-night' | 'snow-day';
export type ThemePreference = 'auto' | 'always-dark';

const SWITCH_BUFFER_MS = 30 * 60 * 1000; // sunrise+30 / sunset-30

function isDaytime(now: Date, lat: number, lon: number): boolean {
  const times = SunCalc.getTimes(now, lat, lon);
  const sunriseBoundary = times.sunrise.getTime() + SWITCH_BUFFER_MS;
  const sunsetBoundary = times.sunset.getTime() - SWITCH_BUFFER_MS;
  const t = now.getTime();
  return t >= sunriseBoundary && t <= sunsetBoundary;
}

export class ThemeService {
  private overrideValue: ThemeName | null = null;

  constructor(
    private preference: ThemePreference,
    private now: () => Date = () => new Date(),
  ) {}

  setPreference(p: ThemePreference) { this.preference = p; }

  override(theme: ThemeName) { this.overrideValue = theme; this.apply(theme); }

  clearOverride() { this.overrideValue = null; }

  update(loc: { lat: number; lon: number }) {
    if (this.overrideValue) { this.apply(this.overrideValue); return; }
    const day = isDaytime(this.now(), loc.lat, loc.lon);
    const theme: ThemeName =
      this.preference === 'always-dark'
        ? day ? 'classic-wrc' : 'amber-night'
        : day ? 'snow-day' : 'amber-night';
    this.apply(theme);
  }

  private apply(theme: ThemeName) {
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-theme', theme);
    }
  }
}
