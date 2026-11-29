// Kid mode's visual timer (T-30): a countdown that can pause, as plain values so it's testable.

export interface Timer {
  totalMs: number;
  /** Epoch ms it ends at while running; null when paused or not started. */
  endsAt: number | null;
  /** Time left while paused. */
  leftMs: number;
}

export const newTimer = (minutes: number): Timer => ({
  totalMs: minutes * 60_000,
  endsAt: null,
  leftMs: minutes * 60_000,
});

export const timeLeft = (t: Timer, now: number): number =>
  t.endsAt === null ? t.leftMs : Math.max(0, t.endsAt - now);

export const startTimer = (t: Timer, now: number): Timer => ({ ...t, endsAt: now + t.leftMs });

export const pauseTimer = (t: Timer, now: number): Timer => ({
  ...t,
  endsAt: null,
  leftMs: timeLeft(t, now),
});

/** Share of the time still left, 1 → 0, for the ring. */
export const leftShare = (t: Timer, now: number): number =>
  t.totalMs ? timeLeft(t, now) / t.totalMs : 0;

/** "9:59", "0:05": whole seconds rounded up, so it shows 0:00 only when it's over. */
export function clockOf(ms: number): string {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
