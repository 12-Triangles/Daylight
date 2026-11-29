// The photo screensaver's album pages: a portrait photo shows alone; two landscape photos in a
// row share a page, stacked, so the portrait board isn't two-thirds empty (DESIGN.md Screensaver).

/** How long each page shows; the rays in the caption band count it down. */
export const PAGE_EVERY_MS = 5_000;

/** A decoded photo's natural size; null when it can't be drawn (dead link, HEIC). */
export type Size = { w: number; h: number } | null;

/** One page: the photo indexes on it, in order, with their sizes, and where the next page
 *  starts. */
export interface Page {
  photos: { i: number; w: number; h: number }[];
  next: number;
}

/** Square counts as portrait: it would sit small in half a page. */
export const isWide = (s: { w: number; h: number }) => s.w > s.h;

/**
 * The page starting at `from` in a list of `len` photos. `load` decodes a photo (the caller
 * caches); photos that can't load are skipped. `hint` is an optional known size from the
 * list, so a portrait partner isn't decoded just to be passed over. Null when nothing loads.
 */
export async function nextPage(
  len: number,
  from: number,
  load: (i: number) => Promise<Size>,
  hint: (i: number) => Size = () => null,
): Promise<Page | null> {
  for (let k = 0; k < len; k++) {
    const i = (from + k) % len;
    const a = await load(i);
    if (!a) continue;
    const solo: Page = { photos: [{ i, ...a }], next: (i + 1) % len };
    const j = (i + 1) % len;
    if (!isWide(a) || j === i) return solo;
    const known = hint(j);
    if (known && !isWide(known)) return solo;
    const b = await load(j);
    if (!b || !isWide(b)) return solo; // the partner gets its own turn next
    return {
      photos: [
        { i, ...a },
        { i: j, ...b },
      ],
      next: (j + 1) % len,
    };
  }
  return null;
}
