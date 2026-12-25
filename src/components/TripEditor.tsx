import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Download,
  Map as MapIcon,
  Plus,
  Printer,
  Satellite,
} from 'lucide-react';
import type { ParsedGoogleDay, Trip, TripStep } from '../types';
import { exportSingleTrip } from '../utils/exportImport';
import {
  createEmptyStep,
  createId,
  formatDurationFr,
  formatShortDateFr,
  getNextDayIsoDate,
  getTripStats,
} from '../utils/format';
import { fetchViaCities, reverseGeocodeCity } from '../utils/routing';
import { ConfirmDialog } from './ConfirmDialog';
import { GoogleMapsImportModal } from './GoogleMapsImportModal';
import { OwnTracksImportModal } from './OwnTracksImportModal';
import { StepCard } from './StepCard';

interface TripEditorProps {
  trip: Trip;
  displayName: string;
  saveStatus: 'saved' | 'saving' | 'error';
  onChangeTrip: (updated: Trip) => void;
  onNotify: (message: string) => void;
}

export function TripEditor({
  trip,
  displayName,
  saveStatus,
  onChangeTrip,
  onNotify,
}: TripEditorProps) {
  const [googleModalOpen, setGoogleModalOpen] = useState(false);
  const [ownTracksModalOpen, setOwnTracksModalOpen] = useState(false);
  const [stepToDelete, setStepToDelete] = useState<TripStep | null>(null);
  const titleRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const el = titleRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [trip.title]);

  const stats = getTripStats(trip);

  const updateTrip = (patch: Partial<Trip>) => {
    onChangeTrip({
      ...trip,
      ...patch,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleUpdateStep = (stepId: string, patch: Partial<TripStep>) => {
    onChangeTrip({
      ...trip,
      updatedAt: new Date().toISOString(),
      steps: trip.steps.map((s) => (s.id === stepId ? { ...s, ...patch } : s)),
    });
  };

  const handleAddStep = () => {
    const lastDate = trip.steps[trip.steps.length - 1]?.date;
    const nextDate = lastDate ? getNextDayIsoDate(lastDate) : undefined;
    const newStep = createEmptyStep(nextDate);
    updateTrip({ steps: [...trip.steps, newStep] });
  };

  const handleMoveStep = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= trip.steps.length) return;
    const next = [...trip.steps];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    updateTrip({ steps: next });
  };

  const handleConfirmDeleteStep = () => {
    if (!stepToDelete) return;
    updateTrip({ steps: trip.steps.filter((s) => s.id !== stepToDelete.id) });
    setStepToDelete(null);
    onNotify('Étape supprimée.');
  };

  const handleApplyGoogleDays = async (chosenDays: ParsedGoogleDay[]) => {
    const nextSteps = [...trip.steps];
    const enrichedTargets: Array<{ stepId: string; day: ParsedGoogleDay; needStart: boolean; needEnd: boolean }> = [];

    // Trie chronologiquement pour créer les nouvelles étapes dans l'ordre du voyage
    const sorted = [...chosenDays].sort((a, b) => a.date.localeCompare(b.date));

    for (const day of sorted) {
      const existingIndex = nextSteps.findIndex((s) => s.date === day.date);
      if (existingIndex >= 0) {
        const cur = nextSteps[existingIndex];
        const updatedStep: TripStep = {
          ...cur,
          routePoints: day.points,
          routeSegments: day.segments,
          departureCoords: day.startPoint,
          arrivalCoords: day.endPoint,
          distanceKm: day.distanceKm,
          durationMinutes: day.durationMinutes > 0 ? day.durationMinutes : cur.durationMinutes,
          departureCity: cur.departureCity.trim() ? cur.departureCity : day.startPlaceName || '',
          arrivalAddress: cur.arrivalAddress.trim() ? cur.arrivalAddress : day.endPlaceName || '',
          routeSource: 'google-maps',
          viaCities: [],
        };
        nextSteps[existingIndex] = updatedStep;
        enrichedTargets.push({
          stepId: updatedStep.id,
          day,
          needStart: !updatedStep.departureCity.trim(),
          needEnd: !updatedStep.arrivalAddress.trim(),
        });
      } else {
        const newStep: TripStep = {
          id: createId(),
          date: day.date,
          departureCity: day.startPlaceName || '',
          arrivalAddress: day.endPlaceName || '',
          departureCoords: day.startPoint,
          arrivalCoords: day.endPoint,
          distanceKm: day.distanceKm,
          durationMinutes: day.durationMinutes > 0 ? day.durationMinutes : null,
          routePoints: day.points,
          routeSegments: day.segments,
          viaCities: [],
          routeSource: 'google-maps',
          photoDataUrl: null,
          description: '',
        };
        nextSteps.push(newStep);
        enrichedTargets.push({
          stepId: newStep.id,
          day,
          needStart: !newStep.departureCity.trim(),
          needEnd: !newStep.arrivalAddress.trim(),
        });
      }
    }

    nextSteps.sort((a, b) => a.date.localeCompare(b.date));
    onChangeTrip({
      ...trip,
      updatedAt: new Date().toISOString(),
      steps: nextSteps,
    });
    onNotify(
      `${chosenDays.length} journée${chosenDays.length > 1 ? 's' : ''} Google Maps appliquée${chosenDays.length > 1 ? 's' : ''}.`
    );

    // Enrichissement doux en arrière-plan (villes de départ/arrivée et villes traversées)
    let workingSteps = nextSteps;
    for (const target of enrichedTargets.slice(0, 6)) {
      const startName = target.needStart ? await reverseGeocodeCity(target.day.startPoint) : null;
      const endName = target.needEnd ? await reverseGeocodeCity(target.day.endPoint) : null;
      const current = workingSteps.find((s) => s.id === target.stepId);
      if (!current) continue;

      const cities = await fetchViaCities(target.day.points, [
        startName ?? current.departureCity,
        endName ?? current.arrivalAddress,
      ]);

      if (startName || endName || cities.length > 0) {
        workingSteps = workingSteps.map((s) =>
          s.id === target.stepId
            ? {
                ...s,
                ...(startName ? { departureCity: startName } : {}),
                ...(endName ? { arrivalAddress: endName } : {}),
                ...(cities.length > 0 ? { viaCities: cities } : {}),
              }
            : s
        );
        onChangeTrip({
          ...trip,
          updatedAt: new Date().toISOString(),
          steps: workingSteps,
        });
      }
    }
  };

  const dateRangeLabel =
    stats.startDate && stats.endDate
      ? stats.startDate === stats.endDate
        ? formatShortDateFr(stats.startDate)
        : `Du ${formatShortDateFr(stats.startDate)} au ${formatShortDateFr(stats.endDate)}`
      : '';

  // Regroupe les étapes par paires pour une pagination A4 paysage identique sur iPhone et PC
  const stepPages: Array<Array<{ step: TripStep; index: number }>> = [];
  for (let i = 0; i < trip.steps.length; i += 2) {
    const pair = [{ step: trip.steps[i], index: i }];
    if (i + 1 < trip.steps.length) {
      pair.push({ step: trip.steps[i + 1], index: i + 1 });
    }
    stepPages.push(pair);
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-5 pb-16 sm:px-6 print:max-w-none print:p-0 print:py-0 print:pb-0">
      {/* Barre d'actions claire (masquée à l'impression) */}
      <div className="print:hidden mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-border-warm bg-white p-3.5 shadow-xs">
        <div
          className={`inline-flex items-center gap-2 text-sm font-bold ${
            saveStatus === 'error' ? 'text-red-700' : 'text-forest'
          }`}
        >
          {saveStatus === 'error' ? (
            <AlertCircle className="h-5 w-5" />
          ) : (
            <Check className="h-5 w-5" />
          )}
          <span>
            {saveStatus === 'saving'
              ? 'Enregistrement…'
              : saveStatus === 'error'
                ? 'Erreur de synchronisation'
                : 'Synchronisé sur vos appareils'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setOwnTracksModalOpen(true)}
            className="inline-flex min-h-[48px] items-center gap-2 rounded-xl border-2 border-forest bg-forest/5 px-4 py-2 font-bold text-forest transition hover:bg-forest/15"
          >
            <Satellite className="h-5 w-5" />
            <span>Trajets auto (GPS)</span>
          </button>

          <button
            type="button"
            onClick={() => setGoogleModalOpen(true)}
            className="inline-flex min-h-[48px] items-center gap-2 rounded-xl border-2 border-forest bg-white px-4 py-2 font-bold text-forest transition hover:bg-cream"
          >
            <MapIcon className="h-5 w-5" />
            <span>Importer mes trajets Google Maps</span>
          </button>

          <button
            type="button"
            onClick={() => {
              exportSingleTrip(trip);
              onNotify('Fichier du voyage téléchargé.');
            }}
            className="inline-flex min-h-[48px] items-center gap-2 rounded-xl border-2 border-border-warm bg-cream px-4 py-2 font-bold text-ink transition hover:bg-sand"
          >
            <Download className="h-5 w-5" />
            <span>Exporter ce trip</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-terra px-5 py-2 font-bold text-white shadow-xs transition hover:bg-terra-dark"
          >
            <Printer className="h-5 w-5" />
            <span>Imprimer / Enregistrer en PDF</span>
          </button>
        </div>
      </div>

      {/* En-tête de garde (masqué dans le flux écran, rendu dans la 1re page d'impression ci-dessous) */}
      {/* Grand champ éditable "Titre du Trip" (écran) */}
      <section className="print:hidden mb-6 rounded-2xl border-2 border-border-warm bg-white p-5 shadow-xs">
        <label
          htmlFor="trip-title-input"
          className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-forest"
        >
          Titre du Trip
        </label>
        <textarea
          ref={titleRef}
          id="trip-title-input"
          rows={1}
          value={trip.title}
          onChange={(e) => updateTrip({ title: e.target.value })}
          placeholder="Ex. Été en Bretagne en camping-car"
          className="min-h-[56px] w-full resize-none overflow-hidden rounded-xl border-2 border-border-warm bg-cream/60 px-4 py-2.5 text-2xl leading-tight font-extrabold text-ink focus:border-forest focus:bg-white focus:outline-none sm:text-3xl"
        />

        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-base font-semibold text-ink-muted">
          {dateRangeLabel && <span>{dateRangeLabel}</span>}
          <span>
            {stats.stepCount} étape{stats.stepCount > 1 ? 's' : ''}
          </span>
          <span>{stats.totalKm} km au total</span>
          {stats.totalMinutes > 0 && (
            <span>{formatDurationFr(stats.totalMinutes)} de route</span>
          )}
        </div>
      </section>

      {/* Liste des étapes groupées par paires de 2 pour l'impression A4 paysage */}
      <div className="space-y-6 print:space-y-0">
        {stepPages.map((pair, pageIdx) => (
          <div
            key={`page-${pageIdx}`}
            className={`print-page ${pageIdx === 0 ? 'print-page-first' : ''} contents`}
          >
            {pageIdx === 0 && (
              <div className="hidden print:block print-cover">
                <div>
                  <span className="text-xs font-bold uppercase tracking-[0.14em] text-forest">
                    LorgaTrip — Journal de bord
                  </span>
                  <h1 className="text-[22px] font-extrabold leading-tight text-ink">
                    {trip.title || 'Mon voyage'}
                  </h1>
                </div>
                <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-0.5 text-[15px] font-bold text-ink">
                  {dateRangeLabel && <span className="text-ink-muted">{dateRangeLabel}</span>}
                  <span>
                    {stats.stepCount} étape{stats.stepCount > 1 ? 's' : ''}
                  </span>
                  <span>{stats.totalKm} km</span>
                  {stats.totalMinutes > 0 && (
                    <span>{formatDurationFr(stats.totalMinutes)}</span>
                  )}
                </div>
              </div>
            )}

            <div className="steps-print-grid space-y-6 print:space-y-0">
              {pair.map(({ step, index }) => (
                <StepCard
                  key={step.id}
                  step={step}
                  index={index}
                  totalSteps={trip.steps.length}
                  onUpdate={handleUpdateStep}
                  onMoveUp={() => handleMoveStep(index, -1)}
                  onMoveDown={() => handleMoveStep(index, 1)}
                  onDelete={() => setStepToDelete(step)}
                  onOpenGoogleImport={() => setGoogleModalOpen(true)}
                />
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* Bouton Ajouter une étape */}
      <div className="print:hidden mt-8 flex justify-center">
        <button
          type="button"
          onClick={handleAddStep}
          className="inline-flex min-h-[56px] items-center justify-center gap-2.5 rounded-2xl bg-forest px-8 py-3.5 text-lg font-bold text-white shadow-sm transition hover:bg-forest-dark active:scale-[0.98]"
        >
          <Plus className="h-6 w-6" />
          <span>Ajouter une étape</span>
        </button>
      </div>

      <GoogleMapsImportModal
        open={googleModalOpen}
        existingSteps={trip.steps}
        onClose={() => setGoogleModalOpen(false)}
        onApplyDays={handleApplyGoogleDays}
      />

      <OwnTracksImportModal
        open={ownTracksModalOpen}
        displayName={displayName}
        existingSteps={trip.steps}
        onClose={() => setOwnTracksModalOpen(false)}
        onApplyDays={handleApplyGoogleDays}
        onNotify={onNotify}
      />

      <ConfirmDialog
        open={Boolean(stepToDelete)}
        title="Supprimer cette étape ?"
        message="Cette journée, son tracé, sa photo et son texte seront retirés du voyage."
        confirmLabel="Oui, supprimer l’étape"
        danger
        onConfirm={handleConfirmDeleteStep}
        onCancel={() => setStepToDelete(null)}
      />
    </div>
  );
}
