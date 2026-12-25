import { useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Clock,
  Copy,
  Download,
  KeyRound,
  Loader2,
  MapPin,
  Plus,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  createAdminUser,
  deleteAdminUser,
  downloadOwnTracksConfigFile,
  fetchAdminUserOwnTracksConfig,
  fetchAdminUsers,
  resetAdminUserPassword,
  type AdminUserSummary,
} from '../api/client';
import { ConfirmDialog } from './ConfirmDialog';

interface AdminPanelProps {
  currentUserId: string;
  onClose: () => void;
  onNotify: (message: string) => void;
}

export function AdminPanel({ currentUserId, onClose, onNotify }: AdminPanelProps) {
  const [users, setUsers] = useState<AdminUserSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [newEmail, setNewEmail] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [newDisplayName, setNewDisplayName] = useState('');
  const [creating, setCreating] = useState(false);
  const [userToDelete, setUserToDelete] = useState<AdminUserSummary | null>(null);
  const [userToReset, setUserToReset] = useState<AdminUserSummary | null>(null);

  const loadUsers = async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await fetchAdminUsers();
      setUsers(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger les comptes.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadUsers();
  }, []);

  const handleCreateUser = async (e: FormEvent) => {
    e.preventDefault();
    const email = newEmail.trim();
    const username = newUsername.trim();
    const name = newDisplayName.trim();
    if (!email && !username) {
      setError('Veuillez saisir au moins une adresse email ou un nom d’utilisateur.');
      return;
    }
    setCreating(true);
    setError(null);
    try {
      const created = await createAdminUser({
        email: email || undefined,
        username: username || undefined,
        displayName: name || username || email,
      });
      setUsers((prev) => [...prev, created]);
      setNewEmail('');
      setNewUsername('');
      setNewDisplayName('');
      onNotify(`Compte « ${created.displayName} » créé ! Il choisira son mot de passe à sa 1re connexion.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de créer ce compte.');
    } finally {
      setCreating(false);
    }
  };

  const handleDownloadOtrc = async (user: AdminUserSummary) => {
    try {
      const config = await fetchAdminUserOwnTracksConfig(user.id);
      downloadOwnTracksConfigFile(config, user.displayName || user.identifier);
      onNotify(`Fichier OwnTracks téléchargé pour ${user.displayName}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de générer la configuration OwnTracks.');
    }
  };

  const handleCopyOtrcUrl = async (user: AdminUserSummary) => {
    try {
      const config = await fetchAdminUserOwnTracksConfig(user.id);
      await navigator.clipboard.writeText(config.url);
      onNotify(`URL OwnTracks copiée pour ${user.displayName}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de copier l’URL OwnTracks.');
    }
  };

  const handleConfirmReset = async () => {
    if (!userToReset) return;
    try {
      await resetAdminUserPassword(userToReset.id);
      setUsers((prev) =>
        prev.map((u) => (u.id === userToReset.id ? { ...u, hasPassword: false } : u))
      );
      onNotify(`Mot de passe réinitialisé pour ${userToReset.displayName}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de réinitialiser le mot de passe.');
    } finally {
      setUserToReset(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!userToDelete) return;
    try {
      await deleteAdminUser(userToDelete.id);
      setUsers((prev) => prev.filter((u) => u.id !== userToDelete.id));
      onNotify(`Compte « ${userToDelete.displayName} » supprimé.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de supprimer ce compte.');
    } finally {
      setUserToDelete(null);
    }
  };

  return (
    <div
      className="print:hidden fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-panel-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border-2 border-border-warm bg-white shadow-2xl">
        {/* En-tête */}
        <div className="flex items-start justify-between gap-3 border-b border-border-warm bg-cream px-5 py-4">
          <div>
            <h2
              id="admin-panel-title"
              className="flex items-center gap-2 text-xl font-extrabold text-ink sm:text-2xl"
            >
              <Users className="h-6 w-6 text-forest" />
              <span>Gestion des comptes</span>
            </h2>
            <p className="mt-1 text-sm text-ink-muted">
              Seuls les comptes créés ici peuvent se connecter. Chaque nouvel utilisateur choisit son mot de passe lors de sa première visite.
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

        {/* Corps défilant */}
        <div className="flex-1 space-y-6 overflow-y-auto p-5">
          {error && (
            <div className="rounded-xl border-2 border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
              {error}
            </div>
          )}

          {/* Formulaire de création */}
          <form
            onSubmit={(e) => void handleCreateUser(e)}
            className="rounded-2xl border-2 border-forest/30 bg-forest/5 p-4"
          >
            <h3 className="text-base font-extrabold text-ink">Créer un nouveau compte</h3>
            <p className="mb-3 mt-0.5 text-xs font-semibold text-ink-muted">
              L’utilisateur pourra se connecter avec son email ou son nom d’utilisateur, sur le même compte.
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[1.2fr_1fr_1fr_auto] lg:items-end">
              <div>
                <label
                  htmlFor="new-user-email"
                  className="mb-1 block text-xs font-bold uppercase tracking-wide text-ink-muted"
                >
                  Adresse email
                </label>
                <input
                  id="new-user-email"
                  type="email"
                  autoCapitalize="none"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="Ex. jean.dupont@email.fr"
                  className="min-h-[48px] w-full rounded-xl border-2 border-border-warm bg-white px-3 py-2 font-semibold text-ink focus:border-forest focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="new-user-username"
                  className="mb-1 block text-xs font-bold uppercase tracking-wide text-ink-muted"
                >
                  Nom d’utilisateur
                </label>
                <input
                  id="new-user-username"
                  type="text"
                  autoCapitalize="none"
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                  placeholder="Ex. jean"
                  className="min-h-[48px] w-full rounded-xl border-2 border-border-warm bg-white px-3 py-2 font-semibold text-ink focus:border-forest focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="new-user-name"
                  className="mb-1 block text-xs font-bold uppercase tracking-wide text-ink-muted"
                >
                  Prénom / Nom affiché
                </label>
                <input
                  id="new-user-name"
                  type="text"
                  value={newDisplayName}
                  onChange={(e) => setNewDisplayName(e.target.value)}
                  placeholder="Ex. Jean"
                  className="min-h-[48px] w-full rounded-xl border-2 border-border-warm bg-white px-3 py-2 font-semibold text-ink focus:border-forest focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={creating}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-forest px-5 py-2 font-bold text-white shadow-xs transition hover:bg-forest-dark disabled:opacity-60"
              >
                {creating ? <Loader2 className="h-5 w-5 animate-spin" /> : <Plus className="h-5 w-5" />}
                <span>Créer</span>
              </button>
            </div>
          </form>

          {/* Liste des comptes */}
          <section className="space-y-3">
            <h3 className="text-base font-extrabold text-ink">
              Comptes enregistrés ({users.length})
            </h3>

            {loading ? (
              <div className="flex items-center justify-center gap-2 py-8 font-semibold text-forest">
                <Loader2 className="h-5 w-5 animate-spin" />
                <span>Chargement des comptes…</span>
              </div>
            ) : (
              <div className="space-y-3">
                {users.map((u) => {
                  const isSelf = u.id === currentUserId;
                  return (
                    <div
                      key={u.id}
                      className="rounded-2xl border-2 border-border-warm bg-white p-4 shadow-xs"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-lg font-extrabold text-ink">{u.displayName}</span>
                            {u.role === 'admin' && (
                              <span className="rounded-full bg-forest px-2.5 py-0.5 text-xs font-bold text-white">
                                Admin
                              </span>
                            )}
                            {u.hasPassword ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-forest/15 px-2.5 py-0.5 text-xs font-bold text-forest-dark">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                <span>Actif</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-800">
                                <Clock className="h-3.5 w-3.5" />
                                <span>1re connexion à faire</span>
                              </span>
                            )}
                          </div>
                          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-sm font-semibold text-ink-muted">
                            {u.email && (
                              <span>
                                Email : <span className="text-ink">{u.email}</span>
                              </span>
                            )}
                            {u.username && (
                              <span>
                                Pseudo : <span className="text-ink">{u.username}</span>
                              </span>
                            )}
                            {!u.email && !u.username && (
                              <span>
                                Identifiant : <span className="text-ink">{u.identifier}</span>
                              </span>
                            )}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-0.5 text-xs font-semibold text-ink-muted">
                            <span>
                              {u.tripCount} voyage{u.tripCount > 1 ? 's' : ''}
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="h-3.5 w-3.5 text-forest" />
                              {u.owntracksPointCount} point{u.owntracksPointCount > 1 ? 's' : ''} GPS OwnTracks
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => void handleDownloadOtrc(u)}
                            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border-2 border-forest bg-white px-3 py-1.5 text-sm font-bold text-forest hover:bg-cream"
                            title="Télécharger le fichier de configuration OwnTracks (.otrc)"
                          >
                            <Download className="h-4 w-4" />
                            <span>Config .otrc</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => void handleCopyOtrcUrl(u)}
                            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border-2 border-border-warm bg-cream px-3 py-1.5 text-sm font-bold text-ink hover:bg-sand"
                            title="Copier l’URL OwnTracks"
                          >
                            <Copy className="h-4 w-4" />
                            <span>URL</span>
                          </button>

                          {!isSelf && (
                            <>
                              <button
                                type="button"
                                onClick={() => setUserToReset(u)}
                                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border-2 border-border-warm bg-white px-3 py-1.5 text-sm font-bold text-ink hover:bg-sand"
                                title="Réinitialiser le mot de passe"
                              >
                                <KeyRound className="h-4 w-4" />
                                <span>Réinit. mdp</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => setUserToDelete(u)}
                                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border-2 border-red-200 bg-white px-3 py-1.5 text-sm font-bold text-red-700 hover:bg-red-50"
                                title="Supprimer ce compte"
                              >
                                <Trash2 className="h-4 w-4" />
                                <span>Supprimer</span>
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Pied de page */}
        <div className="flex justify-end border-t border-border-warm bg-cream px-5 py-4">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[48px] rounded-xl border-2 border-border-warm bg-white px-6 py-2 font-bold text-ink hover:bg-sand"
          >
            Fermer
          </button>
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(userToReset)}
        title="Réinitialiser le mot de passe ?"
        message={`Le mot de passe de « ${userToReset?.displayName ?? ''} » sera effacé. Cette personne devra en choisir un nouveau lors de sa prochaine connexion.`}
        confirmLabel="Oui, réinitialiser"
        onConfirm={() => void handleConfirmReset()}
        onCancel={() => setUserToReset(null)}
      />

      <ConfirmDialog
        open={Boolean(userToDelete)}
        title="Supprimer ce compte ?"
        message={`Voulez-vous vraiment supprimer « ${userToDelete?.displayName ?? ''} » ainsi que tous ses voyages et trajets GPS ? Cette action est définitive.`}
        confirmLabel="Oui, supprimer définitivement"
        danger
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setUserToDelete(null)}
      />
    </div>
  );
}
