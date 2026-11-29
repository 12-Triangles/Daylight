import { describe, expect, it } from 'vitest';
import { nextPage, type Size } from './saver-logic.js';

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
