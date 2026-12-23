import type { LatLngPoint, ParsedGoogleDay, RouteSegment, TransportMode } from '../types';
import { computePathDistanceKm, haversineKm, simplifyPolyline } from './geo.ts';

interface TimedPoint {
  point: LatLngPoint;
  timeMs: number;
  placeName?: string;
}

interface RawActivity {
  mode: TransportMode;
  startMs: number | null;
  endMs: number | null;
  startPt: LatLngPoint | null;
  endPt: LatLngPoint | null;
  points: TimedPoint[];
  distanceMeters?: number;
}

interface DayAccumulator {
  points: TimedPoint[];
  activities: RawActivity[];
  activityDistanceMeters: number;
  activityDurationMinutes: number;
  segmentCount: number;
  startPlaceName?: string;
  endPlaceName?: string;
  firstVisitTimeMs?: number;
  lastVisitTimeMs?: number;
  hasTimelinePath: boolean;
}

export function mapGoogleActivityToMode(type: unknown): TransportMode {
  if (typeof type !== 'string') return 'other';
  const upper = type.toUpperCase();
  if (
    upper.includes('PASSENGER_VEHICLE') ||
    upper.includes('IN_VEHICLE') ||
    upper.includes('TAXI') ||
    upper.includes('MOTORCYCL') ||
    upper.includes('ROAD_VEHICLE') ||
    upper.includes('DRIVING')
  ) {
    return 'driving';
  }
  if (
    upper.includes('WALK') ||
    upper.includes('RUN') ||
    upper.includes('HIK') ||
    upper.includes('ON_FOOT')
  ) {
    return 'walking';
  }
  if (upper.includes('CYCL') || upper.includes('BICYCLE') || upper.includes('BIKE')) {
    return 'cycling';
  }
  if (
    upper.includes('BUS') ||
    upper.includes('TRAIN') ||
    upper.includes('SUBWAY') ||
    upper.includes('TRAM') ||
    upper.includes('FERRY') ||
    upper.includes('RAIL') ||
    upper.includes('FLY') ||
    upper.includes('BOAT')
  ) {
    return 'transit';
  }
  return 'other';
}

