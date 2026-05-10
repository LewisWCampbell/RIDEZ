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

/**
 * Spotify auth tokens. We store the refresh + access tokens locally so a
 * returning user doesn't have to re-authorize every session. The schema
 * is a singleton — only one Spotify account is linked at a time.
 */
export type SpotifyTokensRecord = {
  id: 'singleton';
  accessToken: string;
  refreshToken: string;
  /** Wall-clock ms when the access token expires. */
  expiresAtMs: number;
  /** Spotify scopes that were granted at link time. */
  scope: string;
  linkedAtMs: number;
};

export class RidezDB extends Dexie {
  settings!: Table<SettingsRecord, 'singleton'>;
  cameras!: Table<CameraRecord, string>;
  tileCache!: Table<TileCacheRecord, string>;
  trips!: Table<TripRecord, string>;
  spotifyTokens!: Table<SpotifyTokensRecord, 'singleton'>;

  constructor() {
    super('ridez');
    this.version(1).stores({
      settings: 'id',
      cameras: 'id, lat, lon',
      tileCache: 'url, storedAt',
      trips: 'id, startTs',
    });
    // v2 — added spotifyTokens table for PKCE OAuth
    this.version(2).stores({
      settings: 'id',
      cameras: 'id, lat, lon',
      tileCache: 'url, storedAt',
      trips: 'id, startTs',
      spotifyTokens: 'id',
    });
  }
}

export const db = new RidezDB();
