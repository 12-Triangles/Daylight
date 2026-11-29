// Kitchen timers from the top-bar clock (T-47): board only, up to three at once, kept in
// localStorage so a reload doesn't lose them. Each is a kid-mode Timer (timer-logic.ts) plus
// an id and a label. A timer whose end has passed rings until someone taps it away.
import { newTimer, startTimer, type Timer } from './timer-logic';

export const TIMERS_KEY = 'ml:timers';
export const MAX_TIMERS = 3;
export const PRESETS = [1, 3, 5, 10, 15, 30] as const;
export const MIN_MINUTES = 1;
export const MAX_MINUTES = 99; // shortcut: "99:59" is the widest time that fits a third-width card; show h:mm:ss if roasts need more

export interface ClockTimer extends Timer {
  id: string;
  label: string;
}

/** Running and not yet at zero. */
export const isRunning = (t: Timer, now: number): boolean => t.endsAt !== null && now < t.endsAt;
/** At zero and not yet tapped away. */
export const isRinging = (t: Timer, now: number): boolean => t.endsAt !== null && now >= t.endsAt;

/** A new running timer at the end of the list, or the list as is when it's full. */
export function addTimer(
  list: readonly ClockTimer[],
  minutes: number,
  label: string,
  now: number,
): ClockTimer[] {
  if (list.length >= MAX_TIMERS) return [...list];
  const m = Math.min(MAX_MINUTES, Math.max(MIN_MINUTES, Math.round(minutes)));
  const t = startTimer(newTimer(m), now);
  return [...list, { ...t, id: `t${now}_${list.length}`, label: label.trim().slice(0, 40) }];
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Reads `ml:timers`, dropping anything that isn't a well-formed timer (old or hand-edited
 *  storage must never break the board). */
export function loadTimers(raw: string | null): ClockTimer[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw ?? '[]');
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  return parsed
    .filter(
      (t): t is ClockTimer =>
        !!t &&
        typeof t === 'object' &&
        typeof t.id === 'string' &&
        typeof t.label === 'string' &&
        isNum(t.totalMs) &&
        isNum(t.leftMs) &&
        (t.endsAt === null || isNum(t.endsAt)),
    )
    .map(({ id, label, totalMs, endsAt, leftMs }) => ({ id, label, totalMs, endsAt, leftMs }))
    .slice(0, MAX_TIMERS);
}

export const saveTimers = (list: readonly ClockTimer[]): string => JSON.stringify(list);
