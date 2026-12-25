export interface LatLngPoint {
  lat: number;
  lng: number;
}

export type TransportMode = 'driving' | 'walking' | 'cycling' | 'transit' | 'other';

export interface RouteSegment {
  mode: TransportMode;
  points: LatLngPoint[];
  distanceKm?: number;
  durationMinutes?: number;
}

export interface ParsedDayDto {
  date: string;
  distanceKm: number;
  durationMinutes: number;
  points: LatLngPoint[];
  segments: RouteSegment[];
  startPoint: LatLngPoint;
  endPoint: LatLngPoint;
  segmentCount: number;
}

export interface OwnTracksPointRow {
  recorded_at: Date | string;
  date_str: string;
  lat: number;
  lng: number;
  acc: number | null;
  vel: number | null;
  batt: number | null;
  tid: string | null;
}

export interface OwnTracksConfigDto {
  url: string;
  deviceId: string;
  tid: string;
  otrcJson: Record<string, unknown>;
}

const parisDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Paris',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function toParisDateStr(date: Date): string {
  const parts = parisDateFormatter.formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

export function haversineKm(a: LatLngPoint, b: LatLngPoint): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

function downsample<T>(items: T[], maxItems: number): T[] {
  if (items.length <= maxItems) return items;
  const result: T[] = [items[0]];
  const step = (items.length - 1) / (maxItems - 1);
  for (let i = 1; i < maxItems - 1; i++) {
    result.push(items[Math.round(i * step)]);
  }
  result.push(items[items.length - 1]);
  return result;
}

function perpendicularDistanceMeters(
  point: LatLngPoint,
  lineStart: LatLngPoint,
  lineEnd: LatLngPoint
): number {
  const refLatRad = (((lineStart.lat + lineEnd.lat) / 2) * Math.PI) / 180;
  const metersPerDegLat = 111_320;
  const metersPerDegLng = 111_320 * Math.cos(refLatRad);

  const px = (point.lng - lineStart.lng) * metersPerDegLng;
  const py = (point.lat - lineStart.lat) * metersPerDegLat;
  const dx = (lineEnd.lng - lineStart.lng) * metersPerDegLng;
  const dy = (lineEnd.lat - lineStart.lat) * metersPerDegLat;

  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px, py);

  const t = Math.max(0, Math.min(1, (px * dx + py * dy) / lenSq));
  const projX = t * dx;
  const projY = t * dy;
  return Math.hypot(px - projX, py - projY);
}

/**
 * Simplification Douglas-Peucker (itérative pour éviter tout dépassement de pile sur 10h+ de trajet).
 * Supprime les points superflus sur les lignes droites tout en conservant fidèlement les virages.
 */
function simplifyDouglasPeucker(
  points: LatLngPoint[],
  toleranceMeters: number
): LatLngPoint[] {
  if (points.length <= 2) return points;

  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;

  const stack: Array<[number, number]> = [[0, points.length - 1]];
  while (stack.length > 0) {
    const [start, end] = stack.pop()!;
    if (end - start <= 1) continue;

    let maxDist = -1;
    let index = -1;
    const pStart = points[start];
    const pEnd = points[end];

    for (let i = start + 1; i < end; i++) {
      const dist = perpendicularDistanceMeters(points[i], pStart, pEnd);
      if (dist > maxDist) {
        maxDist = dist;
        index = i;
      }
    }

    if (maxDist > toleranceMeters && index !== -1) {
      keep[index] = 1;
      stack.push([start, index]);
      stack.push([index, end]);
    }
  }

  const result: LatLngPoint[] = [];
  for (let i = 0; i < points.length; i++) {
    if (keep[i]) result.push(points[i]);
  }
  return result;
}

export function buildOwnTracksConfig(
  origin: string,
  token: string,
  displayName: string
): OwnTracksConfigDto {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const ascii = displayName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]/g, '');
  const deviceId = (ascii.toLowerCase() || 'lorgatrip').slice(0, 20);
  const tid = (ascii.toUpperCase() || 'LT').slice(0, 2).padEnd(2, 'X');
  const url = `${cleanOrigin}/api/owntracks/${token}`;

  const otrcJson: Record<string, unknown> = {
    _type: 'configuration',
    mode: 3,
    url,
    tid,
    deviceId,
    locatorDisplacement: 15,
    locatorInterval: 10,
    monitoring: 2,
    ignoreInaccurateLocations: 100,
    positions: 50,
    cmd: false,
    pubTopicBase: '',
  };

  return { url, deviceId, tid, otrcJson };
}

