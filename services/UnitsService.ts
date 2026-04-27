export type UnitSystem = 'metric' | 'imperial';

export type FormattedValue = { value: number | string; unit: string };

const MPS_TO_MPH = 2.23693629;
const MPS_TO_KMH = 3.6;
const M_TO_FT = 3.28084;
const M_TO_MI = 0.000621371;
const M_TO_KM = 0.001;

function defaultSystemFor(locale: string): UnitSystem {
  return locale.toLowerCase().startsWith('en-us') ? 'imperial' : 'metric';
}

export class UnitsService {
  system: UnitSystem;

  constructor(locale: string, override?: UnitSystem) {
    this.system = override ?? defaultSystemFor(locale);
  }

  static withSystem(system: UnitSystem): UnitsService {
    return new UnitsService('', system);
  }

  formatSpeed(metersPerSecond: number | null): FormattedValue {
    const unit = this.system === 'imperial' ? 'mph' : 'km/h';
    if (metersPerSecond === null || Number.isNaN(metersPerSecond)) {
      return { value: '—', unit };
    }
    const factor = this.system === 'imperial' ? MPS_TO_MPH : MPS_TO_KMH;
    return { value: Math.round(metersPerSecond * factor), unit };
  }

  formatDistance(meters: number): FormattedValue {
    if (this.system === 'imperial') {
      const miles = meters * M_TO_MI;
      return miles >= 0.5
        ? { value: Math.round(miles * 10) / 10, unit: 'mi' }
        : { value: Math.round(meters * M_TO_FT), unit: 'ft' };
    }
    const km = meters * M_TO_KM;
    return km >= 1
      ? { value: Math.round(km * 10) / 10, unit: 'km' }
      : { value: Math.round(meters), unit: 'm' };
  }
}
