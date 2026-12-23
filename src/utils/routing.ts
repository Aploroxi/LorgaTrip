import type { LatLngPoint, ViaCity } from '../types';
import { computePathDistanceKm, sampleInteriorPoints, simplifyPolyline } from './geo';

export interface GeocodeResult {
  coords: LatLngPoint;
  displayName: string;
}

export interface OsrmRouteResult {
  routePoints: LatLngPoint[];
  distanceKm: number;
  durationMinutes: number;
}

export interface ComputedStepRoute {
  departureCoords: LatLngPoint;
  arrivalCoords: LatLngPoint;
  routePoints: LatLngPoint[];
  distanceKm: number;
  durationMinutes: number;
}

const geocodeCache = new Map<string, GeocodeResult | null>();
const reverseCache = new Map<string, string | null>();
let lastNominatimCall = 0;

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForNominatimSlot(): Promise<void> {
  const elapsed = Date.now() - lastNominatimCall;
  if (elapsed < 1050) {
    await sleep(1050 - elapsed);
  }
  lastNominatimCall = Date.now();
}

export async function geocodePlace(query: string): Promise<GeocodeResult | null> {
  const trimmed = query.trim();
  if (!trimmed) return null;

  const cacheKey = normalizeText(trimmed);
  if (geocodeCache.has(cacheKey)) {
    return geocodeCache.get(cacheKey) ?? null;
  }

  try {
    await waitForNominatimSlot();
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&accept-language=fr&q=${encodeURIComponent(trimmed)}`;
    const response = await fetch(url);
    if (!response.ok) return null;
    const data = (await response.json()) as Array<{
      lat: string;
      lon: string;
      display_name: string;
    }>;
    if (!Array.isArray(data) || data.length === 0) {
      geocodeCache.set(cacheKey, null);
      return null;
    }
    const first = data[0];
    const lat = Number(first.lat);
    const lng = Number(first.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    const result: GeocodeResult = {
      coords: { lat, lng },
      displayName: first.display_name || trimmed,
    };
    geocodeCache.set(cacheKey, result);
    return result;
  } catch {
    return null;
  }
}

export async function reverseGeocodeCity(point: LatLngPoint): Promise<string | null> {
  const key = `${point.lat.toFixed(2)},${point.lng.toFixed(2)}`;
  if (reverseCache.has(key)) {
    return reverseCache.get(key) ?? null;
  }

  try {
    await waitForNominatimSlot();
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=10&accept-language=fr&lat=${encodeURIComponent(String(point.lat))}&lon=${encodeURIComponent(String(point.lng))}`;
    const response = await fetch(url);
    if (!response.ok) return null;
    const data = (await response.json()) as {
      address?: {
        city?: string;
        town?: string;
        village?: string;
        municipality?: string;
        county?: string;
      };
    };
    const addr = data.address;
    const city =
      addr?.city || addr?.town || addr?.village || addr?.municipality || addr?.county || null;
    reverseCache.set(key, city);
    return city;
  } catch {
    return null;
  }
}

export async function fetchOsrmRoute(
  start: LatLngPoint,
  end: LatLngPoint
): Promise<OsrmRouteResult | null> {
  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${start.lng},${start.lat};${end.lng},${end.lat}?overview=full&geometries=geojson`;
    const response = await fetch(url);
    if (!response.ok) return null;
    const data = (await response.json()) as {
      routes?: Array<{
        distance: number;
        duration: number;
        geometry?: { coordinates?: Array<[number, number]> };
      }>;
    };
    const route = data.routes?.[0];
    if (!route?.geometry?.coordinates?.length) return null;
    const rawPoints: LatLngPoint[] = route.geometry.coordinates.map(([lng, lat]) => ({
      lat,
      lng,
    }));
    const routePoints = simplifyPolyline(rawPoints, 0.00045, 300);
    return {
      routePoints,
      distanceKm: Math.max(0, Math.round(route.distance / 1000)),
      durationMinutes: Math.max(1, Math.round(route.duration / 60)),
    };
  } catch {
    return null;
  }
}

export async function fetchViaCities(
  points: LatLngPoint[],
  excludeNames: string[]
): Promise<ViaCity[]> {
  const totalKm = computePathDistanceKm(points);
  if (totalKm <= 20 || points.length < 3) return [];

  const targetCount = totalKm > 90 ? 3 : totalKm > 45 ? 2 : 1;
  const interiorPoints = sampleInteriorPoints(points, targetCount);
  const excluded = new Set(
    excludeNames
      .filter(Boolean)
      .flatMap((name) => {
        const clean = normalizeText(name);
        const firstPart = clean.split(',')[0]?.trim();
        return firstPart ? [clean, firstPart] : [clean];
      })
  );

  const cities: ViaCity[] = [];
  for (const pt of interiorPoints) {
    const cityName = await reverseGeocodeCity(pt);
    if (!cityName) continue;
    const norm = normalizeText(cityName);
    if (!norm || excluded.has(norm)) continue;
    excluded.add(norm);
    cities.push({ name: cityName, lat: pt.lat, lng: pt.lng });
  }
  return cities;
}

export async function computeStepRoute(
  departureCity: string,
  arrivalAddress: string
): Promise<{ result: ComputedStepRoute | null; error: string | null }> {
  if (!departureCity.trim() || !arrivalAddress.trim()) {
    return { result: null, error: 'Indiquez une ville de départ et une adresse d’arrivée.' };
  }

  const startGeo = await geocodePlace(departureCity);
  if (!startGeo) {
    return {
      result: null,
      error: `Impossible de trouver « ${departureCity} ». Essayez d’ajouter le département ou le pays.`,
    };
  }

  const endGeo = await geocodePlace(arrivalAddress);
  if (!endGeo) {
    return {
      result: null,
      error: `Impossible de trouver « ${arrivalAddress} ». Essayez de simplifier l’adresse ou d’ajouter la ville.`,
    };
  }

  const osrm = await fetchOsrmRoute(startGeo.coords, endGeo.coords);
  if (!osrm) {
    return {
      result: null,
      error: 'Le calcul automatique de la route est temporairement indisponible.',
    };
  }

  return {
    result: {
      departureCoords: startGeo.coords,
      arrivalCoords: endGeo.coords,
      routePoints: osrm.routePoints,
      distanceKm: osrm.distanceKm,
      durationMinutes: osrm.durationMinutes,
    },
    error: null,
  };
}
