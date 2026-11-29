// Who is using the app (docs/architecture.md §4):
// - Board: anonymous Firebase auth; usable once an adult has paired it (devices/{uid} exists).
// - Phone: Google sign-in through Firebase Auth only (no Google API scopes); usable when the
//   verified email is in adultEmails/{email}, which syncSheets builds from Settings `adult_emails`.
// - Board adult mode: the unlockAdult callable checks the PIN and sets an `adultUntil` claim.
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInAnonymously,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { FirebaseError } from 'firebase/app';
import { httpsCallable } from 'firebase/functions';
import { auth, db, fns } from './firebase';
import { clearCache } from './listen';
import type { Ingredient } from './meals-logic';

export type Layout = 'board' | 'phone';
export type Access = 'loading' | 'unpaired' | 'signed-out' | 'not-allowed' | 'ready';
export type UnlockResult = 'ok' | 'wrong' | 'locked' | 'offline';

// shortcut: layout is fixed at load by viewport width (phones < 768px); a dedicated board URL
// would replace it if a tablet ever needs the phone layout.
const PHONE_QUERY = '(max-width: 767px)';
const REWATCH_MS = 5000;

class Session {
  readonly layout: Layout = matchMedia(PHONE_QUERY).matches ? 'phone' : 'board';
  access = $state<Access>('loading');
  uid = $state<string | null>(null);
  /** Epoch ms when board adult mode ends; null when locked. Phones are always adult. */
  adultUntil = $state<number | null>(null);
  readonly adult = $derived(
    this.layout === 'phone' ? this.access === 'ready' : this.adultUntil !== null,
  );
  /** A screen asking for the PIN (T-22b add/edit): the shell opens the PIN sheet, then runs
   *  this once unlocked instead of opening the adult menu. */
  pinFor = $state.raw<(() => void) | null>(null);
  /** The Cooking view (T-48), opened from a Meals recipe; the shell draws it in place of the
   *  top bar and screen, under the timer strip. Null when closed. */
  cooking = $state.raw<{ name: string; ingredients: Ingredient[]; steps: string[] } | null>(null);
  /** Settings' Test button: show the screensaver now, until the next tap. */
  saverTest = $state(false);

  /** Runs `then` now in adult mode, else after the PIN. */
  asAdult(then: () => void): void {
    if (this.adult) then();
    else this.pinFor = then;
  }

  private unwatch: (() => void) | null = null;
  private rewatch: ReturnType<typeof setTimeout> | undefined;
  private lockTimer: ReturnType<typeof setTimeout> | undefined;
  private lockGen = 0; // bumped by every lock(); lets unlock() drop a reply that arrives too late

  constructor() {
    onAuthStateChanged(auth, (user) => this.onUser(user));
  }

  private onUser(user: User | null): void {
    this.unwatch?.();
    this.unwatch = null;
    clearTimeout(this.rewatch);
    this.uid = user?.uid ?? null;
    if (this.layout === 'board') {
      if (!user) {
        this.access = 'loading';
        signInAnonymously(auth).catch(() => (this.access = 'unpaired'));
        return;
      }
      this.watch(`devices/${user.uid}`, 'unpaired');
      return;
    }
    if (!user || user.isAnonymous || !user.email) {
      this.access = 'signed-out';
      return;
    }
    if (!user.emailVerified) {
      this.access = 'not-allowed';
      return;
    }
    this.watch(`adultEmails/${user.email.toLowerCase()}`, 'not-allowed');
  }

  /** Live allow-list check: revoking the doc locks the app out without a reload; pairing a
   *  board (devices/{uid} written by pairBoard) lets it in the same way. */
  private watch(path: string, missing: Access): void {
    this.unwatch = onSnapshot(
      doc(db, path),
      (snap) => (this.access = snap.exists() ? 'ready' : missing),
      () => {
        // Permission denied reads as "not on the list", but a ready session keeps going:
        // revoking deletes the doc, which arrives as a snapshot, not an error.
        if (this.access !== 'ready') this.access = missing;
        // Firestore ends a listener on its first error (e.g. a listen that starts before the
        // restored token is attached, after a reload), so subscribe again to keep checking.
        this.unwatch = null;
        this.rewatch = setTimeout(() => this.watch(path, missing), REWATCH_MS);
      },
    );
  }

  async signInWithGoogle(): Promise<void> {
    await signInWithPopup(auth, new GoogleAuthProvider());
  }

  async signOut(): Promise<void> {
    await signOut(auth);
    clearCache(); // the saved rows belong to this family; the next account starts clean
  }

  async unlock(pin: string): Promise<UnlockResult> {
    const gen = this.lockGen;
    try {
      const res = await httpsCallable<{ pin: string }, { adultUntil: number }>(
        fns,
        'unlockAdult',
      )({ pin });
      // A lock (idle return) while the PIN was being checked wins over the late reply.
      if (gen !== this.lockGen) {
        this.revokeClaim();
        return 'offline';
      }
      await auth.currentUser?.getIdToken(true); // pick up the adultUntil claim for rules
      this.adultUntil = res.data.adultUntil;
      clearTimeout(this.lockTimer);
      this.lockTimer = setTimeout(() => this.lock(), res.data.adultUntil - Date.now());
      return 'ok';
    } catch (err) {
      const code = err instanceof FirebaseError ? err.code : '';
      if (code === 'functions/permission-denied') return 'wrong';
      if (code === 'functions/resource-exhausted') return 'locked';
      return 'offline';
    }
  }

  lock(): void {
    this.lockGen++;
    if (this.adultUntil === null) return;
    clearTimeout(this.lockTimer);
    this.adultUntil = null;
    this.revokeClaim();
  }

  /** Best effort: the claim also expires on its own within 10 min. */
  private revokeClaim(): void {
    httpsCallable(fns, 'lockAdult')()
      .then(() => auth.currentUser?.getIdToken(true))
      .catch(() => undefined);
  }
}

export const session = new Session();
