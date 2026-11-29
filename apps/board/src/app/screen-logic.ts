// Pure rules for who holds the board's screen (architecture review item 7): screens claim it
// through screen.svelte.ts; these decide the screensaver, the idle return and update timing.
import type { SaverChoice } from './settings-logic';
import type { Timer } from './timer-logic';

/** kid-timer: Kid mode's timer runs. cooking: the Cooking view with Keep screen on. sheet: a
 *  screen's own sheet (the event sheet) is open. */
export type Claim = 'kid-timer' | 'cooking' | 'sheet';

/**
 * Whether the idle screensaver shows now (Settings' Test aside). The one place that says
 * what holds it off.
 */
export function screensaverRuns(s: {
  choice: SaverChoice;
  now: number;
  /** Last touch, epoch ms. */
  touchedAt: number;
  /** The sleep window's dim is up: it wins over the saver. */
  nightDim: boolean;
  /** Kid mode's running timer, or the Cooking view with Keep screen on (T-48), holds it off for
   *  as long as the claim lasts, not a timed pause: releasing restores normal idle at once. */
  claims: ReadonlySet<Claim>;
  /** The top-bar kitchen timers (T-47). One running holds the saver off; one ringing (at zero,
   *  not yet tapped) also takes the saver down, since this is re-checked every second. */
  timers: readonly Timer[];
  photoCount: number;
}): boolean {
  const { choice } = s;
  return (
    choice.enabled &&
    choice.minutes > 0 &&
    !s.nightDim &&
    !s.claims.has('kid-timer') &&
    !s.claims.has('cooking') &&
    s.timers.every((t) => t.endsAt === null) && // endsAt is set while running or ringing
    s.now >= choice.pausedUntil &&
    s.photoCount > 0 && // no photos = no screensaver
    s.now - s.touchedAt >= choice.minutes * 60_000
  );
}

/**
 * What the idle return does after `idleReturnSeconds` without a touch: null = nothing (Keep
 * screen on: no lock, no night dim, no closing a half-set timer sheet). Otherwise close the
 * PIN and timer sheets, re-dim, lock, and go Home unless kid mode (only the PIN leaves it, T-30)
 * or the Cooking view is open (a wake from the screensaver lands back on the recipe, T-48).
 */
export function idleReturn(s: {
  claims: ReadonlySet<Claim>;
  path: string;
  cookingOpen: boolean;
}): null | { home: boolean } {
  if (s.claims.has('cooking')) return null;
  return { home: !/^\/kid\//.test(s.path) && !s.cookingOpen };
}

/** A newer build's sheet may show: nothing else covers the screen (`covered`: saver, dim, PIN or
 *  timer sheet) and no kid, cook or open sheet is using it. */
export function updateAllowed(s: {
  claims: ReadonlySet<Claim>;
  kid: boolean;
  cookingOpen: boolean;
  covered: boolean;
}): boolean {
  return !s.kid && !s.cookingOpen && !s.claims.has('sheet') && !s.covered;
}
