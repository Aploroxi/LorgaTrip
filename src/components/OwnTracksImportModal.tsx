import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Download,
  HelpCircle,
  Loader2,
  MapPin,
  RefreshCw,
  Satellite,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {
  deleteOwnTracksDay,
  downloadOwnTracksConfigFile,
  fetchMyOwnTracksConfig,
  fetchOwnTracksDays,
  type OwnTracksConfig,
} from '../api/client';
import type { ParsedGoogleDay, TripStep } from '../types';
import { formatDateFr, formatDurationFr } from '../utils/format';
import { ConfirmDialog } from './ConfirmDialog';

interface OwnTracksImportModalProps {
  open: boolean;
  displayName: string;
  existingSteps: TripStep[];
  onClose: () => void;
  onApplyDays: (days: ParsedGoogleDay[]) => Promise<void>;
  onNotify: (message: string) => void;
}

function isStepAlreadyImported(step: TripStep): boolean {
  return (
    step.routeSource === 'owntracks' ||
    step.routeSource === 'google-maps' ||
    step.routePoints.length >= 2
  );
}

export function OwnTracksImportModal({
  open,
  displayName,
  existingSteps,
  onClose,
  onApplyDays,
  onNotify,
}: OwnTracksImportModalProps) {
  const [loading, setLoading] = useState(false);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [days, setDays] = useState<ParsedGoogleDay[]>([]);
  const [totalPoints, setTotalPoints] = useState(0);
  const [config, setConfig] = useState<OwnTracksConfig | null>(null);
  const [showShortDays, setShowShortDays] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [selectedDates, setSelectedDates] = useState<Set<string>>(new Set());
  const [dayToDelete, setDayToDelete] = useState<ParsedGoogleDay | null>(null);
  const [deletingDay, setDeletingDay] = useState(false);

  const existingByDate = useMemo(() => {
    const map = new Map<string, TripStep>();
    for (const s of existingSteps) {
      map.set(s.date, s);
    }
    return map;
  }, [existingSteps]);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [daysRes, cfg] = await Promise.all([
        fetchOwnTracksDays(),
        fetchMyOwnTracksConfig(),
      ]);
      setDays(daysRes.days);
      setTotalPoints(daysRes.totalPoints);
      setConfig(cfg);
      // Tuto ouvert uniquement s'il n'y a encore aucun trajet reçu
      setShowGuide(daysRes.days.length === 0);

      // Ne pré-coche QUE les journées qui correspondent à une étape vierge (jamais celles déjà importées)
      const autoMatches = daysRes.days
        .filter((d) => {
          const existing = existingByDate.get(d.date);
          return existing !== undefined && !isStepAlreadyImported(existing);
        })
        .map((d) => d.date);
      setSelectedDates(new Set(autoMatches));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de récupérer les trajets automatiques.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) {
      void loadData();
    }
  }, [open]);

  const visibleDays = useMemo(
    () => (showShortDays ? days : days.filter((d) => d.distanceKm >= 1)),
    [days, showShortDays]
  );

  const pendingMatchCount = useMemo(
    () =>
      days.filter((d) => {
        const existing = existingByDate.get(d.date);
        return existing !== undefined && !isStepAlreadyImported(existing);
      }).length,
    [days, existingByDate]
  );

  if (!open) return null;

  const toggleDate = (date: string) => {
    setSelectedDates((prev) => {
      const next = new Set(prev);
      if (next.has(date)) next.delete(date);
      else next.add(date);
      return next;
    });
  };

  const selectPendingMatches = () => {
    setSelectedDates(
      new Set(
        days
          .filter((d) => {
            const existing = existingByDate.get(d.date);
            return existing !== undefined && !isStepAlreadyImported(existing);
          })
          .map((d) => d.date)
      )
    );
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

  const handleCopyUrl = async () => {
    if (!config) return;
    try {
      await navigator.clipboard.writeText(config.url);
      onNotify('URL OwnTracks copiée !');
    } catch {
      setError('Impossible de copier automatiquement.');
    }
  };

  const handleConfirmDeleteDay = async () => {
    if (!dayToDelete) return;
    setDeletingDay(true);
    setError(null);
    try {
      const deletedCount = await deleteOwnTracksDay(dayToDelete.date);
      setDays((prev) => prev.filter((d) => d.date !== dayToDelete.date));
      setTotalPoints((prev) => Math.max(0, prev - deletedCount));
      setSelectedDates((prev) => {
        const next = new Set(prev);
        next.delete(dayToDelete.date);
        return next;
      });
      onNotify(`Journée du ${formatDateFr(dayToDelete.date)} supprimée (${deletedCount} point${deletedCount > 1 ? 's' : ''}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de supprimer cette journée.');
    } finally {
      setDeletingDay(false);
      setDayToDelete(null);
    }
  };

  return (
    <div
      className="print:hidden fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="owntracks-modal-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border-2 border-border-warm bg-white shadow-2xl">
        {/* En-tête */}
        <div className="flex items-start justify-between gap-3 border-b border-border-warm bg-cream px-5 py-4">
          <div>
            <h2
              id="owntracks-modal-title"
              className="flex items-center gap-2 text-xl font-extrabold text-ink sm:text-2xl"
            >
              <Satellite className="h-6 w-6 text-forest" />
              <span>Trajets automatiques (OwnTracks)</span>
            </h2>
            <p className="mt-1 text-sm text-ink-muted">
              Sélectionnez les journées enregistrées automatiquement par votre iPhone.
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

        {/* Contenu défilant : Boutons & journées EN HAUT, tuto EN DESSOUS */}
        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {error && (
            <div className="rounded-xl border-2 border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
              {error}
            </div>
          )}

          {/* Barre d'actions rapide en haut */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void loadData()}
                disabled={loading}
                className="inline-flex min-h-[46px] items-center gap-2 rounded-xl border-2 border-forest bg-white px-4 py-2 text-sm font-bold text-forest hover:bg-cream disabled:opacity-50"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
                <span>Actualiser</span>
              </button>

              {pendingMatchCount > 0 && (
                <button
                  type="button"
                  onClick={selectPendingMatches}
                  className="inline-flex min-h-[46px] items-center rounded-xl border-2 border-forest bg-forest/5 px-3.5 py-2 text-sm font-bold text-forest hover:bg-forest/15"
                >
                  Associer aux {pendingMatchCount} date{pendingMatchCount > 1 ? 's' : ''} du trip
                </button>
              )}
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-semibold text-ink-muted">
              <input
                type="checkbox"
                checked={showShortDays}
                onChange={(e) => setShowShortDays(e.target.checked)}
                className="h-5 w-5 accent-forest"
              />
              <span>Afficher aussi &lt; 1 km</span>
            </label>
          </div>

          {/* Liste des journées reçues */}
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-8 font-semibold text-forest">
              <Loader2 className="h-5 w-5 animate-spin" />
              <span>Recherche des trajets enregistrés…</span>
            </div>
          ) : days.length === 0 ? (
            <div className="rounded-2xl border-2 border-dashed border-border-warm bg-cream/40 p-6 text-center">
              <p className="text-lg font-extrabold text-ink">Aucun trajet automatique reçu pour le moment</p>
              <p className="mt-1 text-sm text-ink-muted">
                Dès qu’OwnTracks est configuré sur l’iPhone ({totalPoints} point GPS reçu), vos journées apparaîtront ici automatiquement.
              </p>
            </div>
          ) : (
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-lg font-extrabold text-ink">
                  {days.length} journée{days.length > 1 ? 's' : ''} ({totalPoints} pts GPS)
                </h3>
              </div>

              <p className="flex items-center gap-1.5 text-xs font-semibold text-forest">
                <ShieldCheck className="h-4 w-4 shrink-0" />
                <span>
                  Les journées déjà importées sont décochées par défaut pour protéger vos modifications manuelles (adresses précises, récit, photo).
                </span>
              </p>

              <div className="max-h-[320px] space-y-2 overflow-y-auto pr-1">
                {visibleDays.length === 0 ? (
                  <p className="rounded-xl border border-border-warm bg-cream p-4 text-center text-ink-muted">
                    Aucun trajet d’au moins 1 km. Cochez « Afficher aussi &lt; 1 km » pour tout voir.
                  </p>
                ) : (
                  visibleDays.map((day) => {
                    const checked = selectedDates.has(day.date);
                    const existingStep = existingByDate.get(day.date);
                    const alreadyImported = existingStep ? isStepAlreadyImported(existingStep) : false;
                    const pendingMatch = Boolean(existingStep && !alreadyImported);

                    return (
                      <div
                        key={day.date}
                        className={`flex items-center justify-between gap-2 rounded-xl border-2 p-3 transition ${
                          checked
                            ? 'border-forest bg-forest/5'
                            : 'border-border-warm bg-white hover:bg-cream/50'
                        }`}
                      >
                        <label className="flex min-w-0 flex-1 cursor-pointer items-center justify-between gap-3">
                          <div className="flex min-w-0 items-center gap-3">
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

                          {alreadyImported ? (
                            <span className="shrink-0 rounded-full bg-sand px-3 py-1 text-xs font-bold text-ink-muted">
                              Déjà importée
                            </span>
                          ) : pendingMatch ? (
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

                        <button
                          type="button"
                          onClick={() => setDayToDelete(day)}
                          disabled={deletingDay}
                          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-red-200 bg-white text-red-600 transition hover:bg-red-50 disabled:opacity-50"
                          title={`Supprimer les points GPS du ${formatDateFr(day.date)}`}
                          aria-label={`Supprimer la journée du ${formatDateFr(day.date)}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </section>
          )}

          {/* Section Configuration / Tuto EN DESSOUS (repliable) */}
          <section className="rounded-2xl border-2 border-border-warm bg-cream/60 p-4">
            <button
              type="button"
              onClick={() => setShowGuide((v) => !v)}
              className="flex w-full items-center justify-between gap-2 text-left font-extrabold text-ink"
            >
              <span className="inline-flex items-center gap-2">
                <HelpCircle className="h-5 w-5 text-forest" />
                <span>Configuration OwnTracks (1 seule fois)</span>
              </span>
              <span className="text-sm font-bold text-forest underline">
                {showGuide ? 'Masquer' : 'Afficher'}
              </span>
            </button>

            {showGuide && (
              <div className="mt-3 space-y-4">
                <ol className="list-decimal space-y-1.5 pl-5 text-sm text-ink-muted">
                  <li>
                    <strong className="text-ink">Réglages iPhone → OwnTracks</strong> : mettez <strong className="text-ink">Position → Toujours</strong> avec <strong className="text-ink">Position exacte</strong> activée, et activez <strong className="text-ink">Actualiser en arrière-plan</strong>.
                  </li>
                  <li>
                    <strong className="text-ink">Méthode rapide (fichier .otrc haute précision)</strong> : dans OwnTracks (<strong className="text-ink">ⓘ → Settings</strong>), activez <em>Allow external configuration</em> puis ouvrez le fichier <strong className="text-ink">Config (.otrc)</strong> ci-dessous. Il règle tout seul le mode <strong className="text-ink">Move (||&gt;)</strong>, 1 point tous les <strong className="text-ink">15 m / 10 s</strong>.
                  </li>
                  <li>
                    <strong className="text-ink">Ou manuellement par URL</strong> : cliquez <strong className="text-ink">Copier l’URL</strong>, passez <strong className="text-ink">Mode</strong> sur <strong className="text-ink">HTTP</strong>, collez l’URL, activez l’icône <strong className="text-ink">Move (||&gt;)</strong> en haut à droite sur la carte, et réglez <em>locatorDisplacement</em> = <strong className="text-ink">15</strong> et <em>locatorInterval</em> = <strong className="text-ink">10</strong>. Ne fermez pas OwnTracks en la balayant vers le haut.
                  </li>
                </ol>

                <div className="flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    disabled={!config}
                    onClick={() => {
                      if (!config) return;
                      downloadOwnTracksConfigFile(config, displayName);
                      onNotify('Fichier .otrc haute précision téléchargé ! Activez "Allow external configuration" dans OwnTracks avant de l’ouvrir.');
                    }}
                    className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-forest px-4 py-2 text-sm font-bold text-white shadow-xs transition hover:bg-forest-dark disabled:opacity-50"
                  >
                    <Download className="h-4 w-4" />
                    <span>Config (.otrc)</span>
                  </button>

                  <button
                    type="button"
                    disabled={!config}
                    onClick={() => void handleCopyUrl()}
                    className="inline-flex min-h-[46px] items-center gap-2 rounded-xl border-2 border-border-warm bg-white px-4 py-2 text-sm font-bold text-ink hover:bg-sand disabled:opacity-50"
                  >
                    <Copy className="h-4 w-4" />
                    <span>Copier l’URL</span>
                  </button>
                </div>
              </div>
            )}
          </section>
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

      <ConfirmDialog
        open={Boolean(dayToDelete)}
        title="Supprimer cette journée GPS ?"
        message={`Les points GPS enregistrés par OwnTracks le ${dayToDelete ? formatDateFr(dayToDelete.date) : ''} seront supprimés du serveur. Les étapes déjà présentes dans votre carnet ne seront pas modifiées.`}
        confirmLabel="Oui, supprimer"
        danger
        onConfirm={() => void handleConfirmDeleteDay()}
        onCancel={() => setDayToDelete(null)}
      />
    </div>
  );
}
