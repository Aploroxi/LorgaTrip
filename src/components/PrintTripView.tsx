import { useEffect, useState } from 'react';
import { Loader2, Printer } from 'lucide-react';
import { fetchTripByPrintToken } from '../api/client';
import type { Trip, TripStep } from '../types';
import { formatDurationFr, formatShortDateFr, getTripStats } from '../utils/format';
import { StepCard } from './StepCard';

interface PrintTripViewProps {
  token: string;
}

export function PrintTripView({ token }: PrintTripViewProps) {
  const [trip, setTrip] = useState<Trip | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetchTripByPrintToken(token)
      .then((loaded) => {
        if (!active) return;
        setTrip(loaded);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Lien d’impression invalide ou expiré.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  useEffect(() => {
    if (!trip) return;
    const timer = window.setTimeout(() => {
      window.print();
    }, 900);
    return () => window.clearTimeout(timer);
  }, [trip]);

  if (loading) {
    return (
      <div className="app-shell flex min-h-screen items-center justify-center gap-3 bg-cream text-lg font-semibold text-forest">
        <Loader2 className="h-7 w-7 animate-spin" />
        <span>Préparation du carnet à imprimer…</span>
      </div>
    );
  }

  if (error || !trip) {
    return (
      <div className="app-shell flex min-h-screen items-center justify-center bg-cream px-4">
        <div className="w-full max-w-md rounded-2xl border-2 border-red-200 bg-white p-6 text-center shadow-sm">
          <h1 className="text-xl font-extrabold text-ink">Lien d’impression expiré</h1>
          <p className="mt-2 text-base text-ink-muted">
            {error || 'Veuillez relancer l’impression depuis LorgaTrip.'}
          </p>
        </div>
      </div>
    );
  }

  const stats = getTripStats(trip);
  const dateRangeLabel =
    stats.startDate && stats.endDate
      ? stats.startDate === stats.endDate
        ? formatShortDateFr(stats.startDate)
        : `Du ${formatShortDateFr(stats.startDate)} au ${formatShortDateFr(stats.endDate)}`
      : '';

  const stepPages: Array<Array<{ step: TripStep; index: number }>> = [];
  for (let i = 0; i < trip.steps.length; i += 2) {
    const pair = [{ step: trip.steps[i], index: i }];
    if (i + 1 < trip.steps.length) {
      pair.push({ step: trip.steps[i + 1], index: i + 1 });
    }
    stepPages.push(pair);
  }

  const noop = () => undefined;

  return (
    <div className="app-shell min-h-screen bg-cream text-ink">
      <div className="print:hidden sticky top-0 z-40 border-b border-border-warm bg-white/95 px-4 py-3 shadow-xs backdrop-blur">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3">
          <p className="text-sm font-semibold text-ink-muted">
            Touchez le bouton ci-dessous ou l’icône <strong className="text-ink">Partager → Imprimer</strong>.
          </p>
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

      <div className="mx-auto max-w-5xl px-4 py-5 sm:px-6 print:max-w-none print:p-0 print:py-0 print:pb-0">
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
                    onUpdate={noop}
                    onMoveUp={noop}
                    onMoveDown={noop}
                    onDelete={noop}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
