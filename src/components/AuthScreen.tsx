import { useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, Eye, EyeOff, KeyRound, Loader2, ShieldCheck } from 'lucide-react';
import {
  checkIdentifier,
  login,
  setupPassword,
  type AuthUser,
} from '../api/client';
import { CampervanIcon } from './CampervanIcon';

interface AuthScreenProps {
  onAuthenticated: (user: AuthUser) => void;
}

type Step = 'identifier' | 'login' | 'setup' | 'unknown';

export function AuthScreen({ onAuthenticated }: AuthScreenProps) {
  const [step, setStep] = useState<Step>('identifier');
  const [identifier, setIdentifier] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCheckIdentifier = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = identifier.trim();
    if (!cleaned) {
      setError('Veuillez saisir votre identifiant ou votre adresse email.');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const res = await checkIdentifier(cleaned);
      if (res.status === 'unknown') {
        setStep('unknown');
      } else if (res.status === 'needs_password') {
        setDisplayName(res.displayName || cleaned);
        setPassword('');
        setPasswordConfirm('');
        setStep('setup');
      } else {
        setDisplayName(res.displayName || cleaned);
        setPassword('');
        setStep('login');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de joindre le serveur.');
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    if (!password) {
      setError('Veuillez saisir votre mot de passe.');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const user = await login(identifier.trim(), password);
      onAuthenticated(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Connexion impossible.');
    } finally {
      setLoading(false);
    }
  };

  const handleSetupPassword = async (e: FormEvent) => {
    e.preventDefault();
    if (password.length < 6) {
      setError('Choisissez un mot de passe d’au moins 6 caractères.');
      return;
    }
    if (password !== passwordConfirm) {
      setError('Les deux mots de passe ne correspondent pas.');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const user = await setupPassword(identifier.trim(), password);
      onAuthenticated(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible d’enregistrer le mot de passe.');
    } finally {
      setLoading(false);
    }
  };

  const resetToIdentifier = () => {
    setError(null);
    setPassword('');
    setPasswordConfirm('');
    setShowPassword(false);
    setStep('identifier');
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-cream px-4 py-10">
      <div className="w-full max-w-md rounded-3xl border-2 border-border-warm bg-white p-6 shadow-md sm:p-8">
        {/* Logo */}
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-3 flex h-16 w-16 items-center justify-center rounded-2xl bg-forest text-white shadow-sm">
            <CampervanIcon className="h-10 w-10" />
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight text-forest">LorgaTrip</h1>
          <p className="mt-1 text-base text-ink-muted">
            Vos carnets de voyage synchronisés sur tous vos appareils.
          </p>
        </div>

        {error && (
          <div className="mb-4 rounded-xl border-2 border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
            {error}
          </div>
        )}

        {step === 'identifier' && (
          <form onSubmit={(e) => void handleCheckIdentifier(e)} className="space-y-4">
            <div>
              <label
                htmlFor="auth-identifier"
                className="mb-1.5 block text-sm font-bold text-ink"
              >
                Votre adresse email ou nom d’utilisateur
              </label>
              <input
                id="auth-identifier"
                type="text"
                autoCapitalize="none"
                autoCorrect="off"
                autoComplete="username"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="Ex. jean.dupont@email.fr ou jean"
                className="min-h-[54px] w-full rounded-xl border-2 border-border-warm bg-cream/60 px-4 py-3 text-lg font-semibold text-ink focus:border-forest focus:bg-white focus:outline-none"
                autoFocus
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="inline-flex min-h-[56px] w-full items-center justify-center gap-2 rounded-xl bg-forest px-6 py-3 text-lg font-bold text-white shadow-xs transition hover:bg-forest-dark disabled:opacity-60"
            >
              {loading ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                <ArrowRight className="h-5 w-5" />
              )}
              <span>Continuer</span>
            </button>
          </form>
        )}

        {step === 'unknown' && (
          <div className="space-y-5 text-center">
            <div className="rounded-2xl border-2 border-terra/40 bg-terra/5 p-5">
              <p className="text-lg font-extrabold text-ink">Compte introuvable</p>
              <p className="mt-2 text-base text-ink-muted">
                L’identifiant <span className="font-bold text-ink">{identifier.trim()}</span> n’est pas encore enregistré.
                Demandez à Loris de vous créer un compte.
              </p>
            </div>
            <button
              type="button"
              onClick={resetToIdentifier}
              className="inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl border-2 border-forest bg-white px-5 py-3 font-bold text-forest transition hover:bg-cream"
            >
              <ArrowLeft className="h-5 w-5" />
              <span>Essayer un autre identifiant</span>
            </button>
          </div>
        )}

        {step === 'login' && (
          <form onSubmit={(e) => void handleLogin(e)} className="space-y-4">
            <div className="rounded-xl bg-cream px-4 py-3 text-center">
              <p className="text-sm font-semibold text-ink-muted">Connexion au compte</p>
              <p className="text-lg font-extrabold text-ink">{displayName}</p>
            </div>

            <div>
              <label htmlFor="auth-password" className="mb-1.5 block text-sm font-bold text-ink">
                Votre mot de passe
              </label>
              <div className="relative">
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="min-h-[54px] w-full rounded-xl border-2 border-border-warm bg-cream/60 px-4 py-3 pr-14 text-lg font-semibold text-ink focus:border-forest focus:bg-white focus:outline-none"
                  autoFocus
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-2 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-lg text-ink-muted hover:bg-sand"
                  aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                >
                  {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="inline-flex min-h-[56px] w-full items-center justify-center gap-2 rounded-xl bg-forest px-6 py-3 text-lg font-bold text-white shadow-xs transition hover:bg-forest-dark disabled:opacity-60"
            >
              {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : null}
              <span>Se connecter</span>
            </button>

            <button
              type="button"
              onClick={resetToIdentifier}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-1.5 rounded-xl font-bold text-forest hover:bg-cream"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Changer d’identifiant</span>
            </button>
          </form>
        )}

        {step === 'setup' && (
          <form onSubmit={(e) => void handleSetupPassword(e)} className="space-y-4">
            <div className="rounded-2xl border-2 border-forest/30 bg-forest/5 p-4 text-center">
              <div className="mb-1 inline-flex items-center gap-1.5 text-sm font-bold text-forest">
                <KeyRound className="h-4 w-4" />
                <span>Première connexion</span>
              </div>
              <p className="text-xl font-extrabold text-ink">Bienvenue {displayName} !</p>
              <p className="mt-1 text-sm text-ink-muted">
                Choisissez votre mot de passe personnel pour accéder à votre journal.
              </p>
            </div>

            <div>
              <label htmlFor="setup-password" className="mb-1.5 block text-sm font-bold text-ink">
                Choisir un mot de passe (6 caractères min.)
              </label>
              <div className="relative">
                <input
                  id="setup-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="min-h-[54px] w-full rounded-xl border-2 border-border-warm bg-cream/60 px-4 py-3 pr-14 text-lg font-semibold text-ink focus:border-forest focus:bg-white focus:outline-none"
                  autoFocus
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-2 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-lg text-ink-muted hover:bg-sand"
                  aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                >
                  {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="setup-password-confirm"
                className="mb-1.5 block text-sm font-bold text-ink"
              >
                Confirmez votre mot de passe
              </label>
              <input
                id="setup-password-confirm"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={passwordConfirm}
                onChange={(e) => setPasswordConfirm(e.target.value)}
                placeholder="••••••••"
                className="min-h-[54px] w-full rounded-xl border-2 border-border-warm bg-cream/60 px-4 py-3 text-lg font-semibold text-ink focus:border-forest focus:bg-white focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="inline-flex min-h-[56px] w-full items-center justify-center gap-2 rounded-xl bg-terra px-6 py-3 text-lg font-bold text-white shadow-xs transition hover:bg-terra-dark disabled:opacity-60"
            >
              {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : null}
              <span>Créer mon mot de passe et entrer</span>
            </button>

            <button
              type="button"
              onClick={resetToIdentifier}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-1.5 rounded-xl font-bold text-forest hover:bg-cream"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Changer d’identifiant</span>
            </button>
          </form>
        )}

        <p className="mt-6 flex items-center justify-center gap-1.5 text-center text-xs font-semibold text-ink-muted">
          <ShieldCheck className="h-4 w-4 shrink-0 text-forest" />
          <span>Accès privé réservé aux comptes autorisés</span>
        </p>
      </div>
    </div>
  );
}
