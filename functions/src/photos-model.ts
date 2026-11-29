// Pure part of the photo screensaver (T-55): phone uploads → TinyPNG → Storage → `photos/list`.
// The phone puts the original at `uploads/{uid}/{id}` (storage.rules), `addPhoto` optimizes it
// into `photos/{id}.jpg` and adds its download URL to the list the board reads.

/** The screensaver needs a few dozen, not the whole archive. */
export const MAX_PHOTOS = 200;
/** The board: a 27" portrait panel. */
export const BOARD = { width: 1440, height: 2560 } as const;

export interface PhotoEntry {
  id: string;
  url: string;
}

/** The photo id an upload path names, or null unless it is the caller's own `uploads/{uid}/{id}`. */
export function uploadId(path: unknown, uid: string): string | null {
  if (typeof path !== 'string') return null;
  const m = /^uploads\/([^/]+)\/([\w-]{1,64})$/.exec(path);
  return m && m[1] === uid ? (m[2] ?? null) : null;
}

/** The list with `entry` first (newest first), or null when the screensaver is full. */
export function addToList(list: readonly PhotoEntry[], entry: PhotoEntry): PhotoEntry[] | null {
  const rest = list.filter((p) => p.id !== entry.id);
  return rest.length >= MAX_PHOTOS ? null : [entry, ...rest];
}

export const removeFromList = (list: readonly PhotoEntry[], id: string): PhotoEntry[] =>
  list.filter((p) => p.id !== id);

/**
 * What to ask TinyPNG for after its shrink step: resize only when bigger than the board (so a
 * small photo is never scaled up), convert only when not already JPEG. JPEG has no alpha, so a
 * transparent PNG gets the screensaver's black behind it. Null = the shrunk file as it is.
 */
export function tinyOptions(out: { width: number; height: number; type: string }) {
  const resize = out.width > BOARD.width || out.height > BOARD.height;
  const convert = out.type !== 'image/jpeg';
  if (!resize && !convert) return null;
  return {
    ...(resize && { resize: { method: 'fit', ...BOARD } }),
    ...(convert && { convert: { type: 'image/jpeg' }, transform: { background: 'black' } }),
  };
}

/** A TinyPNG HTTP failure as the callable's error code and the phone's message. */
export function tinyError(status: number): {
  code: 'resource-exhausted' | 'invalid-argument' | 'unavailable';
  message: string;
} {
  if (status === 429)
    return {
      code: 'resource-exhausted',
      message: 'TinyPNG’s monthly limit is used up. Try again next month.',
    };
  if (status === 400 || status === 415)
    return { code: 'invalid-argument', message: 'That file type can’t be used.' };
  return { code: 'unavailable', message: 'Couldn’t optimize that photo. Try again.' };
}
