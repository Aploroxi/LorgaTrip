import { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Header } from './components/Header';
import { TripEditor } from './components/TripEditor';
import { TripList } from './components/TripList';
import {
  deleteTrip,
  getAllTrips,
  mergeTrips,
  replaceAllTrips,
  saveTrip,
} from './db/storage';
import type { Trip } from './types';
import { createEmptyTrip } from './utils/format';
import { createSampleTrip } from './utils/sampleTrip';

export default function App() {
  const [trips, setTrips] = useState<Trip[]>([]);
  const [activeTripId, setActiveTripId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving'>('saved');
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const notify = (message: string) => {
    setToast(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3500);
  };

  useEffect(() => {
    let active = true;
    getAllTrips()
      .then((loaded) => {
        if (!active) return;
        setTrips(loaded);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const activeTrip = trips.find((t) => t.id === activeTripId) ?? null;

  const handleNewTrip = async () => {
    const fresh = createEmptyTrip();
    await saveTrip(fresh);
    setTrips((prev) => [fresh, ...prev]);
    setActiveTripId(fresh.id);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleLoadSampleTrip = async () => {
    const sample = createSampleTrip();
    await saveTrip(sample);
    setTrips((prev) => [sample, ...prev]);
    setActiveTripId(sample.id);
    notify('Voyage d’exemple ajouté !');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleChangeTrip = (updated: Trip) => {
    setTrips((prev) =>
      prev
        .map((t) => (t.id === updated.id ? updated : t))
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    );
    setSaveStatus('saving');
    void saveTrip(updated).then(() => {
      setSaveStatus('saved');
    });
  };

  const handleDeleteTrip = async (id: string) => {
    await deleteTrip(id);
    setTrips((prev) => prev.filter((t) => t.id !== id));
    if (activeTripId === id) setActiveTripId(null);
    notify('Voyage supprimé.');
  };

  const handleImportSingleTrip = async (trip: Trip) => {
    const updatedTrip = { ...trip, updatedAt: new Date().toISOString() };
    await saveTrip(updatedTrip);
    const refreshed = await getAllTrips();
    setTrips(refreshed);
    setActiveTripId(updatedTrip.id);
    notify(`Voyage « ${updatedTrip.title} » importé !`);
  };

  const handleRestoreBackup = async (importedTrips: Trip[], mode: 'merge' | 'replace') => {
    if (mode === 'replace') {
      await replaceAllTrips(importedTrips);
      notify(`Sauvegarde restaurée (${importedTrips.length} voyage${importedTrips.length > 1 ? 's' : ''}).`);
    } else {
      await mergeTrips(importedTrips);
      notify(`${importedTrips.length} voyage${importedTrips.length > 1 ? 's' : ''} ajouté${importedTrips.length > 1 ? 's' : ''} !`);
    }
    const refreshed = await getAllTrips();
    setTrips(refreshed);
  };

  return (
    <div className="min-h-screen bg-cream text-ink">
      <Header
        showBack={Boolean(activeTrip)}
        onGoHome={() => setActiveTripId(null)}
        onNewTrip={() => void handleNewTrip()}
      />

      {loading ? (
        <div className="flex min-h-[50vh] items-center justify-center gap-3 text-lg font-semibold text-forest">
          <Loader2 className="h-7 w-7 animate-spin" />
          <span>Ouverture de votre journal…</span>
        </div>
      ) : activeTrip ? (
        <TripEditor
          trip={activeTrip}
          saveStatus={saveStatus}
          onChangeTrip={handleChangeTrip}
          onNotify={notify}
        />
      ) : (
        <TripList
          trips={trips}
          onOpenTrip={(id) => {
            setActiveTripId(id);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onNewTrip={() => void handleNewTrip()}
          onLoadSampleTrip={() => void handleLoadSampleTrip()}
          onDeleteTrip={(id) => void handleDeleteTrip(id)}
          onImportSingleTrip={handleImportSingleTrip}
          onRestoreBackup={handleRestoreBackup}
          onNotify={notify}
        />
      )}

      {toast && (
        <div
          role="status"
          className="print:hidden fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-xl bg-forest px-5 py-3 font-bold text-white shadow-lg"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
