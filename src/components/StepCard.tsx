import { useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Calendar,
  Clock,
  FileUp,
  Loader2,
  Map as MapIcon,
  Route,
  Trash2,
} from 'lucide-react';
import type { TripStep } from '../types';
import { formatDateFr, formatDurationFr } from '../utils/format';
import { parseGpxString } from '../utils/gpxParser';
import { computeStepRoute, fetchViaCities, reverseGeocodeCity } from '../utils/routing';
import { PhotoPicker } from './PhotoPicker';
import { RouteMap } from './RouteMap';
import { StaticPrintMap } from './StaticPrintMap';

interface StepCardProps {
  step: TripStep;
  index: number;
  totalSteps: number;
  onUpdate: (stepId: string, patch: Partial<TripStep>) => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onDelete: () => void;
  onOpenGoogleImport?: () => void;
}

const SOURCE_LABELS: Record<TripStep['routeSource'], string> = {
  manual: 'Tracé manuel',
  osrm: 'Route calculée automatiquement',
  'google-maps': 'Trajet réel Google Maps',
  gpx: 'Trajet importé (.gpx)',
};

function getPrintDescriptionFontSize(text: string): string {
  const trimmed = (text || '').trim();
  const newlines = (trimmed.match(/\n/g) || []).length;
  const effectiveLength = trimmed.length + newlines * 45;
  if (effectiveLength <= 190) return '18px';
  if (effectiveLength <= 300) return '16px';
  if (effectiveLength <= 430) return '14.5px';
  if (effectiveLength <= 580) return '13px';
  if (effectiveLength <= 760) return '11.5px';
  if (effectiveLength <= 960) return '10.5px';
  return '9.5px';
}

