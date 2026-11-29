// Pure logic for the phone's Today screen (T-31, design brief "Phone").
import type { KidColumn } from './chores-logic';
import type { Chip } from './home-logic';

/** "All done", "Nothing today" or "3 of 5 · Feed the fish next" for one kid. */
export function kidSummary(col: KidColumn): { text: string; done: boolean } {
  if (col.empty) return { text: 'Nothing today', done: false };
  if (col.allDone) return { text: col.later ? 'All done for now' : 'All done', done: true };
  const rows = [...col.overdue, ...col.routine, ...col.chores];
  const left = rows.filter((r) => !r.done);
  const next = left[0];
  const count = `${rows.length - left.length} of ${rows.length}`;
  return { text: next ? `${count} · ${next.title} next` : count, done: false };
}

/** Where the now line goes in today's agenda: before the first timed event still to start. */
export function nowIndex(chips: Chip[], nowMs: number): number {
  const i = chips.findIndex((c) => !c.allDay && c.startMs > nowMs);
  return i === -1 ? chips.length : i;
}
