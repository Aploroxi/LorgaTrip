import type { LatLngPoint } from '../types';
import { computePathDistanceKm, simplifyPolyline } from './geo.ts';

export interface ParsedGpxResult {
  points: LatLngPoint[];
  startPoint: LatLngPoint;
  endPoint: LatLngPoint;
  distanceKm: number;
  durationMinutes: number | null;
  date: string | null;
}

export function parseGpxString(gpxText: string): ParsedGpxResult {
  const parser = new DOMParser();
  const doc = parser.parseFromString(gpxText, 'application/xml');
  const parseError = doc.querySelector('parsererror');
  if (parseError) {
    throw new Error('Le fichier GPX n’a pas pu être lu. Vérifiez qu’il s’agit bien d’un fichier .gpx valide.');
  }

  let nodes = Array.from(doc.querySelectorAll('trkpt'));
  if (nodes.length === 0) nodes = Array.from(doc.querySelectorAll('rtept'));
  if (nodes.length === 0) nodes = Array.from(doc.querySelectorAll('wpt'));

  const points: LatLngPoint[] = [];
  const timestamps: number[] = [];
  let firstDate: string | null = null;

  for (const node of nodes) {
    const lat = Number(node.getAttribute('lat'));
    const lng = Number(node.getAttribute('lon'));
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    points.push({ lat, lng });

    const timeText = node.querySelector('time')?.textContent?.trim();
    if (timeText) {
      if (!firstDate) {
        const match = /^(\d{4}-\d{2}-\d{2})/.exec(timeText);
        if (match) firstDate = match[1];
      }
      const ms = Date.parse(timeText);
      if (!Number.isNaN(ms)) timestamps.push(ms);
    }
  }

  if (points.length === 0) {
    throw new Error('Aucun point GPS n’a été trouvé dans ce fichier .gpx.');
  }

  const distanceKm = Math.round(computePathDistanceKm(points));
  let durationMinutes: number | null = null;
  if (timestamps.length >= 2) {
    const diffMin = Math.round((timestamps[timestamps.length - 1] - timestamps[0]) / 60000);
    if (diffMin > 0) durationMinutes = diffMin;
  }

  const simplified = simplifyPolyline(points, 0.00035, 350);
  return {
    points: simplified,
    startPoint: simplified[0],
    endPoint: simplified[simplified.length - 1],
    distanceKm,
    durationMinutes,
    date: firstDate,
  };
}
