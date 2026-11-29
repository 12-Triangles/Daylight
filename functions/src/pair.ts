// Board pairing (docs/architecture.md §4). A new board signs in anonymously and shows the first
// 6 characters of its uid as a code. An adult enters it on their phone, which calls pairBoard;
// only Functions can look users up, so the phone never sees another account's uid. The callable
// writes devices/{uid}, which the board is watching and which lets it in (firestore.rules
// isBoard). Adults only: the same check as rules isAdult.
import { getAuth, type UserRecord } from 'firebase-admin/auth';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { requireAdult } from './require-adult.ts';
import { db } from './writeback/job.ts';

/** The code a board shows for its uid (apps/board format.ts pairingCode). */
export const codeOf = (uid: string): string => uid.slice(0, 6).toUpperCase();

/** Board accounts (anonymous: no sign-in provider) whose code is `code`. */
export function boardsFor(users: Pick<UserRecord, 'uid' | 'providerData'>[], code: string) {
  return users.filter((u) => !u.providerData.length && codeOf(u.uid) === code).map((u) => u.uid);
}

export function normalizeCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const code = raw.replace(/[\s-]/g, '').toUpperCase();
  return /^[A-Z0-9]{6}$/.test(code) ? code : null;
}

function admin() {
  const store = db(); // first: it starts the default app getAuth() needs
  return { auth: getAuth(), db: store };
}

export const pairBoard = onCall(async (req) => {
  const email = await requireAdult(req, 'Only an adult can pair a board.');
  const { auth, db } = admin();
  const code = normalizeCode((req.data as { code?: unknown } | null)?.code);
  if (!code) throw new HttpsError('invalid-argument', 'The code is 6 letters and numbers.');

  // shortcut: pages through every account (a family has a few dozen, mostly old anonymous
  // boards); keep a code → uid index if this ever has thousands.
  const uids: string[] = [];
  let pageToken: string | undefined;
  do {
    const page = await auth.listUsers(1000, pageToken);
    uids.push(...boardsFor(page.users, code));
    pageToken = page.pageToken;
  } while (pageToken);

  if (!uids.length) throw new HttpsError('not-found', 'No board shows that code.');
  // Two boards sharing a code is a 1-in-billions chance; reloading the board gives it a new one.
  if (uids.length > 1)
    throw new HttpsError('already-exists', 'Reload the board and try its new code.');
  const [uid] = uids as [string];
  const firstBoard = await db.runTransaction(async (tx) => {
    const progress = db.doc('householdSetup/progress');
    const marker = await tx.get(progress);
    const first =
      marker.get('firstPaired') !== true && (await tx.get(db.collection('devices').limit(1))).empty;
    tx.set(db.doc(`devices/${uid}`), {
      label: 'Board',
      pairedBy: email,
      pairedAt: new Date().toISOString(),
    });
    if (marker.get('firstPaired') !== true)
      tx.set(progress, { firstPaired: true }, { merge: true });
    return first;
  });
  return { paired: code, firstBoard };
});
