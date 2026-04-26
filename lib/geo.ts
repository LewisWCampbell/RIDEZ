const R_EARTH_M = 6_371_000;

export function toRad(deg: number): number { return (deg * Math.PI) / 180; }
export function toDeg(rad: number): number { return (rad * 180) / Math.PI; }

export function haversine(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R_EARTH_M * Math.asin(Math.sqrt(a));
}

export function bearing(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const φ1 = toRad(lat1), φ2 = toRad(lat2);
  const Δλ = toRad(lon2 - lon1);
  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

export type Pose = { lat: number; lon: number; headingDeg: number };

export function isInForwardCone(
  pose: Pose,
  targetLat: number,
  targetLon: number,
  halfAngleDeg: number,
): boolean {
  const b = bearing(pose.lat, pose.lon, targetLat, targetLon);
  let diff = ((b - pose.headingDeg) % 360 + 360) % 360;
  if (diff > 180) diff = 360 - diff;
  return diff <= halfAngleDeg;
}