export function StepCard({
  step,
  index,
  totalSteps,
  onUpdate,
  onMoveUp,
  onMoveDown,
  onDelete,
  onOpenGoogleImport,
}: StepCardProps) {
  const gpxInputRef = useRef<HTMLInputElement | null>(null);
  const lastComputedKeyRef = useRef<string>(
    step.routePoints.length >= 2 ? `${step.departureCity.trim()}|${step.arrivalAddress.trim()}` : ''
  );
  const [routing, setRouting] = useState(false);
  const [findingCities, setFindingCities] = useState(false);
  const [routeMessage, setRouteMessage] = useState<{ type: 'error' | 'info'; text: string } | null>(
    null
  );

  const hours =
    step.durationMinutes !== null && !Number.isNaN(step.durationMinutes)
      ? Math.floor(step.durationMinutes / 60)
      : '';
  const minutes =
    step.durationMinutes !== null && !Number.isNaN(step.durationMinutes)
      ? Math.round(step.durationMinutes % 60)
      : '';

  const handleCalculateRoute = async (force = false) => {
    const dep = step.departureCity.trim();
    const arr = step.arrivalAddress.trim();
    if (!dep || !arr) {
      if (force) {
        setRouteMessage({
          type: 'error',
          text: 'Remplissez d’abord la ville de départ et l’adresse d’arrivée.',
        });
      }
      return;
    }

    const key = `${dep}|${arr}`;
    if (!force) {
      if (key === lastComputedKeyRef.current) return;
      if (step.routeSource === 'google-maps' || step.routeSource === 'gpx') return;
    }

    setRouting(true);
    setRouteMessage(null);
    const { result, error } = await computeStepRoute(dep, arr);
    setRouting(false);

    if (error || !result) {
      setRouteMessage({ type: 'error', text: error || 'Calcul impossible.' });
      return;
    }

    lastComputedKeyRef.current = key;
    onUpdate(step.id, {
      departureCoords: result.departureCoords,
      arrivalCoords: result.arrivalCoords,
      routePoints: result.routePoints,
      distanceKm: result.distanceKm,
      durationMinutes: result.durationMinutes,
      routeSource: 'osrm',
      viaCities: [],
    });

    // Recherche non bloquante des villes traversées
    setFindingCities(true);
    const cities = await fetchViaCities(result.routePoints, [dep, arr]);
    setFindingCities(false);
    if (cities.length > 0) {
      onUpdate(step.id, { viaCities: cities });
    }
  };

  const handleDurationChange = (newHoursRaw: string, newMinutesRaw: string) => {
    if (newHoursRaw === '' && newMinutesRaw === '') {
      onUpdate(step.id, { durationMinutes: null });
      return;
    }
    const h = Math.max(0, Number(newHoursRaw) || 0);
    const m = Math.max(0, Number(newMinutesRaw) || 0);
    onUpdate(step.id, { durationMinutes: h * 60 + m });
  };

  const handleGpxImport = async (file: File | undefined) => {
    if (!file) return;
    setRouteMessage(null);
    try {
      const text = await file.text();
      const parsed = parseGpxString(text);
      const patch: Partial<TripStep> = {
        routePoints: parsed.points,
        departureCoords: parsed.startPoint,
        arrivalCoords: parsed.endPoint,
        distanceKm: parsed.distanceKm,
        routeSource: 'gpx',
        viaCities: [],
      };
      if (parsed.durationMinutes !== null) {
        patch.durationMinutes = parsed.durationMinutes;
      }
      if (parsed.date) {
        patch.date = parsed.date;
      }
      onUpdate(step.id, patch);
      setRouteMessage({ type: 'info', text: `Fichier ${file.name} importé avec succès.` });

      // Essaie de compléter les noms de villes s'ils sont vides
      const startName = !step.departureCity.trim() ? await reverseGeocodeCity(parsed.startPoint) : null;
      const endName = !step.arrivalAddress.trim() ? await reverseGeocodeCity(parsed.endPoint) : null;
      if (startName || endName) {
        onUpdate(step.id, {
          ...(startName ? { departureCity: startName } : {}),
          ...(endName ? { arrivalAddress: endName } : {}),
        });
      }
      const cities = await fetchViaCities(parsed.points, [
        startName ?? step.departureCity,
        endName ?? step.arrivalAddress,
      ]);
      if (cities.length > 0) {
        onUpdate(step.id, { viaCities: cities });
      }
    } catch (err) {
      setRouteMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Impossible de lire ce fichier .gpx.',
      });
    } finally {
      if (gpxInputRef.current) gpxInputRef.current.value = '';
    }
  };

  return (
    <article className="step-card rounded-2xl border-2 border-border-warm bg-white p-4 shadow-sm sm:p-6">
      {/* En-tête : Date centrée en haut, boutons d'action discrets à droite */}
      <div className="relative mb-5 border-b border-border-warm pb-4 print:mb-2 print:pb-1.5">
        <div className="flex flex-col items-center justify-center text-center">
          <div className="mb-1 inline-flex items-center gap-1.5 text-sm font-bold uppercase tracking-wide text-forest print:mb-0 print:text-[12px]">
            <Calendar className="h-4 w-4 print:hidden" />
            <span>Étape {index + 1}</span>
          </div>

          {/* Date lisible en grand à l'impression */}
          <div className="hidden print:block text-[24px] font-extrabold leading-tight text-ink">
            {formatDateFr(step.date)}
          </div>

          {/* Sélecteur de date centré à l'écran */}
          <div className="print:hidden flex flex-col items-center gap-1">
            <label htmlFor={`date-${step.id}`} className="text-xl font-extrabold text-ink sm:text-2xl">
              {formatDateFr(step.date)}
            </label>
            <input
              id={`date-${step.id}`}
              type="date"
              value={step.date}
              onChange={(e) => onUpdate(step.id, { date: e.target.value })}
              className="min-h-[42px] rounded-xl border-2 border-border-warm bg-cream px-3 py-1 font-semibold text-ink focus:border-forest focus:outline-none"
            />
          </div>
        </div>

        {/* Contrôles d'étape (monter / descendre / supprimer) */}
        <div className="print:hidden mt-3 flex items-center justify-center gap-2 sm:absolute sm:right-0 sm:top-0 sm:mt-0">
          <button
            type="button"
            onClick={onMoveUp}
            disabled={index === 0}
            className="inline-flex h-11 w-11 items-center justify-center rounded-xl border-2 border-border-warm bg-cream text-ink transition hover:bg-sand disabled:opacity-35"
            title="Monter cette étape"
            aria-label="Monter cette étape"
          >
            <ArrowUp className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={onMoveDown}
            disabled={index === totalSteps - 1}
            className="inline-flex h-11 w-11 items-center justify-center rounded-xl border-2 border-border-warm bg-cream text-ink transition hover:bg-sand disabled:opacity-35"
            title="Descendre cette étape"
            aria-label="Descendre cette étape"
          >
            <ArrowDown className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={onDelete}
            className="inline-flex h-11 w-11 items-center justify-center rounded-xl border-2 border-red-200 bg-white text-red-700 transition hover:bg-red-50"
            title="Supprimer cette étape"
            aria-label="Supprimer cette étape"
          >
            <Trash2 className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Corps fidèle au croquis : 1 colonne sur iPhone, 2 colonnes sur ordinateur et A4 */}
      <div className="step-body-grid flex flex-col gap-5 print:gap-2.5">
        {/* COLONNE GAUCHE : Départ | Arrivée -> Distance centrée -> Carte -> Photo */}
        <div className="flex flex-col gap-4 min-w-0 print:min-h-0 print:overflow-hidden print:gap-2">
          {/* Ligne Ville de départ | Adresse d'arrivée */}
          <div className="rounded-xl border-2 border-border-warm bg-cream/60 p-3 print:border print:border-[#9E9689] print:bg-white print:p-1.5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto_1fr] sm:items-end print:grid-cols-[1fr_auto_1fr] print:items-center print:gap-1.5">
              <div className="min-w-0">
                <label
                  htmlFor={`dep-${step.id}`}
                  className="mb-1 block text-xs font-bold uppercase tracking-wide text-ink-muted print:mb-0 print:text-[12px]"
                >
                  Ville de départ
                </label>
                <input
                  id={`dep-${step.id}`}
                  type="text"
                  value={step.departureCity}
                  placeholder="Ex. Rennes"
                  onChange={(e) => onUpdate(step.id, { departureCity: e.target.value })}
                  onBlur={() => void handleCalculateRoute(false)}
                  className="print:hidden min-h-[46px] w-full rounded-xl border-2 border-border-warm bg-white px-3 py-2 font-bold text-ink focus:border-forest focus:outline-none"
                />
                <div className="hidden print:block text-[15px] font-extrabold leading-tight text-ink break-words print:line-clamp-2">
                  {step.departureCity || '—'}
                </div>
              </div>

              <div
                className="hidden sm:flex print:flex h-10 print:h-6 items-center justify-center px-1 text-2xl print:text-base font-light text-border-warm select-none"
                aria-hidden="true"
              >
                |
              </div>

              <div className="min-w-0">
                <label
                  htmlFor={`arr-${step.id}`}
                  className="mb-1 block text-xs font-bold uppercase tracking-wide text-ink-muted print:mb-0 print:text-[12px]"
                >
                  Adresse d’arrivée
                </label>
                <input
                  id={`arr-${step.id}`}
                  type="text"
                  value={step.arrivalAddress}
                  placeholder="Ex. Saint-Malo"
                  onChange={(e) => onUpdate(step.id, { arrivalAddress: e.target.value })}
                  onBlur={() => void handleCalculateRoute(false)}
                  className="print:hidden min-h-[46px] w-full rounded-xl border-2 border-border-warm bg-white px-3 py-2 font-bold text-ink focus:border-forest focus:outline-none"
                />
                <div className="hidden print:block text-[15px] font-extrabold leading-tight text-ink break-words print:line-clamp-2">
                  {step.arrivalAddress || '—'}
                </div>
              </div>
            </div>

            {/* Outils de trajet (écran uniquement) */}
            <div className="print:hidden mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border-warm/80 pt-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCalculateRoute(true)}
                  disabled={routing}
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-forest px-3.5 py-1.5 text-sm font-bold text-white transition hover:bg-forest-dark disabled:opacity-60"
                >
                  {routing ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Route className="h-4 w-4" />
                  )}
                  <span>{routing ? 'Calcul…' : 'Calculer le trajet'}</span>
                </button>

                <input
                  ref={gpxInputRef}
                  type="file"
                  accept=".gpx,application/gpx+xml,text/xml"
                  className="hidden"
                  onChange={(e) => void handleGpxImport(e.target.files?.[0])}
                />
                <button
                  type="button"
                  onClick={() => gpxInputRef.current?.click()}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border-2 border-border-warm bg-white px-3 py-1.5 text-sm font-bold text-ink transition hover:bg-sand"
                >
                  <FileUp className="h-4 w-4" />
                  <span>Importer .gpx</span>
                </button>

                {onOpenGoogleImport && (
                  <button
                    type="button"
                    onClick={onOpenGoogleImport}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border-2 border-terra bg-white px-3 py-1.5 text-sm font-bold text-terra transition hover:bg-terra/10"
                  >
                    <MapIcon className="h-4 w-4" />
                    <span>Google Maps</span>
                  </button>
                )}
              </div>

              <span className="text-xs font-semibold text-ink-muted">
                {findingCities
                  ? 'Recherche des villes traversées…'
                  : SOURCE_LABELS[step.routeSource]}
              </span>
            </div>

            {routeMessage && (
              <p
                className={`print:hidden mt-2 rounded-lg px-3 py-2 text-sm font-semibold ${
                  routeMessage.type === 'error'
                    ? 'border border-red-200 bg-red-50 text-red-700'
                    : 'border border-forest/20 bg-forest/10 text-forest-dark'
                }`}
              >
                {routeMessage.text}
              </p>
            )}
          </div>

          {/* Centré sous départ / arrivée : Distance */}
          <div className="flex flex-col items-center justify-center text-center">
            <label
              htmlFor={`dist-${step.id}`}
              className="mb-1 text-xs font-bold uppercase tracking-wide text-ink-muted"
            >
              Distance
            </label>
            <div className="print:hidden inline-flex items-center gap-2 rounded-xl border-2 border-border-warm bg-cream px-3 py-1">
              <input
                id={`dist-${step.id}`}
                type="number"
                inputMode="numeric"
                min={0}
                value={step.distanceKm ?? ''}
                placeholder="—"
                onChange={(e) => {
                  const val = e.target.value;
                  onUpdate(step.id, {
                    distanceKm: val === '' ? null : Math.max(0, Math.round(Number(val))),
                  });
                }}
                className="w-24 bg-transparent text-center text-xl font-extrabold text-ink focus:outline-none"
              />
              <span className="font-bold text-ink-muted">km</span>
            </div>
            <div className="hidden print:inline-block rounded-full border border-[#9E9689] bg-cream px-3.5 py-0.5 text-[17px] font-extrabold text-ink">
              {step.distanceKm !== null ? `${step.distanceKm} km` : '— km'}
            </div>
          </div>

          {/* Carte interactive à l'écran + carte OpenStreetMap statique parfaitement cadrée à l'impression */}
          <RouteMap step={step} />
          <StaticPrintMap step={step} />

          {/* Villes traversées (petite légende lisible si présentes) */}
          {step.viaCities.length > 0 && (
            <p className="text-center text-sm text-ink-muted print:text-xs print:leading-tight">
              <span className="font-bold text-ink">Via :</span>{' '}
              {step.viaCities.map((c) => c.name).join(' • ')}
            </p>
          )}

          {/* Photo du jour */}
          <PhotoPicker
            photoDataUrl={step.photoDataUrl}
            onChange={(photoDataUrl) => onUpdate(step.id, { photoDataUrl })}
          />
        </div>

        {/* COLONNE DROITE : Durée en haut, puis grand encadré Texte / description */}
        <div className="flex flex-col gap-4 min-w-0 print:min-h-0 print:overflow-hidden print:gap-2">
          {/* Durée */}
          <div className="rounded-xl border-2 border-border-warm bg-cream/60 p-3 text-center print:border print:border-[#9E9689] print:bg-white print:p-1.5">
            <div className="mb-1 inline-flex items-center justify-center gap-1.5 text-xs font-bold uppercase tracking-wide text-ink-muted print:mb-0 print:text-[12px]">
              <Clock className="h-4 w-4 print:hidden" />
              <span>Durée</span>
            </div>

            <div className="print:hidden flex items-center justify-center gap-2">
              <input
                type="number"
                inputMode="numeric"
                min={0}
                aria-label="Heures de trajet"
                value={hours}
                placeholder="0"
                onChange={(e) => handleDurationChange(e.target.value, String(minutes))}
                className="min-h-[46px] w-20 rounded-xl border-2 border-border-warm bg-white px-2 text-center text-lg font-extrabold text-ink focus:border-forest focus:outline-none"
              />
              <span className="font-bold text-ink-muted">h</span>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                max={59}
                aria-label="Minutes de trajet"
                value={minutes}
                placeholder="00"
                onChange={(e) => handleDurationChange(String(hours), e.target.value)}
                className="min-h-[46px] w-20 rounded-xl border-2 border-border-warm bg-white px-2 text-center text-lg font-extrabold text-ink focus:border-forest focus:outline-none"
              />
              <span className="font-bold text-ink-muted">min</span>
            </div>

            <div className="hidden print:block text-[17px] font-extrabold text-ink">
              {formatDurationFr(step.durationMinutes) || '—'}
            </div>
          </div>

          {/* Texte / description longeant la carte et la photo */}
          <div className="flex flex-1 flex-col min-h-0">
            <label
              htmlFor={`desc-${step.id}`}
              className="mb-1.5 block text-sm font-bold uppercase tracking-wide text-ink-muted print:mb-1 print:text-[12px]"
            >
              Récit de la journée
            </label>
            <textarea
              id={`desc-${step.id}`}
              value={step.description}
              onChange={(e) => onUpdate(step.id, { description: e.target.value })}
              placeholder="Racontez ici votre journée : les paysages, la route, vos découvertes, l’aire de camping-car, vos souvenirs…"
              className="print:hidden min-h-[260px] flex-1 w-full resize-y rounded-xl border-2 border-border-warm bg-cream/35 p-4 text-base leading-relaxed text-ink focus:border-forest focus:bg-white focus:outline-none"
            />
            <div
              className="hidden print:block print-description-box flex-1 whitespace-pre-wrap text-ink"
              style={{ fontSize: getPrintDescriptionFontSize(step.description) }}
            >
              {step.description.trim() || ' '}
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}
