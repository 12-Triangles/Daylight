// Shared Firestore listener helper for screens, local-first (T-44).
import { onSnapshot, queryEqual, type Query } from 'firebase/firestore';

type Row<T> = T & { id: string };

export interface CacheOptions<T> {
  /** Paint only a copy saved for this same scope (a date, a list id); others are skipped. */
  scope?: string;
  /** A terminal listener error before any cached or live rows arrived. */
  onUnavailable?: () => void;
  /** Which rows to save, e.g. events in the range the screen shows. What's shown is untouched. */
  keep?: (row: Row<T>) => boolean;
}

/** How long a listener outlives its last screen. A tab switch back within this paints from
 *  memory with no localStorage parse and no new Firestore target (the board's idle return
 *  sends it Home every 2 minutes, so 5 covers a round trip through the tabs). */
export const LINGER_MS = 5 * 60_000;

/** One Firestore listener per `key|scope`, shared by every screen watching it. Subscribers
 *  get the same rows array: none may mutate it beyond a stable re-sort. */
interface Entry {
  q: Query;
  rows: unknown[] | null;
  /** `rows` came from a snapshot (not the localStorage copy). */
  live: boolean;
  unavailable: boolean;
  subscribers: Set<(rows: never[] | null) => void>;
  unsub: () => void;
  linger?: ReturnType<typeof setTimeout>;
}
const entries = new Map<string, Entry>();

/** Live rows of `q` (with their doc `id`). Paints at once from memory when another screen
 *  watched the same query recently, else from the localStorage copy under `key`, then from
 *  Firestore; every server snapshot replaces the copy. A denied or failed listener keeps the
 *  last rows: DESIGN.md says errors are never dialogs. Returns unsubscribe. */
export function watch<T>(
  key: `ml:${string}`,
  q: Query,
  into: (rows: Row<T>[]) => void,
  { scope, keep, onUnavailable }: CacheOptions<T> = {},
): () => void {
  const receive = (rows: Row<T>[] | null) => (rows === null ? onUnavailable?.() : into(rows));
  const id = `${key}|${scope ?? ''}`;
  let entry = entries.get(id);
  if (entry && !queryEqual(entry.q, q)) {
    // Same key, new query (a range moved). Replace an idle listener; a busy one belongs to
    // another screen, so this caller gets its own unshared listener.
    if (entry.subscribers.size) {
      const own = listen(key, q, receive, scope, keep);
      if (own.rows) into(own.rows as Row<T>[]);
      return own.unsub;
    }
    close(id, entry);
    entry = undefined;
  }
  const e =
    entry ??
    listen<T>(
      key,
      q,
      (rows) => e.subscribers.forEach((f) => f(rows as never[] | null)),
      scope,
      keep,
    );
  entries.set(id, e);
  clearTimeout(e.linger);
  if (e.rows) into(e.rows as Row<T>[]);
  else if (e.unavailable) receive(null);
  e.subscribers.add(receive);
  return () => {
    e.subscribers.delete(receive);
    if (!e.subscribers.size) e.linger = setTimeout(() => close(id, e), LINGER_MS);
  };
}

function listen<T>(
  key: string,
  q: Query,
  into: (rows: Row<T>[] | null) => void,
  scope: string | undefined,
  keep: ((row: Row<T>) => boolean) | undefined,
): Entry {
  // The caller paints `rows` (the localStorage copy) itself, once it is subscribed.
  const entry: Entry = {
    q,
    rows: read<Row<T>>(key, scope),
    live: false,
    unavailable: false,
    subscribers: new Set(),
    unsub: () => undefined,
  };
  entry.unsub = onSnapshot(
    q,
    // Metadata changes too: a server answer that matches the persistent cache changes no
    // docs, and without this flag Firestore never raises the fromCache=false snapshot.
    { includeMetadataChanges: true },
    (s) => {
      const rows = s.docs.map((d) => ({ ...(d.data() as T), id: d.id }));
      if (!s.metadata.fromCache) save(key, { scope, rows: keep ? rows.filter(keep) : rows });
      // A metadata-only snapshot (cache → server, same docs) would only re-render the screen.
      if (entry.live && s.docChanges().length === 0) return;
      entry.rows = rows;
      entry.live = true;
      into(rows);
    },
    () => {
      if (entry.rows === null) {
        entry.unavailable = true;
        into(null);
      }
    },
  );
  return entry;
}

function close(id: string, entry: Entry): void {
  clearTimeout(entry.linger);
  entry.unsub();
  if (entries.get(id) === entry) entries.delete(id);
}

/** Phone sign-out: forget every saved copy, so the next account starts clean. */
export function clearCache(): void {
  entries.forEach((entry, id) => close(id, entry)); // lingering listeners hold this family's rows too
  try {
    const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i));
    keys.forEach((k) => k?.startsWith('ml:') && localStorage.removeItem(k));
  } catch {
    /* storage blocked: nothing was saved either */
  }
}

// A full quota, blocked storage or bad JSON all mean "no cache": Firestore still delivers.
function read<R>(key: string, scope: string | undefined): R[] | null {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null') as {
      scope?: string;
      /** A terminal listener error before any cached or live rows arrived. */
      onUnavailable?: () => void;
      rows?: R[];
    } | null;
    return saved && saved.scope === scope && Array.isArray(saved.rows) ? saved.rows : null;
  } catch {
    return null;
  }
}

function save(key: string, value: object): void {
  try {
    localStorage.setItem(key, JSON.stringify(value, isoStamps));
  } catch {
    /* QuotaExceededError: carry on uncached */
  }
}

/** Firestore Timestamps save as ISO strings, the form the seed uses and `stampMs` reads.
 *  The replacer sees toJSON()'s output, so it checks the raw value on `this`. */
function isoStamps(this: Record<string, unknown>, k: string, v: unknown): unknown {
  const raw = this[k] as { toDate?: () => Date } | null;
  return typeof raw?.toDate === 'function' ? raw.toDate().toISOString() : v;
}
