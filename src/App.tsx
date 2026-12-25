import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import {
  bulkUploadTrips,
  deleteRemoteTrip,
  fetchMe,
  fetchTrips,
  logout,
  upsertTrip,
  type AuthUser,
} from './api/client';
import { AdminPanel } from './components/AdminPanel';
import { AuthScreen } from './components/AuthScreen';
import { Header } from './components/Header';
import { PrintTripView } from './components/PrintTripView';
import { TripEditor } from './components/TripEditor';
import { TripList } from './components/TripList';
import {
  deleteTrip as deleteLocalTrip,
  getAllTrips as getLocalTrips,
  replaceAllTrips as replaceLocalTrips,
  saveTrip as saveLocalTrip,
} from './db/storage';
import type { Trip } from './types';
import { createEmptyTrip } from './utils/format';
import { createSampleTrip } from './utils/sampleTrip';

export default function App() {
  const printToken =
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('printToken')
      : null;

  if (printToken) {
    return <PrintTripView token={printToken} />;
  }

  return <AuthenticatedApp />;
}

function AuthenticatedApp() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [trips, setTrips] = useState<Trip[]>([]);
  const [localTripsToMigrate, setLocalTripsToMigrate] = useState<Trip[]>([]);
  const [migratingLocal, setMigratingLocal] = useState(false);
  const [activeTripId, setActiveTripId] = useState<string | null>(null);
  const [loadingTrips, setLoadingTrips] = useState(false);
  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving' | 'error'>('saved');
  const [adminOpen, setAdminOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const saveTimersRef = useRef<Map<string, number>>(new Map());

  const notify = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3500);
  }, []);

  const loadAccountTrips = useCallback(async () => {
    setLoadingTrips(true);
    setLocalTripsToMigrate([]);
    try {
      const remoteTrips = await fetchTrips();
      const sorted = [...remoteTrips].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      setTrips(sorted);

      if (sorted.length === 0) {
        const local = await getLocalTrips().catch(() => []);
        if (local.length > 0) {
          setLocalTripsToMigrate(local);
        } else {
          await replaceLocalTrips([]).catch(() => undefined);
        }
      } else {
        await replaceLocalTrips(sorted).catch(() => undefined);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Impossible de charger vos voyages.');
      const fallback = await getLocalTrips().catch(() => []);
      setTrips(fallback);
    } finally {
      setLoadingTrips(false);
    }
  }, [notify]);

  useEffect(() => {
    let active = true;
    fetchMe()
      .then((me) => {
        if (!active) return;
        setUser(me);
      })
      .catch(() => {
        if (active) setUser(null);
      })
      .finally(() => {
        if (active) setAuthChecking(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (user) {
      void loadAccountTrips();
    }
  }, [user, loadAccountTrips]);

  useEffect(() => {
    return () => {
      saveTimersRef.current.forEach((timerId) => window.clearTimeout(timerId));
      saveTimersRef.current.clear();
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const handleAuthenticated = (authenticatedUser: AuthUser) => {
    setActiveTripId(null);
    setAdminOpen(false);
    setUser(authenticatedUser);
  };

  const handleLogout = async () => {
    saveTimersRef.current.forEach((timerId) => window.clearTimeout(timerId));
    saveTimersRef.current.clear();
    try {
      await logout();
    } catch {
      // ignore
    }
    setUser(null);
    setTrips([]);
    setLocalTripsToMigrate([]);
    setActiveTripId(null);
    setAdminOpen(false);
    setSaveStatus('saved');
  };

  const scheduleRemoteSave = (trip: Trip) => {
    const prevTimer = saveTimersRef.current.get(trip.id);
    if (prevTimer) window.clearTimeout(prevTimer);

    setSaveStatus('saving');
    const timer = window.setTimeout(() => {
      saveTimersRef.current.delete(trip.id);
      void upsertTrip(trip)
        .then(() => {
          setSaveStatus('saved');
        })
        .catch((err) => {
          setSaveStatus('error');
          notify(
            err instanceof Error
              ? err.message
              : 'Erreur lors de la synchronisation avec le serveur.'
          );
        });
    }, 600);
    saveTimersRef.current.set(trip.id, timer);
  };

  const activeTrip = trips.find((t) => t.id === activeTripId) ?? null;

  const handleNewTrip = async () => {
    const fresh = createEmptyTrip();
    setTrips((prev) => [fresh, ...prev]);
    setActiveTripId(fresh.id);
    setSaveStatus('saving');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    await saveLocalTrip(fresh).catch(() => undefined);
    try {
      await upsertTrip(fresh);
      setSaveStatus('saved');
    } catch {
      setSaveStatus('error');
      notify('Voyage créé localement, mais la synchronisation a échoué.');
    }
  };

  const handleLoadSampleTrip = async () => {
    const sample = createSampleTrip();
    setTrips((prev) => [sample, ...prev]);
    setActiveTripId(sample.id);
    setSaveStatus('saving');
    notify('Voyage d’exemple ajouté !');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    await saveLocalTrip(sample).catch(() => undefined);
    try {
      await upsertTrip(sample);
      setSaveStatus('saved');
    } catch {
      setSaveStatus('error');
      notify('Erreur de synchronisation du voyage d’exemple.');
    }
  };

  const handleChangeTrip = (updated: Trip) => {
    setTrips((prev) =>
      prev
        .map((t) => (t.id === updated.id ? updated : t))
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    );
    void saveLocalTrip(updated).catch(() => undefined);
    scheduleRemoteSave(updated);
  };

  const handleDeleteTrip = async (id: string) => {
    const pendingTimer = saveTimersRef.current.get(id);
    if (pendingTimer) {
      window.clearTimeout(pendingTimer);
      saveTimersRef.current.delete(id);
    }
    setTrips((prev) => prev.filter((t) => t.id !== id));
    if (activeTripId === id) setActiveTripId(null);
    await deleteLocalTrip(id).catch(() => undefined);
    try {
      await deleteRemoteTrip(id);
      notify('Voyage supprimé.');
    } catch {
      notify('Erreur lors de la suppression sur le serveur.');
      await loadAccountTrips();
    }
  };

  const handleImportSingleTrip = async (trip: Trip) => {
    const updatedTrip = { ...trip, updatedAt: new Date().toISOString() };
    await saveLocalTrip(updatedTrip).catch(() => undefined);
    try {
      await upsertTrip(updatedTrip);
      const refreshed = await fetchTrips();
      setTrips(refreshed);
      await replaceLocalTrips(refreshed).catch(() => undefined);
      setLocalTripsToMigrate([]);
      setActiveTripId(updatedTrip.id);
      notify(`Voyage « ${updatedTrip.title} » importé et synchronisé !`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erreur lors de l’importation.');
    }
  };

  const handleRestoreBackup = async (importedTrips: Trip[], mode: 'merge' | 'replace') => {
    try {
      await bulkUploadTrips(importedTrips, mode);
      const refreshed = await fetchTrips();
      setTrips(refreshed);
      await replaceLocalTrips(refreshed).catch(() => undefined);
      setLocalTripsToMigrate([]);
      if (mode === 'replace') {
        notify(
          `Sauvegarde restaurée (${importedTrips.length} voyage${importedTrips.length > 1 ? 's' : ''}).`
        );
      } else {
        notify(
          `${importedTrips.length} voyage${importedTrips.length > 1 ? 's' : ''} ajouté${importedTrips.length > 1 ? 's' : ''} !`
        );
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erreur lors de la restauration.');
    }
  };

  const handleMigrateLocalTrips = async () => {
    if (localTripsToMigrate.length === 0) return;
    setMigratingLocal(true);
    try {
      await bulkUploadTrips(localTripsToMigrate, 'merge');
      const refreshed = await fetchTrips();
      setTrips(refreshed);
      await replaceLocalTrips(refreshed).catch(() => undefined);
      const count = localTripsToMigrate.length;
      setLocalTripsToMigrate([]);
      notify(`${count} voyage${count > 1 ? 's' : ''} importé${count > 1 ? 's' : ''} sur votre compte !`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erreur lors de l’importation.');
    } finally {
      setMigratingLocal(false);
    }
  };

  if (authChecking) {
    return (
      <div className="app-shell flex min-h-screen items-center justify-center gap-3 bg-cream text-lg font-semibold text-forest">
        <Loader2 className="h-7 w-7 animate-spin" />
        <span>Ouverture de LorgaTrip…</span>
      </div>
    );
  }

  if (!user) {
    return <AuthScreen onAuthenticated={handleAuthenticated} />;
  }

  return (
    <div className="app-shell min-h-screen bg-cream text-ink">
      <Header
        showBack={Boolean(activeTrip)}
        user={user}
        onGoHome={() => setActiveTripId(null)}
        onNewTrip={() => void handleNewTrip()}
        onOpenAdmin={() => setAdminOpen(true)}
        onLogout={() => void handleLogout()}
      />

      {loadingTrips ? (
        <div className="flex min-h-[50vh] items-center justify-center gap-3 text-lg font-semibold text-forest">
          <Loader2 className="h-7 w-7 animate-spin" />
          <span>Synchronisation de vos voyages…</span>
        </div>
      ) : activeTrip ? (
        <TripEditor
          trip={activeTrip}
          displayName={user.displayName}
          saveStatus={saveStatus}
          onChangeTrip={handleChangeTrip}
          onNotify={notify}
        />
      ) : (
        <TripList
          trips={trips}
          localTripsCount={localTripsToMigrate.length}
          migratingLocal={migratingLocal}
          onMigrateLocalTrips={() => void handleMigrateLocalTrips()}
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

      {adminOpen && user.role === 'admin' && (
        <AdminPanel
          currentUserId={user.id}
          onClose={() => setAdminOpen(false)}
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
