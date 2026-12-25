export interface LatLngPoint {
  lat: number;
  lng: number;
}

export interface ViaCity {
  name: string;
  lat: number;
  lng: number;
}

export type RouteSource = 'manual' | 'osrm' | 'google-maps' | 'gpx' | 'owntracks';

export type TransportMode = 'driving' | 'walking' | 'cycling' | 'transit' | 'other';

export interface RouteSegment {
  mode: TransportMode;
  points: LatLngPoint[];
  distanceKm?: number;
  durationMinutes?: number;
}

export interface TripStep {
  id: string;
  date: string; // YYYY-MM-DD
  departureCity: string;
  arrivalAddress: string;
  departureCoords: LatLngPoint | null;
  arrivalCoords: LatLngPoint | null;
  distanceKm: number | null;
  durationMinutes: number | null;
  routePoints: LatLngPoint[];
  routeSegments?: RouteSegment[];
  viaCities: ViaCity[];
  routeSource: RouteSource;
  photoDataUrl: string | null;
  description: string;
}

export interface Trip {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  steps: TripStep[];
}

export interface SingleTripExport {
  format: 'lorgatrip-single';
  version: 1;
  exportedAt: string;
  trip: Trip;
}

export interface FullBackupExport {
  format: 'lorgatrip-backup';
  version: 1;
  exportedAt: string;
  trips: Trip[];
}

export interface ParsedGoogleDay {
  date: string; // YYYY-MM-DD
  distanceKm: number;
  durationMinutes: number;
  points: LatLngPoint[];
  segments: RouteSegment[];
  startPoint: LatLngPoint;
  endPoint: LatLngPoint;
  startPlaceName?: string;
  endPlaceName?: string;
  segmentCount: number;
}
