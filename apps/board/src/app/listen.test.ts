import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Query } from 'firebase/firestore';

// One fake listener: tests push snapshots through `emit` (the latest listener) and count
// opens and closes. `changed` defaults to every doc; 0 is a metadata-only snapshot.
type Emit = (docs: { id: string; data: object }[], fromCache: boolean, changed?: number) => void;
let emit: Emit = () => undefined;
let fail: () => void;
let opened = 0;
let closed = 0;
vi.mock('firebase/firestore', () => ({
  queryEqual: (a: unknown, b: unknown) => a === b,
  onSnapshot: (_q: unknown, _opts: unknown, next: (s: unknown) => void, error: () => void) => {
    fail = error;
    opened++;
    emit = (docs, fromCache, changed = docs.length) =>
      next({
        docs: docs.map((d) => ({ id: d.id, data: () => d.data })),
        docChanges: () => docs.slice(0, changed),
        metadata: { fromCache },
      });
    return () => void closed++;
  },
}));
const { clearCache, LINGER_MS, watch } = await import('./listen');

const q = {} as Query;
let store: Map<string, string>;
let full = false;

beforeEach(() => {
  store = new Map();
  full = false;
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (full) throw new DOMException('full', 'QuotaExceededError');
      store.set(k, v);
    },
    removeItem: (k: string) => store.delete(k),
    key: (i: number) => [...store.keys()][i] ?? null,
    get length() {
      return store.size;
    },
  });
  clearCache(); // drop listeners shared from the last test
  opened = closed = 0;
});

describe('watch', () => {
  it('paints the cached rows before any snapshot', () => {
    store.set('ml:test', JSON.stringify({ rows: [{ id: 'a', n: 1 }] }));
    const into = vi.fn();
    watch('ml:test', q, into);
    expect(into).toHaveBeenCalledWith([{ id: 'a', n: 1 }]);
  });

  it('reports a cold listener failure to current and returning screens, preserving cached rows', () => {
    const unavailable = vi.fn();
    const rows = vi.fn();
    watch('ml:test', q, rows, { onUnavailable: unavailable });
    fail();
    watch('ml:test', q, rows, { onUnavailable: unavailable });
    expect(unavailable).toHaveBeenCalledTimes(2);
    expect(rows).not.toHaveBeenCalled();
    store.set('ml:cached', JSON.stringify({ rows: [] }));
    watch('ml:cached', q, rows, { onUnavailable: unavailable });
    fail();
    expect(unavailable).toHaveBeenCalledTimes(2);
    expect(rows).toHaveBeenCalledWith([]);
  });

  it('skips a copy saved for another scope, and bad JSON', () => {
    store.set('ml:day', JSON.stringify({ scope: '2026-11-17', rows: [{ id: 'a' }] }));
    store.set('ml:bad', '{nope');
    const into = vi.fn();
    watch('ml:day', q, into, { scope: '2026-11-18' });
    watch('ml:bad', q, into);
    expect(into).not.toHaveBeenCalled();
  });

  it('a server snapshot overwrites the cache; a cache snapshot does not', () => {
    store.set('ml:test', JSON.stringify({ rows: [{ id: 'old' }] }));
    const into = vi.fn();
    watch<{ n: number }>('ml:test', q, into, { keep: (r) => r.n < 5 });
    emit([{ id: 'local', data: { n: 1 } }], true);
    expect(store.get('ml:test')).toContain('old');
    emit(
      [
        { id: 'b', data: { n: 2 } },
        { id: 'far', data: { n: 9 } },
      ],
      false,
    );
    expect(into).toHaveBeenLastCalledWith([
      { id: 'b', n: 2 },
      { id: 'far', n: 9 },
    ]);
    // `keep` caps only what is saved, never what is shown.
    expect(JSON.parse(store.get('ml:test') ?? '')).toEqual({ rows: [{ id: 'b', n: 2 }] });
  });

  it('saves Firestore Timestamps as ISO strings', () => {
    const at = new Date('2026-11-18T12:00:00Z');
    watch('ml:test', q, vi.fn());
    emit([{ id: 'a', data: { updatedAt: { toDate: () => at, toJSON: () => ({}) } } }], false);
    expect(JSON.parse(store.get('ml:test') ?? '')).toEqual({
      rows: [{ id: 'a', updatedAt: '2026-11-18T12:00:00.000Z' }],
    });
  });

  it('a quota error is harmless', () => {
    full = true;
    const into = vi.fn();
    watch('ml:test', q, into);
    expect(() => emit([{ id: 'a', data: {} }], false)).not.toThrow();
    expect(into).toHaveBeenCalledWith([{ id: 'a' }]);
  });

  it('clearCache removes only ml: keys', () => {
    store.set('ml:a', '{}');
    store.set('ml:b', '{}');
    store.set('timers', '[]');
    clearCache();
    expect([...store.keys()]).toEqual(['timers']);
  });

  it('a second screen on the same query paints from memory and shares the listener', () => {
    const first = watch('ml:test', q, vi.fn());
    emit([{ id: 'a', data: { n: 1 } }], false);
    first();
    const into = vi.fn();
    watch('ml:test', q, into);
    expect(into).toHaveBeenCalledWith([{ id: 'a', n: 1 }]);
    expect(opened).toBe(1);
    expect(closed).toBe(0);
  });

  it('closes the listener only after it lingers unwatched', () => {
    vi.useFakeTimers();
    try {
      const stop = watch('ml:test', q, vi.fn());
      stop();
      vi.advanceTimersByTime(LINGER_MS - 1);
      expect(closed).toBe(0);
      vi.advanceTimersByTime(1);
      expect(closed).toBe(1);
      watch('ml:test', q, vi.fn());
      expect(opened).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('a changed query replaces an idle listener; a busy one is left alone', () => {
    const q2 = {} as Query;
    const q3 = {} as Query;
    watch('ml:test', q, vi.fn())();
    watch('ml:test', q2, vi.fn()); // q's listener was idle: closed and replaced
    expect([opened, closed]).toEqual([2, 1]);
    const stop = watch('ml:test', q3, vi.fn()); // q2 is still watched: q3 gets its own
    expect([opened, closed]).toEqual([3, 1]);
    stop();
    expect(closed).toBe(2);
  });

  it('skips a metadata-only snapshot once rows are live', () => {
    const into = vi.fn();
    watch('ml:test', q, into);
    emit([{ id: 'a', data: {} }], true);
    emit([{ id: 'a', data: {} }], false, 0);
    expect(into).toHaveBeenCalledTimes(1);
    expect(store.get('ml:test')).toContain('"a"'); // the server answer is still saved
  });

  it('clearCache closes lingering listeners', () => {
    watch('ml:test', q, vi.fn())();
    clearCache();
    expect(closed).toBe(1);
    const into = vi.fn();
    watch('ml:test', q, into);
    expect(opened).toBe(2);
    expect(into).not.toHaveBeenCalled();
  });
});
