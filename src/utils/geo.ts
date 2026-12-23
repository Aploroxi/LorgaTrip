import type { LatLngPoint } from '../types';

const EARTH_RADIUS_KM = 6371;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineKm(a: LatLngPoint, b: LatLngPoint): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function computePathDistanceKm(points: LatLngPoint[]): number {
  if (points.length < 2) return 0;
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += haversineKm(points[i - 1], points[i]);
  }
  return total;
}

function perpendicularDistanceDeg(point: LatLngPoint, start: LatLngPoint, end: LatLngPoint): number {
  const dx = end.lng - start.lng;
  const dy = end.lat - start.lat;
  if (dx === 0 && dy === 0) {
    return Math.hypot(point.lng - start.lng, point.lat - start.lat);
  }
  const t = ((point.lng - start.lng) * dx + (point.lat - start.lat) * dy) / (dx * dx + dy * dy);
  const clamped = Math.max(0, Math.min(1, t));
  const projLng = start.lng + clamped * dx;
  const projLat = start.lat + clamped * dy;
  return Math.hypot(point.lng - projLng, point.lat - projLat);
}

function douglasPeucker(points: LatLngPoint[], tolerance: number): LatLngPoint[] {
  if (points.length <= 2) return points;
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;

  const stack: Array<[number, number]> = [[0, points.length - 1]];
  while (stack.length > 0) {
    const [startIdx, endIdx] = stack.pop()!;
    let maxDist = -1;
    let index = -1;
    const start = points[startIdx];
    const end = points[endIdx];
    for (let i = startIdx + 1; i < endIdx; i++) {
      const dist = perpendicularDistanceDeg(points[i], start, end);
      if (dist > maxDist) {
        maxDist = dist;
        index = i;
      }
    }
    if (maxDist > tolerance && index !== -1) {
      keep[index] = 1;
      stack.push([startIdx, index], [index, endIdx]);
    }
  }

  const result: LatLngPoint[] = [];
  for (let i = 0; i < points.length; i++) {
    if (keep[i]) result.push(points[i]);
  }
  return result;
}

export function simplifyPolyline(
  points: LatLngPoint[],
  toleranceDeg = 0.0004,
  maxPoints = 350
): LatLngPoint[] {
  if (points.length <= 2) return points;
  let simplified = douglasPeucker(points, toleranceDeg);
  let tol = toleranceDeg;
  while (simplified.length > maxPoints && tol < 0.05) {
    tol *= 1.6;
    simplified = douglasPeucker(points, tol);
  }
  if (simplified.length > maxPoints) {
    const step = (simplified.length - 1) / (maxPoints - 1);
    const sampled: LatLngPoint[] = [];
    for (let i = 0; i < maxPoints; i++) {
      sampled.push(simplified[Math.round(i * step)]);
    }
    return sampled;
  }
  return simplified;
}

export function sampleInteriorPoints(points: LatLngPoint[], count: number): LatLngPoint[] {
  if (points.length < 3 || count <= 0) return [];
  const totalKm = computePathDistanceKm(points);
  if (totalKm <= 0) return [];

  const cumulative: number[] = [0];
  for (let i = 1; i < points.length; i++) {
    cumulative.push(cumulative[i - 1] + haversineKm(points[i - 1], points[i]));
  }

  const fractions =
    count === 1 ? [0.5] : count === 2 ? [0.35, 0.65] : [0.25, 0.5, 0.75];

  const sampled: LatLngPoint[] = [];
  for (const f of fractions) {
    const targetKm = totalKm * f;
    let idx = 1;
    while (idx < cumulative.length - 1 && cumulative[idx] < targetKm) {
      idx++;
    }
    sampled.push(points[idx]);
  }
  return sampled;
}
