// Phone Settings → Screensaver photos: iOS hands over HEIC when it skips its own conversion
// (Files app, some multi-selects). Storage rules and TinyPNG take JPEG/PNG/WebP only, so the
// phone re-encodes anything else as JPEG before upload. Safari decodes HEIC natively.

const READY = new Set(['image/jpeg', 'image/png', 'image/webp']);
/** Long edge after conversion: above TinyPNG's 1440×2560 fit, under iOS's ~16.7 MP canvas cap. */
const MAX_EDGE = 2560;

/** Scale (w, h) down so the long edge is at most `max`; never up. */
export function fitSize(w: number, h: number, max: number): { w: number; h: number } {
  const k = Math.min(1, max / Math.max(w, h));
  return { w: Math.round(w * k), h: Math.round(h * k) };
}

/**
 * The file as something Storage accepts. If the browser can't decode it, the original goes
 * through unchanged and the Storage rule's rejection names the allowed types.
 */
export async function toUploadable(file: File): Promise<Blob> {
  if (READY.has(file.type)) return file;
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const { w, h } = fitSize(img.naturalWidth, img.naturalHeight, MAX_EDGE);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    canvas.getContext('2d')?.drawImage(img, 0, 0, w, h);
    const jpeg = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/jpeg', 0.9));
    return jpeg ?? file;
  } catch {
    return file;
  } finally {
    URL.revokeObjectURL(url);
  }
}