export function buildOwnTracksDays(rows: OwnTracksPointRow[]): ParsedDayDto[] {
  const byDate = new Map<string, OwnTracksPointRow[]>();
  for (const row of rows) {
    const list = byDate.get(row.date_str);
    if (list) list.push(row);
    else byDate.set(row.date_str, [row]);
  }

  const days: ParsedDayDto[] = [];

  for (const [date, rawList] of byDate.entries()) {
    const sorted = [...rawList].sort(
      (a, b) => new Date(a.recorded_at).getTime() - new Date(b.recorded_at).getTime()
    );
    if (sorted.length === 0) continue;

    // Filtre les micro-sauts GPS (< 10 m) sauf premier et dernier point
    const filtered: Array<{ lat: number; lng: number; timeMs: number; vel: number | null }> = [];
    for (let i = 0; i < sorted.length; i++) {
      const r = sorted[i];
      const pt = {
        lat: Number(r.lat),
        lng: Number(r.lng),
        timeMs: new Date(r.recorded_at).getTime(),
        vel: r.vel !== null && Number.isFinite(Number(r.vel)) ? Number(r.vel) : null,
      };
      if (i === 0 || i === sorted.length - 1) {
        filtered.push(pt);
        continue;
      }
      const prev = filtered[filtered.length - 1];
      const distKm = haversineKm(prev, pt);
      if (distKm >= 0.01) {
        filtered.push(pt);
      }
    }

    if (filtered.length === 0) continue;

    let totalKm = 0;
    let movingMinutes = 0;
    const rawSegments: Array<{
      mode: TransportMode;
      points: LatLngPoint[];
      distanceKm: number;
      durationMs: number;
    }> = [];

    for (let i = 1; i < filtered.length; i++) {
      const prev = filtered[i - 1];
      const cur = filtered[i];
      const distKm = haversineKm(prev, cur);
      const dtMs = Math.max(0, cur.timeMs - prev.timeMs);
      const dtHours = dtMs / 3_600_000;
      const computedSpeed = dtHours > 0 ? distKm / dtHours : 0;
      const speedKmh = cur.vel !== null && cur.vel > 0 ? cur.vel : computedSpeed;

      totalKm += distKm;
      // Ne compte la durée que pour des intervalles raisonnables (< 20 min) en mouvement
      if (dtMs > 0 && dtMs < 20 * 60_000 && distKm >= 0.03) {
        movingMinutes += dtMs / 60_000;
      }

      const mode: TransportMode = speedKmh < 7 ? 'walking' : 'driving';
      const lastSeg = rawSegments[rawSegments.length - 1];

      if (lastSeg && lastSeg.mode === mode && dtMs < 30 * 60_000) {
        lastSeg.points.push({ lat: cur.lat, lng: cur.lng });
        lastSeg.distanceKm += distKm;
        lastSeg.durationMs += dtMs;
      } else {
        rawSegments.push({
          mode,
          points: [
            { lat: prev.lat, lng: prev.lng },
            { lat: cur.lat, lng: cur.lng },
          ],
          distanceKm: distKm,
          durationMs: dtMs,
        });
      }
    }

    const totalPoints = filtered.map((p) => ({ lat: p.lat, lng: p.lng }));
    const dpPoints = simplifyDouglasPeucker(totalPoints, 15);
    const simplifiedPoints = dpPoints.length > 2500 ? downsample(dpPoints, 2500) : dpPoints;
    const maxPtsPerSeg = Math.max(150, Math.floor(2500 / Math.max(1, rawSegments.length)));
    const segments: RouteSegment[] = rawSegments.map((seg) => {
      const dpSeg = simplifyDouglasPeucker(seg.points, 15);
      return {
        mode: seg.mode,
        points: dpSeg.length > maxPtsPerSeg ? downsample(dpSeg, maxPtsPerSeg) : dpSeg,
        distanceKm: Math.round(seg.distanceKm * 10) / 10,
        durationMinutes: Math.round(seg.durationMs / 60_000),
      };
    });

    const startPoint = totalPoints[0];
    const endPoint = totalPoints[totalPoints.length - 1];

    days.push({
      date,
      distanceKm: Math.round(totalKm),
      durationMinutes: Math.round(movingMinutes),
      points: simplifiedPoints,
      segments,
      startPoint,
      endPoint,
      segmentCount: segments.length,
    });
  }

  return days.sort((a, b) => b.date.localeCompare(a.date));
}
