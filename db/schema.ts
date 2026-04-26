import Dexie, { type Table } from 'dexie';
import type { ThemePreference, ThemeName } from '@/services/ThemeService';
import type { UnitSystem } from '@/services/UnitsService';

export type SettingsRecord = {
  id: 'singleton';
  themePreference: ThemePreference;
  themeOverride: ThemeName | null;
  unitsOverride: UnitSystem | null;
  updatedAt: number;
};

export type CameraRecord = {
  id: string; // osm node id or curated id
  lat: number;
  lon: number;
  type: 'speed' | 'red_light';
};

export type TileCacheRecord = {
  url: string;
  blob: Blob;
  storedAt: number;
};

export type TripSample = {
  ts: number;
  lat: number;
  lon: number;
  accuracy: number;
  speedMps: number | null;
  headingDeg: number | null;
  altitudeM: number | null;
  gx: number | null;
  gy: number | null;
  gz: number | null;
};

export type TripRecord = {
  id: string;
  startTs: number;
  endTs: number | null;
  mode: 'basic';
  samples: TripSample[];
};

export class RidezDB extends Dexie {
  settings!: Table<SettingsRecord, 'singleton'>;
  cameras!: Table<CameraRecord, string>;
  tileCache!: Table<TileCacheRecord, string>;
  trips!: Table<TripRecord, string>;

  constructor() {
    super('ridez');
    this.version(1).stores({
      settings: 'id',
      cameras: 'id, lat, lon',
      tileCache: 'url, storedAt',
      trips: 'id, startTs',
    });
  }
}

export const db = new RidezDB();
