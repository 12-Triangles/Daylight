// The write-back job lifecycle shared by every device-write trigger (docs/architecture.md §3.2):
// skip until Google is set up, run the work, retry with backoff inside RETRY_WINDOW_MS, then give
// up, mark the doc `error` and record it on syncStatus/writeback. Triggers supply only the work.
import { getApps, initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore, type Firestore } from 'firebase-admin/firestore';
import { GOOGLE_SECRETS, isAuthRevoked } from '../google/client.ts';
import { sheetId } from '../sync/sheets.ts';
import { isPermanent, RETRY_WINDOW_MS } from './rows.ts';

export const opts = { retry: true, secrets: GOOGLE_SECRETS };

/**
 * No sheet id means Google isn't set up for this project (the emulator, a fresh deploy):
 * leave device writes pending rather than fail them against placeholder credentials.
 */
export const googleReady = () => Boolean(sheetId.value());

export function db(): Firestore {
  if (!getApps().some((a) => a.name === '[DEFAULT]')) initializeApp(); // by name: firebase-functions may have made its own app first
  return getFirestore();
}

const errorText = (e: unknown) => String((e as Error | null)?.message ?? e).slice(0, 500);

/** Marks `syncStatus/{job}` healthy. */
export async function recordOk(store: Firestore, job: string) {
  await store
    .doc(`syncStatus/${job}`)
    .set({ state: 'ok', lastSuccessAt: FieldValue.serverTimestamp() }, { merge: true });
}

/**
 * Marks `syncStatus/{job}` failed: `auth_failed` when Google revoked the grant (notify alerts
 * the adults on that), else `lagging`. Jobs that never call Google pass `authAware: false`.
 */
export async function recordFailure(store: Firestore, job: string, e: unknown, authAware = true) {
  await store.doc(`syncStatus/${job}`).set(
    {
      state: authAware && isAuthRevoked(e) ? 'auth_failed' : 'lagging',
      lastErrorAt: FieldValue.serverTimestamp(),
      lastError: errorText(e),
    },
    { merge: true },
  );
}

/**
 * Runs one scheduled sync and records its outcome on `syncStatus/{job}`. Errors are rethrown so
 * the run shows as failed; there is no retry, the next scheduled run is the retry.
 */
export async function runSync(
  job: string,
  fn: (db: Firestore) => Promise<void>,
  { authAware = true } = {},
) {
  const store = db();
  try {
    await fn(store);
  } catch (e) {
    await recordFailure(store, job, e, authAware);
    throw e;
  }
  await recordOk(store, job);
}

/** A device doc that fails its zod schema won't pass on retry either. By name: functions doesn't depend on zod directly. */
const isBadDoc = (e: unknown) => (e as Error | null)?.name === 'ZodError';

/**
 * Shared failure handling: retryable errors rethrow (the platform retries with backoff) until
 * the window closes; permanent or expired ones are recorded and swallowed.
 */
export async function guard(
  store: Firestore,
  eventTime: string,
  onGiveUp: (msg: string) => Promise<void>,
  work: () => Promise<unknown>,
) {
  try {
    await work();
    await recordOk(store, 'writeback');
  } catch (e) {
    const msg = errorText(e);
    const expired = Date.now() - Date.parse(eventTime) > RETRY_WINDOW_MS;
    if (!isPermanent(e) && !isBadDoc(e) && !expired && !isAuthRevoked(e)) throw e;
    console.error('write-back gave up:', msg);
    await onGiveUp(msg);
    await recordFailure(store, 'writeback', e);
  }
}

/** Where a job records giving up: `doc` gets `writeState: 'error'` plus any `fields(msg)`. */
export interface ErrorDoc {
  doc: string;
  fields?: (msg: string) => Record<string, unknown>;
}

/**
 * Runs one write-back job: does nothing until Google is set up, then guards `work`. Jobs with
 * no device-visible status (completions, redemptions) pass no `errorDoc`.
 */
export async function writebackJob(
  eventTime: string,
  work: (store: Firestore) => Promise<unknown>,
  errorDoc?: ErrorDoc,
  testStore?: Firestore, // tests pass the emulator's
) {
  if (!googleReady()) return;
  const store = testStore ?? db();
  await guard(
    store,
    eventTime,
    async (msg) => {
      if (errorDoc)
        await store
          .doc(errorDoc.doc)
          .set({ writeState: 'error', ...errorDoc.fields?.(msg) }, { merge: true });
    },
    () => work(store),
  );
}
