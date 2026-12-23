interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  secondaryLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onSecondary?: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirmer',
  secondaryLabel,
  cancelLabel = 'Annuler',
  danger = false,
  onConfirm,
  onSecondary,
  onCancel,
}: ConfirmDialogProps) {
  if (!open) return null;

  return (
    <div
      className="print:hidden fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
    >
      <div className="w-full max-w-md rounded-2xl border-2 border-border-warm bg-white p-6 shadow-xl">
        <h2 id="confirm-dialog-title" className="text-xl font-extrabold text-ink">
          {title}
        </h2>
        <p className="mt-3 text-base text-ink-muted leading-relaxed">{message}</p>

        <div className="mt-6 flex flex-col gap-3">
          <button
            type="button"
            onClick={onConfirm}
            className={`min-h-[50px] w-full rounded-xl px-4 py-2.5 font-bold text-white transition ${
              danger
                ? 'bg-red-700 hover:bg-red-800'
                : 'bg-forest hover:bg-forest-dark'
            }`}
          >
            {confirmLabel}
          </button>

          {secondaryLabel && onSecondary && (
            <button
              type="button"
              onClick={onSecondary}
              className="min-h-[50px] w-full rounded-xl border-2 border-forest bg-white px-4 py-2.5 font-bold text-forest transition hover:bg-cream"
            >
              {secondaryLabel}
            </button>
          )}

          <button
            type="button"
            onClick={onCancel}
            className="min-h-[48px] w-full rounded-xl border-2 border-border-warm bg-cream px-4 py-2.5 font-semibold text-ink transition hover:bg-sand"
          >
            {cancelLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
