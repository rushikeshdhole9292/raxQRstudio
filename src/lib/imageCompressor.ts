const SAFE_RASTER_DATA_URL_RE = /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/;
export const MAX_FIRESTORE_MEDIA_CHARS = 450000;
const TARGET_COMPRESSED_CHARS = 320000;

export function isSafeRasterDataUrl(value: string): boolean {
  return (
    value.length <= MAX_FIRESTORE_MEDIA_CHARS &&
    SAFE_RASTER_DATA_URL_RE.test(value)
  );
}

export async function compressImageFileToDataUrl(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose a PNG, JPG, or WebP image file.');
  }
  if (file.type === 'image/svg+xml') {
    throw new Error('SVG files are not permitted. Please upload PNG, JPG, or WebP.');
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error('Image file must be under 10 MB.');
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Invalid or corrupted image file.'));
    image.src = rawDataUrl;
  });

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Unable to initialize image processor.');
  }

  const maxSides = [1200, 960, 720, 512];
  const qualities = [0.82, 0.72, 0.62, 0.5];
  const mimeCandidates = ['image/webp', 'image/jpeg'];

  for (const maxSide of maxSides) {
    const ratio = Math.min(1, maxSide / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const targetW = Math.max(1, Math.round((img.naturalWidth || 1) * ratio));
    const targetH = Math.max(1, Math.round((img.naturalHeight || 1) * ratio));
    canvas.width = targetW;
    canvas.height = targetH;
    ctx.clearRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    for (const mime of mimeCandidates) {
      for (const quality of qualities) {
        const candidate = canvas.toDataURL(mime, quality);
        if (candidate.length <= TARGET_COMPRESSED_CHARS && isSafeRasterDataUrl(candidate)) {
          return candidate;
        }
      }
    }
  }

  // Final compact fallback
  canvas.width = Math.max(1, Math.min(400, img.naturalWidth || 400));
  canvas.height = Math.max(
    1,
    Math.round(canvas.width * ((img.naturalHeight || 400) / Math.max(1, img.naturalWidth || 400)))
  );
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const finalCandidate = canvas.toDataURL('image/jpeg', 0.5);
  if (!isSafeRasterDataUrl(finalCandidate)) {
    throw new Error('Image is still too large after compression. Please select a smaller image.');
  }
  return finalCandidate;
}
