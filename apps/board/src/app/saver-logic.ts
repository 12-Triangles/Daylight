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

/** Shuffle's upcoming photos, by id. */
export interface Deck {
  /** The photo list it was dealt from; a different list deals afresh. */
  of: string;
  ids: string[];
}

/**
 * The deck topped up to at least one whole round of `ids`, so every photo shows once before any
 * repeats and a page always has its next photo to pair with. A round never opens with the photo
 * before it (`last`: the one on screen). An added or deleted photo deals a fresh deck, so a new
 * upload shows within one round. `rand` is Math.random, or a fixed one in tests.
 */
export function deal(
  deck: Deck | null,
  ids: readonly string[],
  last?: string,
  rand: () => number = Math.random,
): Deck {
  const of = ids.join();
  const up = deck?.of === of ? [...deck.ids] : [];
  while (up.length < ids.length) {
    const pool = [...ids];
    const round: string[] = [];
    while (pool.length) round.push(...pool.splice(Math.floor(rand() * pool.length), 1));
    const repeats = round[0] === (up[up.length - 1] ?? last);
    up.push(...(repeats ? [...round.slice(1), ...round.slice(0, 1)] : round));
  }
  return { of, ids: up };
}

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
