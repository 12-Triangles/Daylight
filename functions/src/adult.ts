// Board adult unlock (docs/architecture.md §4). The board sends the PIN; only Functions
// sees BOARD_PIN_HASH. On a match the caller's uid gets the custom claim
// `adultUntil = now + 10 min` (epoch ms), which firestore.rules checks for adult writes.
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { getAuth } from 'firebase-admin/auth';
import { defineSecret } from 'firebase-functions/params';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { db } from './writeback/job.ts';

// Emulator value comes from functions/.secret.local (demo PIN 2468); prod from Secret Manager.
const pinHash = defineSecret('BOARD_PIN_HASH');

export const ADULT_MS = 10 * 60_000;
export const MAX_TRIES = 5;
export const LOCKOUT_MS = 15 * 60_000;

/** `scrypt$<salt hex>$<key hex>`; store the output as BOARD_PIN_HASH. */
export function hashPin(pin: string, salt = randomBytes(16)): string {
  return ['scrypt', salt.toString('hex'), scryptSync(pin, salt, 32).toString('hex')].join('$');
}

export function verifyPin(pin: string, stored: string): boolean {
  const [scheme, salt, key] = stored.trim().split('$');
  if (scheme !== 'scrypt' || !salt || !key) return false;
  const want = Buffer.from(key, 'hex');
  const got = scryptSync(pin, Buffer.from(salt, 'hex'), want.length);
  return timingSafeEqual(got, want); // constant time
}

export interface Attempts {
  count: number;
  lockedUntil: number;
}

/** Next attempt state after one guess. The 5th wrong guess locks the device for 15 min. */
export function nextAttempts(prev: Attempts, ok: boolean, now: number): Attempts {
  if (ok) return { count: 0, lockedUntil: 0 };
  const count = prev.count + 1;
  return count >= MAX_TRIES
    ? { count: 0, lockedUntil: now + LOCKOUT_MS }
    : { count, lockedUntil: prev.lockedUntil };
}

function admin() {
  const store = db(); // first: it starts the default app getAuth() needs
  return { auth: getAuth(), db: store };
}

export const unlockAdult = onCall({ secrets: [pinHash] }, async (req) => {
  const uid = req.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Sign in first.');
  const pin: unknown = (req.data as { pin?: unknown } | null)?.pin;
  if (typeof pin !== 'string' || !/^\d{4,6}$/.test(pin)) {
    throw new HttpsError('invalid-argument', 'PIN must be 4 to 6 digits.');
  }
  const { auth, db } = admin();
  if (!(await db.doc(`devices/${uid}`).get()).exists) {
    throw new HttpsError('permission-denied', 'This board is not paired.');
  }

  // pinAttempts/{uid} is Functions-only (rules deny clients). The transaction serialises
  // concurrent guesses so the 5-try limit can't be raced.
  const ref = db.doc(`pinAttempts/${uid}`);
  const now = Date.now();
  const result = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const prev = (snap.data() as Attempts | undefined) ?? { count: 0, lockedUntil: 0 };
    if (prev.lockedUntil > now) return 'locked' as const;
    const ok = verifyPin(pin, pinHash.value());
    tx.set(ref, nextAttempts(prev, ok, now));
    return ok ? ('ok' as const) : ('wrong' as const);
  });

  if (result === 'locked') throw new HttpsError('resource-exhausted', 'Too many tries.');
  if (result === 'wrong') throw new HttpsError('permission-denied', 'Wrong PIN.');
  const adultUntil = now + ADULT_MS;
  await auth.setCustomUserClaims(uid, { adultUntil });
  return { adultUntil };
});

/** Ends adult mode early (Lock pill, idle return). The board also re-locks its UI on its own. */
export const lockAdult = onCall(async (req) => {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Sign in first.');
  await admin().auth.setCustomUserClaims(req.auth.uid, null);
  return {};
});
