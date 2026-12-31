import { describe, expect, it } from 'vitest';
import { deal, nextPage, type Size } from './saver-logic.js';

const P = { w: 3, h: 4 };
const L = { w: 4, h: 3 };
/** A loader over fixed sizes that records which photos it decoded. */
function loader(sizes: Size[]) {
  const seen: number[] = [];
  return { seen, load: async (i: number) => (seen.push(i), sizes[i] ?? null) };
}
const ids = (p: Awaited<ReturnType<typeof nextPage>>) => p && [p.photos.map((x) => x.i), p.next];

describe('nextPage', () => {
  it('shows portrait photos one at a time', async () => {
    const { load } = loader([P, P, P]);
    expect(ids(await nextPage(3, 0, load))).toEqual([[0], 1]);
    expect(ids(await nextPage(3, 2, load))).toEqual([[2], 0]);
  });

  it('pairs two landscape photos in a row', async () => {
    const { load } = loader([L, L, L, L]);
    expect(ids(await nextPage(4, 0, load))).toEqual([[0, 1], 2]);
    expect(ids(await nextPage(4, 2, load))).toEqual([[2, 3], 0]);
  });

  it('wraps a trailing landscape photo onto the first one', async () => {
    const { load } = loader([L, L, L]);
    expect(ids(await nextPage(3, 2, load))).toEqual([[2, 0], 1]);
  });

  it('leaves a landscape photo alone when the next is portrait, which then gets its turn', async () => {
    const { load } = loader([L, P, L]);
    expect(ids(await nextPage(3, 0, load))).toEqual([[0], 1]);
    expect(ids(await nextPage(3, 1, load))).toEqual([[1], 2]);
  });

  it('shows a single photo alone, landscape or not', async () => {
    expect(ids(await nextPage(1, 0, loader([L]).load))).toEqual([[0], 0]);
  });

  it('skips photos that cannot load, and a dead partner', async () => {
    const { load } = loader([null, L, null, P]);
    expect(ids(await nextPage(4, 0, load))).toEqual([[1], 2]);
    expect(await nextPage(2, 0, loader([null, null]).load)).toBeNull();
  });

  it('does not decode a partner the list already says is portrait', async () => {
    const { load, seen } = loader([L, P]);
    const hint = (i: number) => [L, P][i] ?? null;
    expect(ids(await nextPage(2, 0, load, hint))).toEqual([[0], 1]);
    expect(seen).toEqual([0]);
  });
});

describe('deal', () => {
  const all = ['a', 'b', 'c', 'd', 'e'];
  /** A repeatable Math.random. */
  const seeded = (s: number) => () => (s = (s * 16807) % 2147483647) / 2147483647;

  it('deals every photo once per round, never the same one twice in a row', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const rand = seeded(seed);
      let deck = deal(null, all, 'a', rand);
      const shown: string[] = ['a'];
      for (let n = 0; n < 20; n++) {
        deck = deal(deck, all, shown[shown.length - 1], rand);
        shown.push(deck.ids[0] ?? '');
        deck = { ...deck, ids: deck.ids.slice(1) };
      }
      expect(shown.every((id, i) => id !== shown[i - 1])).toBe(true);
      for (let r = 1; r < shown.length; r += 5) expect(shown.slice(r, r + 5).sort()).toEqual(all);
    }
  });

  it('changes the order from round to round', () => {
    const rand = seeded(7);
    const rounds = new Set(Array.from({ length: 20 }, () => deal(null, all, '', rand).ids.join()));
    expect(rounds.size).toBeGreaterThan(5);
  });

  it('keeps what is still to come, and deals afresh when the photos change', () => {
    const deck = deal(null, all);
    expect(deal(deck, all)).toEqual(deck);
    const fresh = deal(deck, ['new', 'a', 'b']);
    expect([...fresh.ids].sort()).toEqual(['a', 'b', 'new']);
  });

  it('copes with one photo, or none', () => {
    expect(deal(null, ['a'], 'a').ids).toEqual(['a']);
    expect(deal(null, []).ids).toEqual([]);
  });
});
