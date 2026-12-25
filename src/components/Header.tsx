import { ArrowLeft, LogOut, Plus, Users } from 'lucide-react';
import type { AuthUser } from '../api/client';
import { CampervanIcon } from './CampervanIcon';

interface HeaderProps {
  showBack: boolean;
  user?: AuthUser | null;
  onGoHome: () => void;
  onNewTrip: () => void;
  onOpenAdmin?: () => void;
  onLogout?: () => void;
}

export function Header({
  showBack,
  user,
  onGoHome,
  onNewTrip,
  onOpenAdmin,
  onLogout,
}: HeaderProps) {
  return (
    <header className="print:hidden sticky top-0 z-40 border-b border-border-warm bg-white/95 backdrop-blur shadow-xs">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-1.5 px-2.5 py-2 sm:gap-3 sm:px-6 sm:py-3">
        <div className="flex min-w-0 items-center gap-1.5 sm:gap-3">
          {showBack && (
            <button
              type="button"
              onClick={onGoHome}
              className="inline-flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-xl border-2 border-border-warm bg-cream px-2 py-1.5 font-semibold text-ink transition hover:bg-sand sm:min-h-[46px] sm:px-3.5 sm:py-2"
              aria-label="Retour à la liste de mes voyages"
            >
              <ArrowLeft className="h-5 w-5" />
              <span className="hidden sm:inline">Mes trips</span>
            </button>
          )}
          <button
            type="button"
            onClick={onGoHome}
            className="flex shrink-0 items-center gap-1.5 rounded-xl text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-forest sm:gap-2.5"
          >
            <span
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-forest text-white shadow-xs sm:h-11 sm:w-11 ${
                showBack ? 'hidden sm:flex' : ''
              }`}
            >
              <CampervanIcon className="h-5 w-5 sm:h-7 sm:w-7" />
            </span>
            <span className="shrink-0 whitespace-nowrap text-lg font-extrabold tracking-tight text-forest sm:text-2xl">
              LorgaTrip
            </span>
          </button>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {user && (
            <span className="hidden md:inline-flex items-center rounded-lg bg-cream px-2.5 py-1.5 text-sm font-bold text-ink-muted">
              {user.displayName}
            </span>
          )}

          {user?.role === 'admin' && onOpenAdmin && (
            <button
              type="button"
              onClick={onOpenAdmin}
              className="inline-flex min-h-[42px] min-w-[42px] shrink-0 items-center justify-center gap-1.5 rounded-xl border-2 border-forest bg-white px-2 py-1.5 text-sm font-bold text-forest transition hover:bg-cream sm:min-h-[44px] sm:px-3.5 sm:py-2"
              title="Gérer les comptes"
              aria-label="Gérer les comptes"
            >
              <Users className="h-5 w-5" />
              <span className="hidden sm:inline">Comptes</span>
            </button>
          )}

          <button
            type="button"
            onClick={onNewTrip}
            className="inline-flex min-h-[42px] min-w-[42px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-forest px-2.5 py-1.5 text-sm font-bold text-white shadow-xs transition hover:bg-forest-dark active:scale-[0.98] sm:min-h-[44px] sm:gap-2 sm:px-4 sm:py-2.5"
            aria-label="Nouveau trip"
            title="Nouveau trip"
          >
            <Plus className="h-5 w-5" />
            <span className="hidden sm:inline">Nouveau trip</span>
            {!showBack && <span className="sm:hidden">Nouveau</span>}
          </button>

          {user && onLogout && (
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex min-h-[42px] min-w-[42px] shrink-0 items-center justify-center rounded-xl border-2 border-border-warm bg-cream px-2 py-1.5 text-ink transition hover:bg-sand sm:min-h-[44px] sm:min-w-[44px] sm:px-2.5 sm:py-2"
              title={`Se déconnecter (${user.displayName})`}
              aria-label="Se déconnecter"
            >
              <LogOut className="h-5 w-5" />
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
