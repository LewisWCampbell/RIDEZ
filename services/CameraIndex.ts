import RBush from 'rbush';
import { haversine, isInForwardCone, type Pose } from '@/lib/geo';
import type { CameraRecord } from '@/db/schema';

type Indexed = { minX: number; minY: number; maxX: number; maxY: number; cam: CameraRecord };

const M_PER_DEG_LAT = 111_320;
function metersToLonDeg(meters: number, lat: number): number {
  return meters / (M_PER_DEG_LAT * Math.cos((lat * Math.PI) / 180));
}
function metersToLatDeg(meters: number): number {
  return meters / M_PER_DEG_LAT;
}

export class CameraIndex {
  private tree = new RBush<Indexed>();

  constructor(cams: CameraRecord[]) {
    this.tree.load(
      cams.map((cam) => ({
        minX: cam.lon, maxX: cam.lon,
        minY: cam.lat, maxY: cam.lat,
        cam,
      })),
    );
  }

  queryWithinMeters(lat: number, lon: number, meters: number): CameraRecord[] {
    const dLat = metersToLatDeg(meters);
    const dLon = metersToLonDeg(meters, lat);
    const candidates = this.tree.search({
      minX: lon - dLon, maxX: lon + dLon,
      minY: lat - dLat, maxY: lat + dLat,
    });
    return candidates
      .filter((c) => haversine(lat, lon, c.cam.lat, c.cam.lon) <= meters)
      .map((c) => c.cam);
  }

  queryAhead(pose: Pose, meters: number, halfAngleDeg: number): CameraRecord[] {
    return this.queryWithinMeters(pose.lat, pose.lon, meters).filter((c) =>
      isInForwardCone(pose, c.lat, c.lon, halfAngleDeg),
    );
  }
}
