// Phone Settings → Screensaver photos (T-55): the words the upload queue shows.
// Uploads run one at a time (TinyPNG is the slow part), so the status names the file in hand.

export const MAX_PHOTOS = 200;
/** What the picker offers. HEIC/HEIF are re-encoded as JPEG on the phone (photo-convert.ts). */
export const ACCEPT = 'image/jpeg,image/png,image/webp,image/heic,image/heif';

export type Phase = 'uploading' | 'optimizing';

export function progressText(phase: Phase, at: number, total: number): string {
  const verb = phase === 'uploading' ? 'Uploading' : 'Optimizing';
  return total > 1 ? `${verb} ${at} of ${total}…` : `${verb}…`;
}

export const countText = (n: number): string => `${n} of ${MAX_PHOTOS}`;

/** How many of `picked` still fit, so a big pick stops at the cap instead of erroring per file. */
export const room = (have: number, picked: number): number =>
  Math.max(0, Math.min(picked, MAX_PHOTOS - have));

/** The summary after a run: how many went in and the first problem, if any. */
export function doneText(added: number, failed: string[], skipped: number): string {
  const parts: string[] = [];
  if (added) parts.push(added === 1 ? 'Added 1 photo.' : `Added ${added} photos.`);
  if (skipped) parts.push(`${skipped} didn’t fit: the screensaver holds ${MAX_PHOTOS}.`);
  if (failed[0])
    parts.push(failed.length > 1 ? `${failed[0]} (${failed.length} failed)` : failed[0]);
  return parts.join(' ');
}

const CALLABLE_TEXT = new Set([
  'functions/resource-exhausted',
  'functions/invalid-argument',
  'functions/permission-denied',
]);

/** A Storage or callable error as one sentence for the person holding the phone. */
export function errorText(code: string, message: string): string {
  if (CALLABLE_TEXT.has(code)) return message; // addPhoto already wrote it for people
  if (code === 'storage/unauthorized')
    return 'That file can’t be used: JPEG, PNG or WebP under 20 MB.';
  return 'Couldn’t reach Daylight. Try again.';
}
