import {
  ArrowDown,
  ArrowUp,
  Calendar,
  Clock,
  Trash2,
} from 'lucide-react';
import type { TripStep } from '../types';
import { formatDateFr, formatDurationFr } from '../utils/format';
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
}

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
}: StepCardProps) {
  const hours =
    step.durationMinutes !== null && !Number.isNaN(step.durationMinutes)
      ? Math.floor(step.durationMinutes / 60)
      : '';
  const minutes =
    step.durationMinutes !== null && !Number.isNaN(step.durationMinutes)
      ? Math.round(step.durationMinutes % 60)
      : '';

  const handleDurationChange = (newHoursRaw: string, newMinutesRaw: string) => {
    if (newHoursRaw === '' && newMinutesRaw === '') {
      onUpdate(step.id, { durationMinutes: null });
      return;
    }
    const h = Math.max(0, Number(newHoursRaw) || 0);
    const m = Math.max(0, Number(newMinutesRaw) || 0);
    onUpdate(step.id, { durationMinutes: h * 60 + m });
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
                  className="print:hidden min-h-[46px] w-full rounded-xl border-2 border-border-warm bg-white px-3 py-2 font-bold text-ink focus:border-forest focus:outline-none"
                />
                <div className="hidden print:block text-[15px] font-extrabold leading-tight text-ink break-words print:line-clamp-2">
                  {step.arrivalAddress || '—'}
                </div>
              </div>
            </div>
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
