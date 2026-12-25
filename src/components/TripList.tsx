import { useRef, useState } from 'react';
import {
  BookOpen,
  Calendar,
  Download,
  FolderUp,
  Plus,
  Route,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { CampervanIcon } from './CampervanIcon';
import type { Trip } from '../types';
import { exportAllTrips, exportSingleTrip, parseImportFile } from '../utils/exportImport';
import { formatShortDateFr, getTripStats } from '../utils/format';
import { ConfirmDialog } from './ConfirmDialog';

interface TripListProps {
  trips: Trip[];
  localTripsCount?: number;
  migratingLocal?: boolean;
  onMigrateLocalTrips?: () => void;
  onOpenTrip: (id: string) => void;
  onNewTrip: () => void;
  onLoadSampleTrip: () => void;
  onDeleteTrip: (id: string) => void;
  onImportSingleTrip: (trip: Trip) => Promise<void>;
  onRestoreBackup: (trips: Trip[], mode: 'merge' | 'replace') => Promise<void>;
  onNotify: (message: string) => void;
}

export function TripList({
  trips,
  localTripsCount = 0,
  migratingLocal = false,
  onMigrateLocalTrips,
  onOpenTrip,
  onNewTrip,
  onLoadSampleTrip,
  onDeleteTrip,
  onImportSingleTrip,
  onRestoreBackup,
  onNotify,
}: TripListProps) {
  const singleImportRef = useRef<HTMLInputElement | null>(null);
  const backupImportRef = useRef<HTMLInputElement | null>(null);
  const [tripToDelete, setTripToDelete] = useState<Trip | null>(null);
  const [pendingBackup, setPendingBackup] = useState<Trip[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleImportFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    try {
      const result = await parseImportFile(file);
      if (result.kind === 'single') {
        await onImportSingleTrip(result.trip);
      } else {
        setPendingBackup(result.trips);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible d’importer ce fichier.');
    } finally {
      if (singleImportRef.current) singleImportRef.current.value = '';
      if (backupImportRef.current) backupImportRef.current.value = '';
    }
  };

  return (
    <main className="mx-auto max-w-5xl space-y-8 px-4 py-6 pb-16 sm:px-6">
      {/* Message d'accueil */}
      <section className="rounded-2xl border-2 border-border-warm bg-white p-6 shadow-xs">
        <h1 className="text-2xl font-extrabold text-ink sm:text-3xl">
          Mes carnets de voyage
        </h1>
        <p className="mt-1.5 text-base text-ink-muted">
          Retrouvez ici tous vos trajets, photos et souvenirs en camping-car, synchronisés sur tous vos appareils.
        </p>
      </section>

      {localTripsCount > 0 && onMigrateLocalTrips && (
        <section className="flex flex-col gap-3 rounded-2xl border-2 border-forest bg-forest/5 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-extrabold text-ink">
              Voyages locaux détectés sur cet appareil
            </h2>
            <p className="mt-0.5 text-sm text-ink-muted">
              Nous avons trouvé {localTripsCount} ancien{localTripsCount > 1 ? 's' : ''} voyage{localTripsCount > 1 ? 's' : ''} enregistré{localTripsCount > 1 ? 's' : ''} sur cet appareil.
            </p>
          </div>
          <button
            type="button"
            disabled={migratingLocal}
            onClick={onMigrateLocalTrips}
            className="inline-flex min-h-[50px] shrink-0 items-center justify-center gap-2 rounded-xl bg-forest px-5 py-2.5 font-bold text-white shadow-xs transition hover:bg-forest-dark disabled:opacity-60"
          >
            <FolderUp className="h-5 w-5" />
            <span>
              {migratingLocal
                ? 'Importation…'
                : `Importer mes ${localTripsCount} voyage${localTripsCount > 1 ? 's' : ''} locaux sur mon compte`}
            </span>
          </button>
        </section>
      )}

      {error && (
        <div className="rounded-xl border-2 border-red-200 bg-red-50 px-4 py-3 font-semibold text-red-700">
          {error}
        </div>
      )}

      {/* Liste des trips ou état vide */}
      {trips.length === 0 ? (
        <section className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-border-warm bg-white px-6 py-12 text-center shadow-xs">
          <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-forest/10 text-forest">
            <CampervanIcon className="h-10 w-10" />
          </div>
          <h2 className="text-2xl font-extrabold text-ink">Aucun voyage pour le moment</h2>
          <p className="mt-2 max-w-md text-base text-ink-muted">
            Créez votre premier carnet de voyage pour noter vos étapes, afficher vos cartes et ajouter vos photos.
          </p>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <button
              type="button"
              onClick={onNewTrip}
              className="inline-flex min-h-[54px] items-center justify-center gap-2 rounded-xl bg-forest px-6 py-3 font-bold text-white shadow-xs transition hover:bg-forest-dark"
            >
              <Plus className="h-5 w-5" />
              <span>Créer mon premier trip</span>
            </button>
            <button
              type="button"
              onClick={onLoadSampleTrip}
              className="inline-flex min-h-[54px] items-center justify-center gap-2 rounded-xl border-2 border-forest bg-white px-6 py-3 font-bold text-forest transition hover:bg-cream"
            >
              <Sparkles className="h-5 w-5" />
              <span>Charger un voyage d’exemple</span>
            </button>
          </div>
        </section>
      ) : (
        <section className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {trips.map((trip) => {
            const stats = getTripStats(trip);
            const dateLabel =
              stats.startDate && stats.endDate
                ? stats.startDate === stats.endDate
                  ? formatShortDateFr(stats.startDate)
                  : `${formatShortDateFr(stats.startDate)} → ${formatShortDateFr(stats.endDate)}`
                : 'Dates à compléter';

            return (
              <article
                key={trip.id}
                className="flex flex-col overflow-hidden rounded-2xl border-2 border-border-warm bg-white shadow-xs transition hover:shadow-md"
              >
                {stats.coverPhoto ? (
                  <img
                    src={stats.coverPhoto}
                    alt={trip.title}
                    className="h-44 w-full object-cover border-b border-border-warm"
                  />
                ) : (
                  <div className="flex h-28 items-center justify-center border-b border-border-warm bg-cream text-forest/70">
                    <CampervanIcon className="h-14 w-14" />
                  </div>
                )}

                <div className="flex flex-1 flex-col p-5">
                  <h2 className="text-xl font-extrabold text-ink">
                    {trip.title || 'Voyage sans titre'}
                  </h2>

                  <div className="mt-2.5 space-y-1 text-base text-ink-muted">
                    <div className="flex items-center gap-2">
                      <Calendar className="h-4 w-4 shrink-0 text-forest" />
                      <span>{dateLabel}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Route className="h-4 w-4 shrink-0 text-forest" />
                      <span>
                        {stats.stepCount} étape{stats.stepCount > 1 ? 's' : ''} • {stats.totalKm} km
                      </span>
                    </div>
                  </div>

                  <div className="mt-5 flex flex-wrap gap-2.5 pt-2">
                    <button
                      type="button"
                      onClick={() => onOpenTrip(trip.id)}
                      className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-forest px-4 py-2 font-bold text-white transition hover:bg-forest-dark"
                    >
                      <BookOpen className="h-5 w-5" />
                      <span>Ouvrir</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        exportSingleTrip(trip);
                        onNotify('Fichier du voyage téléchargé.');
                      }}
                      className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border-2 border-border-warm bg-cream px-3.5 py-2 font-bold text-ink transition hover:bg-sand"
                      title="Exporter ce voyage"
                    >
                      <Download className="h-5 w-5" />
                      <span>Exporter</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setTripToDelete(trip)}
                      className="inline-flex min-h-[48px] items-center justify-center rounded-xl border-2 border-red-200 bg-white px-3.5 py-2 font-bold text-red-700 transition hover:bg-red-50"
                      title="Supprimer ce voyage"
                      aria-label={`Supprimer ${trip.title}`}
                    >
                      <Trash2 className="h-5 w-5" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </section>
      )}

      {/* Transférer ou sauvegarder mes voyages (iPhone <-> PC) */}
      <section className="rounded-2xl border-2 border-border-warm bg-white p-5 shadow-xs sm:p-6">
        <h2 className="text-xl font-extrabold text-ink">
          Transférer ou sauvegarder mes voyages
        </h2>
        <p className="mt-1 text-base text-ink-muted">
          Utilisez ces boutons pour passer un voyage de l’iPhone à l’ordinateur, ou garder une copie de sauvegarde.
        </p>

        <input
          ref={singleImportRef}
          type="file"
          accept=".json,.lorgatrip.json,application/json"
          className="hidden"
          onChange={(e) => void handleImportFile(e.target.files?.[0])}
        />
        <input
          ref={backupImportRef}
          type="file"
          accept=".json,.lorgatrip.json,application/json"
          className="hidden"
          onChange={(e) => void handleImportFile(e.target.files?.[0])}
        />

        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
          <button
            type="button"
            onClick={() => singleImportRef.current?.click()}
            className="inline-flex min-h-[50px] items-center justify-center gap-2 rounded-xl border-2 border-forest bg-white px-5 py-2.5 font-bold text-forest transition hover:bg-cream"
          >
            <FolderUp className="h-5 w-5" />
            <span>Importer un trip</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (trips.length === 0) {
                onNotify('Aucun voyage à exporter pour le moment.');
                return;
              }
              exportAllTrips(trips);
              onNotify('Sauvegarde complète téléchargée.');
            }}
            className="inline-flex min-h-[50px] items-center justify-center gap-2 rounded-xl border-2 border-border-warm bg-cream px-5 py-2.5 font-bold text-ink transition hover:bg-sand"
          >
            <Download className="h-5 w-5" />
            <span>Exporter tous mes trips</span>
          </button>

          <button
            type="button"
            onClick={() => backupImportRef.current?.click()}
            className="inline-flex min-h-[50px] items-center justify-center gap-2 rounded-xl border-2 border-border-warm bg-cream px-5 py-2.5 font-bold text-ink transition hover:bg-sand"
          >
            <FolderUp className="h-5 w-5" />
            <span>Tout restaurer</span>
          </button>
        </div>

        {trips.length > 0 && (
          <div className="mt-4 border-t border-border-warm pt-3">
            <button
              type="button"
              onClick={onLoadSampleTrip}
              className="inline-flex items-center gap-1.5 text-sm font-bold text-forest underline-offset-2 hover:underline"
            >
              <Sparkles className="h-4 w-4" />
              <span>Charger aussi un voyage d’exemple</span>
            </button>
          </div>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(tripToDelete)}
        title="Supprimer ce voyage ?"
        message={`Voulez-vous vraiment supprimer « ${tripToDelete?.title || 'ce voyage'} » et toutes ses étapes ? Pensez à l’exporter avant si vous souhaitez le garder.`}
        confirmLabel="Oui, supprimer ce voyage"
        danger
        onConfirm={() => {
          if (tripToDelete) onDeleteTrip(tripToDelete.id);
          setTripToDelete(null);
        }}
        onCancel={() => setTripToDelete(null)}
      />

      <ConfirmDialog
        open={Boolean(pendingBackup)}
        title="Restaurer cette sauvegarde"
        message={`Ce fichier contient ${pendingBackup?.length ?? 0} voyage${(pendingBackup?.length ?? 0) > 1 ? 's' : ''}. Souhaitez-vous les ajouter à vos voyages actuels ou tout remplacer ?`}
        confirmLabel="Ajouter à mes trips existants"
        secondaryLabel="Tout remplacer par la sauvegarde"
        onConfirm={() => {
          if (pendingBackup) void onRestoreBackup(pendingBackup, 'merge');
          setPendingBackup(null);
        }}
        onSecondary={() => {
          if (pendingBackup) void onRestoreBackup(pendingBackup, 'replace');
          setPendingBackup(null);
        }}
        onCancel={() => setPendingBackup(null)}
      />
    </main>
  );
}
