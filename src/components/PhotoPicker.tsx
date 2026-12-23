import { useRef, useState } from 'react';
import { Camera, ImagePlus, Loader2, Trash2 } from 'lucide-react';
import { compressImageFile } from '../utils/imageCompressor';

interface PhotoPickerProps {
  photoDataUrl: string | null;
  onChange: (dataUrl: string | null) => void;
}

export function PhotoPicker({ photoDataUrl, onChange }: PhotoPickerProps) {
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFileSelected = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setLoading(true);
    try {
      const compressed = await compressImageFile(file);
      onChange(compressed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible d’ajouter cette photo.');
    } finally {
      setLoading(false);
      if (galleryInputRef.current) galleryInputRef.current.value = '';
      if (cameraInputRef.current) cameraInputRef.current.value = '';
    }
  };

  return (
    <div className="space-y-2 print:space-y-0 print:flex print:flex-1 print:min-h-0 print:flex-col">
      {/* Champs fichier cachés */}
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*,.heic,.heif"
        className="hidden"
        onChange={(e) => handleFileSelected(e.target.files?.[0])}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*,.heic,.heif"
        capture="environment"
        className="hidden"
        onChange={(e) => handleFileSelected(e.target.files?.[0])}
      />

      {photoDataUrl ? (
        <div className="overflow-hidden rounded-xl border-2 border-border-warm bg-sand print:relative print:flex-1 print:min-h-0 print:w-full print:overflow-hidden print:rounded-lg print:border print:border-[#9E9689] print:bg-white">
          <img
            src={photoDataUrl}
            alt="Photo du jour"
            className="print-photo-frame block max-h-[380px] w-full object-cover print:absolute print:inset-0 print:h-full print:w-full print:max-h-none print:object-contain print:object-center"
          />
          <div className="print:hidden flex flex-wrap gap-2.5 border-t border-border-warm bg-cream p-3">
            <button
              type="button"
              onClick={() => galleryInputRef.current?.click()}
              disabled={loading}
              className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl border-2 border-forest bg-white px-3.5 py-2 font-bold text-forest transition hover:bg-sand disabled:opacity-60"
            >
              <ImagePlus className="h-5 w-5" />
              <span>Changer</span>
            </button>
            <button
              type="button"
              onClick={() => cameraInputRef.current?.click()}
              disabled={loading}
              className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl border-2 border-border-warm bg-white px-3.5 py-2 font-bold text-ink transition hover:bg-sand disabled:opacity-60"
            >
              <Camera className="h-5 w-5" />
              <span>Reprendre</span>
            </button>
            <button
              type="button"
              onClick={() => onChange(null)}
              disabled={loading}
              className="inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl border-2 border-red-300 bg-white px-3.5 py-2 font-bold text-red-700 transition hover:bg-red-50 disabled:opacity-60"
              aria-label="Retirer la photo"
            >
              <Trash2 className="h-5 w-5" />
              <span>Retirer</span>
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="hidden print:block print:flex-1 print:min-h-0" aria-hidden="true" />
          <div className="print:hidden flex flex-col items-center justify-center gap-4 rounded-xl border-2 border-dashed border-border-warm bg-cream/70 px-4 py-8 text-center">
          <div className="text-base font-bold text-ink-muted">Photo du jour</div>
          {loading ? (
            <div className="flex items-center gap-2.5 font-semibold text-forest">
              <Loader2 className="h-6 w-6 animate-spin" />
              <span>Préparation de la photo…</span>
            </div>
          ) : (
            <div className="flex w-full max-w-md flex-col gap-3 sm:flex-row">
              <button
                type="button"
                onClick={() => galleryInputRef.current?.click()}
                className="inline-flex min-h-[52px] flex-1 items-center justify-center gap-2 rounded-xl bg-forest px-4 py-3 font-bold text-white shadow-xs transition hover:bg-forest-dark"
              >
                <ImagePlus className="h-5 w-5 shrink-0" />
                <span>Choisir une photo</span>
              </button>
              <button
                type="button"
                onClick={() => cameraInputRef.current?.click()}
                className="inline-flex min-h-[52px] flex-1 items-center justify-center gap-2 rounded-xl border-2 border-forest bg-white px-4 py-3 font-bold text-forest transition hover:bg-sand"
              >
                <Camera className="h-5 w-5 shrink-0" />
                <span>Prendre une photo</span>
              </button>
            </div>
          )}
          <p className="text-sm text-ink-muted">
            La photo est automatiquement allégée pour tenir facilement dans votre téléphone.
          </p>
        </div>
        </>
      )}

      {error && (
        <p className="print:hidden rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700 border border-red-200">
          {error}
        </p>
      )}
    </div>
  );
}