function isValidCoord(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

export function parseLatLng(value: unknown): LatLngPoint | null {
  if (!value) return null;

  if (typeof value === 'string') {
    const cleaned = value.trim();
    // geo:48.8566,2.3522
    const geoMatch = /^geo:\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/i.exec(cleaned);
    if (geoMatch) {
      const lat = Number(geoMatch[1]);
      const lng = Number(geoMatch[2]);
      return isValidCoord(lat, lng) ? { lat, lng } : null;
    }
    // "48.856614°, 2.3522219°" or "48.8566, 2.3522"
    const degMatch = /^(-?\d+(?:\.\d+)?)\s*°?\s*,\s*(-?\d+(?:\.\d+)?)\s*°?$/.exec(cleaned);
    if (degMatch) {
      const lat = Number(degMatch[1]);
      const lng = Number(degMatch[2]);
      return isValidCoord(lat, lng) ? { lat, lng } : null;
    }
    return null;
  }

  if (typeof value !== 'object') return null;
  const obj = value as Record<string, unknown>;

  if ('latLng' in obj && obj.latLng !== undefined) return parseLatLng(obj.latLng);
  if ('LatLng' in obj && obj.LatLng !== undefined) return parseLatLng(obj.LatLng);

  if (typeof obj.latitudeE7 === 'number' && typeof obj.longitudeE7 === 'number') {
    const lat = obj.latitudeE7 / 1e7;
    const lng = obj.longitudeE7 / 1e7;
    return isValidCoord(lat, lng) ? { lat, lng } : null;
  }

  if (typeof obj.latE7 === 'number' && typeof obj.lngE7 === 'number') {
    const lat = obj.latE7 / 1e7;
    const lng = obj.lngE7 / 1e7;
    return isValidCoord(lat, lng) ? { lat, lng } : null;
  }

  if (typeof obj.lat === 'number' && typeof obj.lng === 'number') {
    return isValidCoord(obj.lat, obj.lng) ? { lat: obj.lat, lng: obj.lng } : null;
  }

  if (typeof obj.latitude === 'number' && typeof obj.longitude === 'number') {
    return isValidCoord(obj.latitude, obj.longitude)
      ? { lat: obj.latitude, lng: obj.longitude }
      : null;
  }

  return null;
}

export function extractLocalDate(timestamp: unknown): string | null {
  if (typeof timestamp === 'string') {
    const trimmed = timestamp.trim();
    const isoPrefix = /^(\d{4}-\d{2}-\d{2})/.exec(trimmed);
    if (isoPrefix) return isoPrefix[1];
    const asNum = Number(trimmed);
    if (Number.isFinite(asNum) && asNum > 1e11) {
      return dateToLocalIso(new Date(asNum));
    }
    const parsed = Date.parse(trimmed);
    if (!Number.isNaN(parsed)) return dateToLocalIso(new Date(parsed));
    return null;
  }
  if (typeof timestamp === 'number' && Number.isFinite(timestamp)) {
    return dateToLocalIso(new Date(timestamp));
  }
  return null;
}

function dateToLocalIso(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseTimeMs(timestamp: unknown): number | null {
  if (typeof timestamp === 'number' && Number.isFinite(timestamp)) return timestamp;
  if (typeof timestamp === 'string') {
    const asNum = Number(timestamp.trim());
    if (Number.isFinite(asNum) && asNum > 1e11) return asNum;
    const ms = Date.parse(timestamp);
    if (!Number.isNaN(ms)) return ms;
  }
  return null;
}

function getOrCreateDay(map: Map<string, DayAccumulator>, date: string): DayAccumulator {
  let day = map.get(date);
  if (!day) {
    day = {
      points: [],
      activities: [],
      activityDistanceMeters: 0,
      activityDurationMinutes: 0,
      segmentCount: 0,
      hasTimelinePath: false,
    };
    map.set(date, day);
  }
  return day;
}

function recordPlaceName(day: DayAccumulator, name: string | undefined, timeMs: number): void {
  const trimmed = name?.trim();
  if (!trimmed) return;
  if (day.firstVisitTimeMs === undefined || timeMs < day.firstVisitTimeMs) {
    day.firstVisitTimeMs = timeMs;
    day.startPlaceName = trimmed;
  }
  if (day.lastVisitTimeMs === undefined || timeMs >= day.lastVisitTimeMs) {
    day.lastVisitTimeMs = timeMs;
    day.endPlaceName = trimmed;
  }
}

function parseSemanticSegment(segment: Record<string, unknown>, days: Map<string, DayAccumulator>): void {
  const segStart = segment.startTime;
  const segEnd = segment.endTime;

  // 1. timelinePath
  if (Array.isArray(segment.timelinePath)) {
    for (const entry of segment.timelinePath) {
      if (!entry || typeof entry !== 'object') continue;
      const e = entry as Record<string, unknown>;
      const point = parseLatLng(e.point);
      const timeRaw = e.time ?? segStart;
      const date = extractLocalDate(timeRaw);
      const timeMs = parseTimeMs(timeRaw);
      if (point && date && timeMs !== null) {
        const day = getOrCreateDay(days, date);
        day.points.push({ point, timeMs });
        day.hasTimelinePath = true;
      }
    }
  }

  // 2. activity
  if (segment.activity && typeof segment.activity === 'object') {
    const act = segment.activity as Record<string, unknown>;
    const startPt = parseLatLng(act.start);
    const endPt = parseLatLng(act.end);
    const startDate = extractLocalDate(segStart);
    const endDate = extractLocalDate(segEnd);
    const startMs = parseTimeMs(segStart);
    const endMs = parseTimeMs(segEnd);

    const date = startDate ?? endDate;
    if (date) {
      const day = getOrCreateDay(days, date);
      day.segmentCount += 1;
      const distMeters =
        typeof act.distanceMeters === 'number' && Number.isFinite(act.distanceMeters)
          ? Math.max(0, act.distanceMeters)
          : undefined;
      if (distMeters !== undefined) {
        day.activityDistanceMeters += distMeters;
      }
      if (startMs !== null && endMs !== null && endMs > startMs) {
        day.activityDurationMinutes += (endMs - startMs) / 60000;
      }
      const top = (act.topCandidate ?? {}) as Record<string, unknown>;
      const mode = mapGoogleActivityToMode(top.type ?? act.activityType);
      const actPoints: TimedPoint[] = [];
      if (startPt && startMs !== null) {
        const tp = { point: startPt, timeMs: startMs };
        day.points.push(tp);
        actPoints.push(tp);
      }
      if (endPt && endMs !== null) {
        const targetDay = endDate && endDate !== date ? getOrCreateDay(days, endDate) : day;
        const tp = { point: endPt, timeMs: endMs };
        targetDay.points.push(tp);
        if (targetDay === day) actPoints.push(tp);
      }
      day.activities.push({
        mode,
        startMs,
        endMs,
        startPt,
        endPt,
        points: actPoints,
        distanceMeters: distMeters,
      });
    }
  }

  // 3. visit
  if (segment.visit && typeof segment.visit === 'object') {
    const visit = segment.visit as Record<string, unknown>;
    const top = (visit.topCandidate ?? {}) as Record<string, unknown>;
    const placePt = parseLatLng(top.placeLocation);
    const date = extractLocalDate(segStart ?? segEnd);
    const timeMs = parseTimeMs(segStart ?? segEnd);
    const placeName = typeof top.name === 'string' ? top.name : undefined;

    if (placePt && date && timeMs !== null) {
      const day = getOrCreateDay(days, date);
      day.points.push({ point: placePt, timeMs, placeName });
      recordPlaceName(day, placeName, timeMs);
    }
  }
}

function parseRawSignals(rawSignals: unknown[], days: Map<string, DayAccumulator>): void {
  const signalDays = new Map<string, TimedPoint[]>();
  for (const sig of rawSignals) {
    if (!sig || typeof sig !== 'object') continue;
    const s = sig as Record<string, unknown>;
    const pos = s.position as Record<string, unknown> | undefined;
    if (!pos) continue;
    const pt = parseLatLng(pos.LatLng ?? pos.latLng ?? pos);
    const timeRaw = pos.timestamp ?? pos.timestampMs;
    const date = extractLocalDate(timeRaw);
    const timeMs = parseTimeMs(timeRaw);
    if (!pt || !date || timeMs === null) continue;
    const list = signalDays.get(date) ?? [];
    list.push({ point: pt, timeMs });
    signalDays.set(date, list);
  }

  // Only add raw signals for days without timelinePath points
  for (const [date, pts] of signalDays.entries()) {
    const existing = days.get(date);
    if (existing && existing.hasTimelinePath) continue;
    const day = getOrCreateDay(days, date);
    day.points.push(...pts);
  }
}

function parseTimelineObject(item: Record<string, unknown>, days: Map<string, DayAccumulator>): void {
  // Old Takeout activitySegment
  if (item.activitySegment && typeof item.activitySegment === 'object') {
    const act = item.activitySegment as Record<string, unknown>;
    const dur = (act.duration ?? {}) as Record<string, unknown>;
    const startRaw = dur.startTimestamp ?? dur.startTimestampMs;
    const endRaw = dur.endTimestamp ?? dur.endTimestampMs;
    const startMs = parseTimeMs(startRaw);
    const endMs = parseTimeMs(endRaw);
    const date = extractLocalDate(startRaw ?? endRaw);
    if (!date) return;

    const day = getOrCreateDay(days, date);
    day.segmentCount += 1;

    const distMeters =
      typeof act.distance === 'number' && Number.isFinite(act.distance)
        ? Math.max(0, act.distance)
        : undefined;
    if (distMeters !== undefined) {
      day.activityDistanceMeters += distMeters;
    }
    if (startMs !== null && endMs !== null && endMs > startMs) {
      day.activityDurationMinutes += (endMs - startMs) / 60000;
    }

    const mode = mapGoogleActivityToMode(act.activityType);
    const actPoints: TimedPoint[] = [];

    const startPt = parseLatLng(act.startLocation);
    const endPt = parseLatLng(act.endLocation);
    if (startPt && startMs !== null) {
      const tp = { point: startPt, timeMs: startMs };
      day.points.push(tp);
      actPoints.push(tp);
    }

    const waypointsObj = act.waypointPath as Record<string, unknown> | undefined;
    if (Array.isArray(waypointsObj?.waypoints)) {
      const wpList = waypointsObj.waypoints;
      wpList.forEach((wp, idx) => {
        const pt = parseLatLng(wp);
        if (!pt) return;
        const frac = wpList.length > 1 ? idx / (wpList.length - 1) : 0.5;
        const ms =
          startMs !== null && endMs !== null
            ? Math.round(startMs + (endMs - startMs) * frac)
            : (startMs ?? 0) + idx;
        const tp = { point: pt, timeMs: ms };
        day.points.push(tp);
        actPoints.push(tp);
        day.hasTimelinePath = true;
      });
    }

    const rawPathObj = act.simplifiedRawPath as Record<string, unknown> | undefined;
    if (Array.isArray(rawPathObj?.points)) {
      rawPathObj.points.forEach((rp, idx) => {
        if (!rp || typeof rp !== 'object') return;
        const r = rp as Record<string, unknown>;
        const pt = parseLatLng(r);
        if (!pt) return;
        const ms = parseTimeMs(r.timestamp ?? r.timestampMs) ?? (startMs ?? 0) + idx;
        const tp = { point: pt, timeMs: ms };
        day.points.push(tp);
        actPoints.push(tp);
        day.hasTimelinePath = true;
      });
    }

    if (endPt && endMs !== null) {
      const tp = { point: endPt, timeMs: endMs };
      day.points.push(tp);
      actPoints.push(tp);
    }

    day.activities.push({
      mode,
      startMs,
      endMs,
      startPt,
      endPt,
      points: actPoints,
      distanceMeters: distMeters,
    });
  }

  // Old Takeout placeVisit
  if (item.placeVisit && typeof item.placeVisit === 'object') {
    const visit = item.placeVisit as Record<string, unknown>;
    const loc = (visit.location ?? {}) as Record<string, unknown>;
    const dur = (visit.duration ?? {}) as Record<string, unknown>;
    const timeRaw = dur.startTimestamp ?? dur.startTimestampMs ?? dur.endTimestamp ?? dur.endTimestampMs;
    const date = extractLocalDate(timeRaw);
    const timeMs = parseTimeMs(timeRaw);
    const pt = parseLatLng(loc);
    if (!pt || !date || timeMs === null) return;

    const day = getOrCreateDay(days, date);
    const name = typeof loc.name === 'string' ? loc.name : typeof loc.address === 'string' ? loc.address : undefined;
    day.points.push({ point: pt, timeMs, placeName: name });
    recordPlaceName(day, name, timeMs);
  }
}

function parseLegacyLocations(locations: unknown[], days: Map<string, DayAccumulator>): void {
  for (const loc of locations) {
    if (!loc || typeof loc !== 'object') continue;
    const l = loc as Record<string, unknown>;
    const pt = parseLatLng(l);
    const timeRaw = l.timestamp ?? l.timestampMs;
    const date = extractLocalDate(timeRaw);
    const timeMs = parseTimeMs(timeRaw);
    if (!pt || !date || timeMs === null) continue;
    const day = getOrCreateDay(days, date);
    day.points.push({ point: pt, timeMs });
    day.hasTimelinePath = true;
  }
}

function filterOutlierPoints(points: TimedPoint[]): TimedPoint[] {
  if (points.length <= 2) return points;
  const cleaned: TimedPoint[] = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const prev = cleaned[cleaned.length - 1];
    const curr = points[i];
    const dtHours = Math.abs(curr.timeMs - prev.timeMs) / 3600000;
    const distKm = haversineKm(prev.point, curr.point);
    // Ignore exact duplicates (< 15m)
    if (distKm < 0.015) continue;
    // Ignore unrealistic GPS jumps (> 300 km/h when interval < 2h)
    if (dtHours > 0 && dtHours < 2 && distKm / dtHours > 300) continue;
    cleaned.push(curr);
  }
  return cleaned;
}

export function parseGoogleMapsHistory(rawJson: unknown): ParsedGoogleDay[] {
  const days = new Map<string, DayAccumulator>();

  if (Array.isArray(rawJson)) {
    for (const item of rawJson) {
      if (item && typeof item === 'object') {
        parseSemanticSegment(item as Record<string, unknown>, days);
      }
    }
  } else if (rawJson && typeof rawJson === 'object') {
    const root = rawJson as Record<string, unknown>;
    if (Array.isArray(root.semanticSegments)) {
      for (const seg of root.semanticSegments) {
        if (seg && typeof seg === 'object') {
          parseSemanticSegment(seg as Record<string, unknown>, days);
        }
      }
    }
    if (Array.isArray(root.rawSignals)) {
      parseRawSignals(root.rawSignals, days);
    }
    if (Array.isArray(root.timelineObjects)) {
      for (const obj of root.timelineObjects) {
        if (obj && typeof obj === 'object') {
          parseTimelineObject(obj as Record<string, unknown>, days);
        }
      }
    }
    if (Array.isArray(root.locations)) {
      parseLegacyLocations(root.locations, days);
    }
  }

  const results: ParsedGoogleDay[] = [];
  for (const [date, acc] of days.entries()) {
    if (acc.points.length === 0) continue;
    acc.points.sort((a, b) => a.timeMs - b.timeMs);
    const filtered = filterOutlierPoints(acc.points);
    const rawCoords = filtered.map((p) => p.point);
    const pathKm = computePathDistanceKm(rawCoords);
    const activityKm = acc.activityDistanceMeters / 1000;
    const distanceKm = Math.round(rawCoords.length >= 4 ? Math.max(pathKm, activityKm) : Math.max(activityKm, pathKm));

    let durationMinutes = Math.round(acc.activityDurationMinutes);
    if (durationMinutes <= 0 && filtered.length >= 2 && distanceKm >= 1) {
      // Fallback estimate (~65 km/h average for campervan trip if timestamps only span points)
      const spanMin = Math.round((filtered[filtered.length - 1].timeMs - filtered[0].timeMs) / 60000);
      durationMinutes = spanMin > 0 && spanMin <= 960 ? spanMin : Math.max(10, Math.round((distanceKm / 65) * 60));
    }

    const simplified = simplifyPolyline(rawCoords, 0.00035, 350);
    const startPoint = simplified[0];
    const endPoint = simplified[simplified.length - 1];

    // Construction des segments colorés par mode de transport
    const segments: RouteSegment[] = [];
    const usedTimeIndices = new Set<number>();

    if (acc.activities.length > 0) {
      const sortedActivities = [...acc.activities].sort(
        (a, b) => (a.startMs ?? 0) - (b.startMs ?? 0)
      );
      for (const act of sortedActivities) {
        const matched: TimedPoint[] = [];
        if (act.startPt && act.startMs !== null) {
          matched.push({ point: act.startPt, timeMs: act.startMs });
        }
        filtered.forEach((tp, idx) => {
          if (
            act.startMs !== null &&
            act.endMs !== null &&
            tp.timeMs >= act.startMs &&
            tp.timeMs <= act.endMs
          ) {
            matched.push(tp);
            usedTimeIndices.add(idx);
          }
        });
        for (const tp of act.points) {
          matched.push(tp);
        }
        if (act.endPt && act.endMs !== null) {
          matched.push({ point: act.endPt, timeMs: act.endMs });
        }
        matched.sort((a, b) => a.timeMs - b.timeMs);
        const deduped = filterOutlierPoints(matched).map((p) => p.point);
        if (deduped.length >= 2) {
          const segPoints = simplifyPolyline(deduped, 0.00035, 200);
          const segDistKm = act.distanceMeters
            ? Math.round((act.distanceMeters / 1000) * 10) / 10
            : Math.round(computePathDistanceKm(deduped) * 10) / 10;
          const segDurMin =
            act.startMs !== null && act.endMs !== null && act.endMs > act.startMs
              ? Math.round((act.endMs - act.startMs) / 60000)
              : undefined;
          segments.push({
            mode: act.mode,
            points: segPoints,
            distanceKm: segDistKm,
            durationMinutes: segDurMin,
          });
        }
      }

      // Points restants hors activités -> segment 'other'
      const leftover = filtered.filter((_, idx) => !usedTimeIndices.has(idx)).map((p) => p.point);
      if (leftover.length >= 2 && segments.length === 0) {
        segments.push({
          mode: 'other',
          points: simplifyPolyline(leftover, 0.00035, 200),
        });
      }
    } else if (simplified.length >= 2) {
      segments.push({
        mode: 'other',
        points: simplified,
      });
    }

    results.push({
      date,
      distanceKm,
      durationMinutes: Math.max(0, durationMinutes),
      points: simplified,
      segments,
      startPoint,
      endPoint,
      startPlaceName: acc.startPlaceName,
      endPlaceName: acc.endPlaceName,
      segmentCount: acc.segmentCount || (distanceKm >= 1 ? 1 : 0),
    });
  }

  return results.sort((a, b) => b.date.localeCompare(a.date));
}
