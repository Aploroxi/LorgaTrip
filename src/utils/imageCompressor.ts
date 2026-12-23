function isHeicFile(file: File): boolean {
  const type = (file.type || '').toLowerCase();
  const name = (file.name || '').toLowerCase();
  return (
    type === 'image/heic' ||
    type === 'image/heif' ||
    type === 'image/heic-sequence' ||
    type === 'image/heif-sequence' ||
    name.endsWith('.heic') ||
    name.endsWith('.heif')
  );
}

async function convertHeicIfNeeded(file: File): Promise<Blob> {
  if (!isHeicFile(file)) {
    return file;
  }
  const mod = await import('heic2any');
  const heic2any = mod.default ?? mod;
  const converted = await heic2any({
    blob: file,
    toType: 'image/jpeg',
    quality: 0.85,
  });
  return Array.isArray(converted) ? converted[0] : converted;
}

export async function compressImageFile(
  file: File,
  maxDimension = 1600,
  quality = 0.78
): Promise<string> {
  const heic = isHeicFile(file);
  if (!heic && !file.type.startsWith('image/')) {
    throw new Error('Veuillez sélectionner une image (photo JPEG, PNG, HEIC…).');
  }

  let sourceBlob: Blob;
  try {
    sourceBlob = await convertHeicIfNeeded(file);
  } catch {
    throw new Error('Impossible de convertir cette photo HEIC. Essayez une autre photo.');
  }

  const objectUrl = URL.createObjectURL(sourceBlob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Impossible de lire cette photo.'));
      el.src = objectUrl;
    });

    const { naturalWidth: w, naturalHeight: h } = img;
    let targetW = w;
    let targetH = h;

    if (w > maxDimension || h > maxDimension) {
      if (w >= h) {
        targetW = maxDimension;
        targetH = Math.round((h / w) * maxDimension);
      } else {
        targetH = maxDimension;
        targetW = Math.round((w / h) * maxDimension);
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, targetW);
    canvas.height = Math.max(1, targetH);
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Impossible de préparer la photo sur cet appareil.');
    }
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', quality);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
