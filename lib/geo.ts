// Geographic helpers. Dependency-free and import-free so the Node preprocessing
// script (run with native TypeScript stripping) and the Next.js app can share it.
// Coordinates are [lat, lon]; distances are metres.

export type LatLon = [number, number];
export type XY = [number, number];

const EARTH_RADIUS_M = 6371008.8;
const DEG = Math.PI / 180;

/** Great-circle distance in metres. */
export function haversine(a: LatLon, b: LatLon): number {
  const dLat = (b[0] - a[0]) * DEG;
  const dLon = (b[1] - a[1]) * DEG;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a[0] * DEG) * Math.cos(b[0] * DEG) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(s)));
}

export function polylineLength(points: LatLon[]): number {
  let d = 0;
  for (let i = 1; i < points.length; i++) d += haversine(points[i - 1], points[i]);
  return d;
}

/**
 * Local equirectangular projection to metres around a reference point.
 * Error is well under 0.1% across a campus-sized extent (~3 km).
 */
export function makeProjector(ref: LatLon) {
  const mPerDegLat = EARTH_RADIUS_M * DEG;
  const mPerDegLon = mPerDegLat * Math.cos(ref[0] * DEG);
  return {
    toXY: (p: LatLon): XY => [(p[1] - ref[1]) * mPerDegLon, (p[0] - ref[0]) * mPerDegLat],
    toLatLon: (q: XY): LatLon => [ref[0] + q[1] / mPerDegLat, ref[1] + q[0] / mPerDegLon],
  };
}

/** Projection of point p onto segment ab: parameter t in [0,1] (clamped) and distance. */
export function projectOntoSegment(p: XY, a: XY, b: XY): { t: number; dist: number } {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  const cx = a[0] + t * dx;
  const cy = a[1] + t * dy;
  return { t, dist: Math.hypot(p[0] - cx, p[1] - cy) };
}

/** Undirected angle between two segments, degrees in [0, 90]. */
export function undirectedAngleDeg(a1: XY, a2: XY, b1: XY, b2: XY): number {
  const angA = Math.atan2(a2[1] - a1[1], a2[0] - a1[0]);
  const angB = Math.atan2(b2[1] - b1[1], b2[0] - b1[0]);
  let d = Math.abs(angA - angB) % Math.PI;
  if (d > Math.PI / 2) d = Math.PI - d;
  return d / DEG;
}

export function interpolate(a: LatLon, b: LatLon, t: number): LatLon {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}
