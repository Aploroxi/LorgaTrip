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
import { TripEditor } from './components/TripEditor';
import { TripList } from './components/TripList';
import {
  deleteTrip as deleteLocalTrip,
  getAllTrips as getLocalTrips,
  mergeTrips as mergeLocalTrips,
  replaceAllTrips as replaceLocalTrips,
  saveTrip as saveLocalTrip,
} from './db/storage';
import type { Trip } from './types';
import { createEmptyTrip } from './utils/format';
import { createSampleTrip } from './utils/sampleTrip';

const IS_LOCAL_ONLY = import.meta.env.VITE_LOCAL_ONLY === 'true';

export default function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authChecking, setAuthChecking] = useState(!IS_LOCAL_ONLY);
  const [trips, setTrips] = useState<Trip[]>([]);
  const [localTripsToMigrate, setLocalTripsToMigrate] = useState<Trip[]>([]);
  const [migratingLocal, setMigratingLocal] = useState(false);
  const [activeTripId, setActiveTripId] = useState<string | null>(null);
  const [loadingTrips, setLoadingTrips] = useState(IS_LOCAL_ONLY);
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

  // Chargement initial : local-only (GitHub Pages) ou authentifié (Railway)
  useEffect(() => {
    let active = true;
    if (IS_LOCAL_ONLY) {
      getLocalTrips()
        .then((loaded) => {
          if (!active) return;
          setTrips(loaded);
        })
        .finally(() => {
          if (active) setLoadingTrips(false);
        });
      return () => {
        active = false;
      };
    }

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
    if (!IS_LOCAL_ONLY && user) {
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
    if (IS_LOCAL_ONLY) {
      setSaveStatus('saved');
      return;
    }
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
    if (IS_LOCAL_ONLY) {
      setSaveStatus('saved');
      return;
    }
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
    if (IS_LOCAL_ONLY) {
      setSaveStatus('saving');
      void saveLocalTrip(updated).then(() => setSaveStatus('saved'));
      return;
    }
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
    if (IS_LOCAL_ONLY) {
      notify('Voyage supprimé.');
      return;
    }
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
    if (IS_LOCAL_ONLY) {
      const refreshed = await getLocalTrips();
      setTrips(refreshed);
      setActiveTripId(updatedTrip.id);
      notify(`Voyage « ${updatedTrip.title} » importé !`);
      return;
    }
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
    if (IS_LOCAL_ONLY) {
      if (mode === 'replace') {
        await replaceLocalTrips(importedTrips);
        notify(
          `Sauvegarde restaurée (${importedTrips.length} voyage${importedTrips.length > 1 ? 's' : ''}).`
        );
      } else {
        await mergeLocalTrips(importedTrips);
        notify(
          `${importedTrips.length} voyage${importedTrips.length > 1 ? 's' : ''} ajouté${importedTrips.length > 1 ? 's' : ''} !`
        );
      }
      const refreshed = await getLocalTrips();
      setTrips(refreshed);
      return;
    }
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

  if (!IS_LOCAL_ONLY && authChecking) {
    return (
      <div className="app-shell flex min-h-screen items-center justify-center gap-3 bg-cream text-lg font-semibold text-forest">
        <Loader2 className="h-7 w-7 animate-spin" />
        <span>Ouverture de LorgaTrip…</span>
      </div>
    );
  }

  if (!IS_LOCAL_ONLY && !user) {
    return <AuthScreen onAuthenticated={handleAuthenticated} />;
  }

  return (
    <div className="app-shell min-h-screen bg-cream text-ink">
      <Header
        showBack={Boolean(activeTrip)}
        user={IS_LOCAL_ONLY ? null : user}
        onGoHome={() => setActiveTripId(null)}
        onNewTrip={() => void handleNewTrip()}
        onOpenAdmin={IS_LOCAL_ONLY ? undefined : () => setAdminOpen(true)}
        onLogout={IS_LOCAL_ONLY ? undefined : () => void handleLogout()}
      />

      {loadingTrips ? (
        <div className="flex min-h-[50vh] items-center justify-center gap-3 text-lg font-semibold text-forest">
          <Loader2 className="h-7 w-7 animate-spin" />
          <span>{IS_LOCAL_ONLY ? 'Ouverture de votre journal…' : 'Synchronisation de vos voyages…'}</span>
        </div>
      ) : activeTrip ? (
        <TripEditor
          trip={activeTrip}
          displayName={user?.displayName || 'Voyageur'}
          localOnly={IS_LOCAL_ONLY}
          saveStatus={saveStatus}
          onChangeTrip={handleChangeTrip}
          onNotify={notify}
        />
      ) : (
        <TripList
          trips={trips}
          localTripsCount={IS_LOCAL_ONLY ? 0 : localTripsToMigrate.length}
          migratingLocal={migratingLocal}
          onMigrateLocalTrips={IS_LOCAL_ONLY ? undefined : () => void handleMigrateLocalTrips()}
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

      {!IS_LOCAL_ONLY && adminOpen && user?.role === 'admin' && (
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
