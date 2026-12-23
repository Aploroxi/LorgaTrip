import type { Trip, TripStep } from '../types';

export function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `lt-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseLocalIsoDate(isoDate: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  if (Number.isNaN(date.getTime())) return null;
  return date;
}

export function formatDateFr(isoDate: string): string {
  const date = parseLocalIsoDate(isoDate);
  if (!date) return isoDate || 'Date à préciser';
  const formatted = new Intl.DateTimeFormat('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

export function formatShortDateFr(isoDate: string): string {
  const date = parseLocalIsoDate(isoDate);
  if (!date) return isoDate || '';
  return new Intl.DateTimeFormat('fr-FR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

export function formatDurationFr(minutes: number | null): string {
  if (minutes === null || minutes === undefined || Number.isNaN(minutes) || minutes < 0) {
    return '';
  }
  const rounded = Math.round(minutes);
  const h = Math.floor(rounded / 60);
  const m = rounded % 60;
  if (h === 0) return `${m} min`;
  return `${h} h ${String(m).padStart(2, '0')}`;
}

export function getNextDayIsoDate(isoDate: string): string {
  const date = parseLocalIsoDate(isoDate);
  if (!date) return getTodayIsoDate();
  date.setDate(date.getDate() + 1);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export interface TripStats {
  stepCount: number;
  totalKm: number;
  totalMinutes: number;
  startDate: string | null;
  endDate: string | null;
  coverPhoto: string | null;
}

export function getTripStats(trip: Trip): TripStats {
  const dates = trip.steps
    .map((s) => s.date)
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    .sort();
  const totalKm = trip.steps.reduce(
    (sum, s) => sum + (typeof s.distanceKm === 'number' && !Number.isNaN(s.distanceKm) ? s.distanceKm : 0),
    0
  );
  const totalMinutes = trip.steps.reduce(
    (sum, s) =>
      sum + (typeof s.durationMinutes === 'number' && !Number.isNaN(s.durationMinutes) ? s.durationMinutes : 0),
    0
  );
  const coverPhoto = trip.steps.find((s) => Boolean(s.photoDataUrl))?.photoDataUrl ?? null;

  return {
    stepCount: trip.steps.length,
    totalKm: Math.round(totalKm),
    totalMinutes: Math.round(totalMinutes),
    startDate: dates[0] ?? null,
    endDate: dates[dates.length - 1] ?? null,
    coverPhoto,
  };
}

export function slugifyFilename(text: string): string {
  const normalized = (text || 'mon-voyage')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return normalized.slice(0, 60) || 'mon-voyage';
}

export function createEmptyStep(date?: string): TripStep {
  return {
    id: createId(),
    date: date || getTodayIsoDate(),
    departureCity: '',
    arrivalAddress: '',
    departureCoords: null,
    arrivalCoords: null,
    distanceKm: null,
    durationMinutes: null,
    routePoints: [],
    viaCities: [],
    routeSource: 'manual',
    photoDataUrl: null,
    description: '',
  };
}

export function createEmptyTrip(): Trip {
  const now = new Date().toISOString();
  return {
    id: createId(),
    title: 'Nouveau voyage',
    createdAt: now,
    updatedAt: now,
    steps: [createEmptyStep()],
  };
}
