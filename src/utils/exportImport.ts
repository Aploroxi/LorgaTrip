import type { FullBackupExport, SingleTripExport, Trip } from '../types';
import { getTodayIsoDate, slugifyFilename } from './format.ts';

function downloadJsonFile(data: unknown, filename: string): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportSingleTrip(trip: Trip): void {
  const payload: SingleTripExport = {
    format: 'lorgatrip-single',
    version: 1,
    exportedAt: new Date().toISOString(),
    trip,
  };
  const filename = `${slugifyFilename(trip.title)}.lorgatrip.json`;
  downloadJsonFile(payload, filename);
}

export function exportAllTrips(trips: Trip[]): void {
  const payload: FullBackupExport = {
    format: 'lorgatrip-backup',
    version: 1,
    exportedAt: new Date().toISOString(),
    trips,
  };
  const filename = `lorgatrip-sauvegarde-${getTodayIsoDate()}.lorgatrip.json`;
  downloadJsonFile(payload, filename);
}

function isValidTrip(obj: unknown): obj is Trip {
  if (!obj || typeof obj !== 'object') return false;
  const t = obj as Record<string, unknown>;
  return (
    typeof t.id === 'string' &&
    typeof t.title === 'string' &&
    Array.isArray(t.steps)
  );
}

export function parseImportPayload(
  raw: unknown
): { kind: 'single'; trip: Trip } | { kind: 'backup'; trips: Trip[] } {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Ce fichier n’est pas un fichier LorgaTrip valide.');
  }
  const data = raw as Record<string, unknown>;

  if (data.format === 'lorgatrip-single' && isValidTrip(data.trip)) {
    return { kind: 'single', trip: data.trip };
  }

  if (data.format === 'lorgatrip-backup' && Array.isArray(data.trips)) {
    const validTrips = data.trips.filter(isValidTrip);
    if (validTrips.length === 0) {
      throw new Error('Aucun voyage valide n’a été trouvé dans cette sauvegarde.');
    }
    return { kind: 'backup', trips: validTrips };
  }

  // Tolérance si quelqu'un importe un trip brut sans enveloppe
  if (isValidTrip(data)) {
    return { kind: 'single', trip: data };
  }

  throw new Error(
    'Format de fichier non reconnu. Sélectionnez un fichier se terminant par .lorgatrip.json.'
  );
}

export async function parseImportFile(
  file: File
): Promise<{ kind: 'single'; trip: Trip } | { kind: 'backup'; trips: Trip[] }> {
  let text: string;
  try {
    text = await file.text();
  } catch {
    throw new Error('Impossible de lire le fichier sélectionné.');
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error('Le fichier sélectionné n’est pas un fichier JSON valide.');
  }
  return parseImportPayload(json);
}
