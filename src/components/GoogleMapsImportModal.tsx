import { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  FileJson,
  HelpCircle,
  Loader2,
  MapPin,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { ParsedGoogleDay, TripStep } from '../types';
import { formatDateFr, formatDurationFr } from '../utils/format';
import { parseGoogleMapsHistory } from '../utils/googleMapsParser';

interface GoogleMapsImportModalProps {
  open: boolean;
  existingSteps: TripStep[];
  onClose: () => void;
  onApplyDays: (days: ParsedGoogleDay[]) => Promise<void>;
}

const GUIDE_STEPS = [
  {
    number: '1',
    title: 'Ouvrez les Réglages de votre iPhone',
    detail: 'Descendez jusqu’à « Apps » (ou directement dans la liste) puis touchez « Google Maps » — ou ouvrez l’appli Google Maps et touchez votre photo en haut à droite.',
  },
  {
    number: '2',
    title: 'Allez dans « Vos trajets »',
    detail: 'Dans Google Maps, touchez « Vos trajets », puis les trois petits points (⋯) en haut à droite, puis « Paramètres de localisation et de confidentialité ».',
  },
  {
    number: '3',
    title: 'Exportez vos données',
    detail: 'Touchez « Exporter les données de Vos trajets » et choisissez « Enregistrer dans Fichiers » (le fichier s’appelle location-history.json).',
  },
  {
    number: '4',
    title: 'Sélectionnez ce fichier ici',
    detail: 'Revenez sur LorgaTrip et touchez le bouton vert ci-dessous pour choisir location-history.json.',
  },
];

export function GoogleMapsImportModal({
  open,
  existingSteps,
  onClose,
  onApplyDays,
}: GoogleMapsImportModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [showGuide, setShowGuide] = useState(true);
  const [parsing, setParsing] = useState(false);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [days, setDays] = useState<ParsedGoogleDay[]>([]);
  const [showShortDays, setShowShortDays] = useState(false);
  const [selectedDates, setSelectedDates] = useState<Set<string>>(new Set());

  const existingDateSet = useMemo(
    () => new Set(existingSteps.map((s) => s.date)),
    [existingSteps]
  );

  const visibleDays = useMemo(
    () => (showShortDays ? days : days.filter((d) => d.distanceKm >= 1)),
    [days, showShortDays]
  );

  const matchingCount = useMemo(
    () => days.filter((d) => existingDateSet.has(d.date)).length,
    [days, existingDateSet]
  );

  if (!open) return null;

  const handleFileChange = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setParsing(true);
    setFileName(file.name);
    try {
      const text = await file.text();
      const json: unknown = JSON.parse(text);
      const parsed = parseGoogleMapsHistory(json);
      if (parsed.length === 0) {
        setError(
          'Aucun trajet n’a été trouvé dans ce fichier. Vérifiez qu’il s’agit bien de votre export location-history.json.'
        );
        setDays([]);
        setSelectedDates(new Set());
        return;
      }
      setDays(parsed);
      setShowGuide(false);
      // Pré-sélectionne automatiquement les dates qui correspondent aux étapes déjà créées
      const autoMatches = parsed
        .filter((d) => existingDateSet.has(d.date))
        .map((d) => d.date);
      setSelectedDates(new Set(autoMatches));
    } catch {
      setError('Impossible de lire ce fichier. Vérifiez qu’il s’agit d’un fichier JSON valide exporté depuis Google Maps.');
      setDays([]);
      setSelectedDates(new Set());
    } finally {
      setParsing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const toggleDate = (date: string) => {
    setSelectedDates((prev) => {
      const next = new Set(prev);
      if (next.has(date)) next.delete(date);
      else next.add(date);
      return next;
    });
  };

  const selectMatching = () => {
    setSelectedDates(new Set(days.filter((d) => existingDateSet.has(d.date)).map((d) => d.date)));
  };

  const handleApply = async () => {
    const chosen = days.filter((d) => selectedDates.has(d.date));
    if (chosen.length === 0) return;
    setApplying(true);
    try {
      await onApplyDays(chosen);
      onClose();
    } finally {
      setApplying(false);
    }
  };

  return (
    <div
      className="print:hidden fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="gmaps-modal-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border-2 border-border-warm bg-white shadow-2xl">
        {/* En-tête */}
        <div className="flex items-start justify-between gap-3 border-b border-border-warm bg-cream px-5 py-4">
          <div>
            <h2 id="gmaps-modal-title" className="text-xl font-extrabold text-ink sm:text-2xl">
              Importer mes trajets Google Maps
            </h2>
            <p className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-forest">
              <ShieldCheck className="h-4 w-4 shrink-0" />
              <span>Tout est lu directement sur votre appareil : rien n’est envoyé sur Internet.</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-2 border-border-warm bg-white text-ink hover:bg-sand"
            aria-label="Fermer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Contenu défilant */}
        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {/* Guide visuel en 4 étapes */}
          <section className="rounded-2xl border-2 border-border-warm bg-cream/60 p-4">
            <button
              type="button"
              onClick={() => setShowGuide((v) => !v)}
              className="flex w-full items-center justify-between gap-2 text-left font-bold text-ink"
            >
              <span className="inline-flex items-center gap-2">
                <HelpCircle className="h-5 w-5 text-forest" />
                <span>Comment récupérer le fichier sur iPhone (en 4 étapes simples)</span>
              </span>
              <span className="text-sm text-forest underline">
                {showGuide ? 'Masquer' : 'Afficher'}
              </span>
            </button>

            {showGuide && (
              <ol className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {GUIDE_STEPS.map((gs) => (
                  <li
                    key={gs.number}
                    className="flex gap-3 rounded-xl border border-border-warm bg-white p-3.5"
                  >
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-forest font-extrabold text-white">
                      {gs.number}
                    </span>
                    <div>
                      <div className="font-bold text-ink">{gs.title}</div>
                      <p className="mt-0.5 text-sm leading-snug text-ink-muted">{gs.detail}</p>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </section>

          {/* Sélection de fichier */}
          <div className="flex flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-forest/50 bg-forest/5 p-5 text-center">
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => void handleFileChange(e.target.files?.[0])}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={parsing}
              className="inline-flex min-h-[54px] items-center justify-center gap-2.5 rounded-xl bg-forest px-6 py-3 font-bold text-white shadow-sm transition hover:bg-forest-dark disabled:opacity-60"
            >
              {parsing ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                <FileJson className="h-5 w-5" />
              )}
              <span>
                {parsing
                  ? 'Lecture du fichier…'
                  : fileName
                    ? 'Choisir un autre fichier JSON'
                    : 'Choisir le fichier location-history.json'}
              </span>
            </button>
            {fileName && !error && (
              <p className="text-sm font-semibold text-ink-muted">Fichier lu : {fileName}</p>
            )}
            {error && (
              <p className="w-full rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm font-semibold text-red-700">
                {error}
              </p>
            )}
          </div>

          {/* Liste des journées trouvées */}
          {days.length > 0 && (
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-lg font-extrabold text-ink">
                  {days.length} journée{days.length > 1 ? 's' : ''} trouvée{days.length > 1 ? 's' : ''}
                </h3>

                <div className="flex flex-wrap items-center gap-3">
                  {matchingCount > 0 && (
                    <button
                      type="button"
                      onClick={selectMatching}
                      className="rounded-lg border-2 border-forest bg-white px-3 py-1.5 text-sm font-bold text-forest hover:bg-cream"
                    >
                      Associer aux {matchingCount} date{matchingCount > 1 ? 's' : ''} du trip
                    </button>
                  )}

                  <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-semibold text-ink-muted">
                    <input
                      type="checkbox"
                      checked={showShortDays}
                      onChange={(e) => setShowShortDays(e.target.checked)}
                      className="h-5 w-5 accent-forest"
                    />
                    <span>Afficher aussi les petits déplacements (&lt; 1 km)</span>
                  </label>
                </div>
              </div>

              <div className="max-h-[300px] space-y-2 overflow-y-auto pr-1">
                {visibleDays.length === 0 ? (
                  <p className="rounded-xl border border-border-warm bg-cream p-4 text-center text-ink-muted">
                    Aucun trajet d’au moins 1 km. Cochez « Afficher aussi les petits déplacements » pour voir toutes les journées.
                  </p>
                ) : (
                  visibleDays.map((day) => {
                    const checked = selectedDates.has(day.date);
                    const matchesStep = existingDateSet.has(day.date);
                    return (
                      <label
                        key={day.date}
                        className={`flex cursor-pointer items-center justify-between gap-3 rounded-xl border-2 p-3.5 transition ${
                          checked
                            ? 'border-forest bg-forest/5'
                            : 'border-border-warm bg-white hover:bg-cream/50'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleDate(day.date)}
                            className="h-5 w-5 shrink-0 accent-forest"
                          />
                          <div className="min-w-0">
                            <div className="font-bold text-ink">{formatDateFr(day.date)}</div>
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm text-ink-muted">
                              <span>{day.distanceKm} km</span>
                              {day.durationMinutes > 0 && (
                                <span>{formatDurationFr(day.durationMinutes)}</span>
                              )}
                              <span className="inline-flex items-center gap-1">
                                <MapPin className="h-3.5 w-3.5" />
                                {day.points.length} pts GPS
                              </span>
                            </div>
                          </div>
                        </div>

                        {matchesStep ? (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-forest/15 px-3 py-1 text-xs font-bold text-forest-dark">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>Met à jour l’étape</span>
                          </span>
                        ) : (
                          <span className="shrink-0 rounded-full bg-sand px-3 py-1 text-xs font-bold text-ink-muted">
                            Nouvelle étape
                          </span>
                        )}
                      </label>
                    );
                  })
                )}
              </div>
            </section>
          )}
        </div>

        {/* Pied de page */}
        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-border-warm bg-cream px-5 py-4">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[48px] rounded-xl border-2 border-border-warm bg-white px-5 py-2 font-bold text-ink hover:bg-sand"
          >
            Fermer
          </button>
          {days.length > 0 && (
            <button
              type="button"
              onClick={() => void handleApply()}
              disabled={selectedDates.size === 0 || applying}
              className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-terra px-5 py-2 font-bold text-white shadow-sm transition hover:bg-terra-dark disabled:opacity-50"
            >
              {applying && <Loader2 className="h-5 w-5 animate-spin" />}
              <span>
                Appliquer {selectedDates.size} journée{selectedDates.size > 1 ? 's' : ''}
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
