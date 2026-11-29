// Pure logic for the Calendar screen (T-22a): view ranges and titles, the month grid,
// time-grid placement with overlap lanes, and the person filter.
import { zonedToUtc } from '@daylight/shared/time';
import { addDays, type Chip } from './home-logic';
import { dtf } from './format';

export type View = 'day' | 'week' | 'rows' | 'month' | 'schedule';
export type WeekStart = 'sun' | 'mon';

const dow = (date: string): number => new Date(`${date}T12:00:00Z`).getUTCDay(); // 0 = Sun

export function startOfWeek(date: string, weekStart: WeekStart): string {
  return addDays(date, -((dow(date) - (weekStart === 'mon' ? 1 : 0) + 7) % 7));
}

export function isWeekend(date: string): boolean {
  const d = dow(date);
  return d === 0 || d === 6;
}

const fmt = (date: string, opts: Intl.DateTimeFormatOptions): string =>
  dtf({ ...opts, timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`));

/** "November 8 – 14", or "November 29 – December 5" across months. */
function spanTitle(first: string, last: string): string {
  const a = fmt(first, { month: 'long', day: 'numeric' });
  const sameMonth = first.slice(0, 7) === last.slice(0, 7);
  return `${a} – ${sameMonth ? Number(last.slice(8)) : fmt(last, { month: 'long', day: 'numeric' })}`;
}

export interface Range {
  /** Dates shown, in order (month: whole weeks covering the month). */
  days: string[];
  title: string;
  prev: string;
  next: string;
  /** Word for prev/next labels: "Previous week". */
  unit: 'day' | 'week' | 'month' | '2 weeks';
}

/** What a view shows around `anchor`. Rows always starts Monday (design brief). */
export function rangeFor(view: View, anchor: string, weekStart: WeekStart): Range {
  const run = (first: string, n: number) => Array.from({ length: n }, (_, i) => addDays(first, i));
  switch (view) {
    case 'day':
      return {
        days: [anchor],
        title: fmt(anchor, { weekday: 'long', month: 'long', day: 'numeric' }),
        prev: addDays(anchor, -1),
        next: addDays(anchor, 1),
        unit: 'day',
      };
    case 'week':
    case 'rows': {
      const first = startOfWeek(anchor, view === 'rows' ? 'mon' : weekStart);
      const days = run(first, 7);
      return {
        days,
        title: spanTitle(first, addDays(first, 6)),
        prev: addDays(anchor, -7),
        next: addDays(anchor, 7),
        unit: 'week',
      };
    }
    case 'schedule': {
      const days = run(anchor, 14);
      return {
        days,
        title: spanTitle(anchor, addDays(anchor, 13)),
        prev: addDays(anchor, -14),
        next: addDays(anchor, 14),
        unit: '2 weeks',
      };
    }
    case 'month': {
      const first = `${anchor.slice(0, 7)}-01`;
      const nextMonth = addMonths(first, 1);
      const gridStart = startOfWeek(first, weekStart);
      const gridEnd = addDays(startOfWeek(addDays(nextMonth, -1), weekStart), 7);
      const n = Math.round((Date.parse(gridEnd) - Date.parse(gridStart)) / 86_400_000);
      return {
        days: run(gridStart, n),
        title: fmt(first, { month: 'long', year: 'numeric' }),
        prev: addMonths(first, -1),
        next: nextMonth,
        unit: 'month',
      };
    }
  }
}

function addMonths(firstOfMonth: string, n: number): string {
  const d = new Date(`${firstOfMonth}T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + n, 1);
  return d.toISOString().slice(0, 10);
}

/** Person filter: unowned (family) events always show; owned ones if any owner is on. */
export function visible(chip: Chip, off: ReadonlySet<string>): boolean {
  return chip.memberIds.length === 0 || chip.memberIds.some((m) => !off.has(m));
}

// --- time grid ----------------------------------------------------------------

export const GRID_FIRST_HOUR = 6;
export const GRID_LAST_HOUR = 22;
export const HOUR_PX = 120;
const MIN_PX = 64; // chips are buttons (T-22b): the 64px target floor; one title line fits
const GAP_PX = 6;
export const GRID_PX = (GRID_LAST_HOUR - GRID_FIRST_HOUR) * HOUR_PX;

export interface Placed {
  chip: Chip;
  top: number;
  height: number;
  /** Side-by-side position inside an overlap group. */
  lane: number;
  lanes: number;
}

/**
 * Places timed chips on the 6:00–22:00 grid (120px per hour). Events outside the window
 * clamp to its edges. Overlapping events split the column: each cluster of overlaps gets
 * lanes assigned greedily (first lane free at the event's start).
 */
export function layoutDay(chips: Chip[], date: string, tz: string): Placed[] {
  const gridStart = zonedToUtc(
    `${date}T${String(GRID_FIRST_HOUR).padStart(2, '0')}:00`,
    tz,
  ).getTime();
  const gridEnd = gridStart + GRID_PX * (3_600_000 / HOUR_PX);
  const px = (ms: number) => ((ms - gridStart) / 3_600_000) * HOUR_PX;
  const timed = chips
    .filter((c) => !c.allDay)
    .sort((a, b) => a.startMs - b.startMs || b.endMs - a.endMs);

  const out: Placed[] = [];
  let cluster: Placed[] = [];
  let laneEnds: number[] = [];
  let clusterEnd = -Infinity;
  const close = () => {
    for (const p of cluster) p.lanes = laneEnds.length;
    cluster = [];
    laneEnds = [];
  };
  for (const c of timed) {
    const s = Math.min(Math.max(c.startMs, gridStart), gridEnd);
    const e = Math.min(Math.max(c.endMs, gridStart), gridEnd);
    const top = Math.min(px(s), GRID_PX - MIN_PX);
    const height = Math.max(px(e) - px(s) - GAP_PX, MIN_PX);
    if (top >= clusterEnd) {
      close(); // nothing open overlaps this event: start a new cluster
      clusterEnd = -Infinity;
    }
    let lane = laneEnds.findIndex((end) => end <= top);
    if (lane < 0) lane = laneEnds.push(0) - 1;
    laneEnds[lane] = top + height + GAP_PX;
    clusterEnd = Math.max(clusterEnd, top + height + GAP_PX);
    const placed = { chip: c, top, height, lane, lanes: 1 };
    cluster.push(placed);
    out.push(placed);
  }
  close();
  return out;
}

/** Pixel offset of `nowMs` on `date`'s grid, or null outside 6:00–22:00. */
export function nowOffset(nowMs: number, date: string, tz: string): number | null {
  const gridStart = zonedToUtc(
    `${date}T${String(GRID_FIRST_HOUR).padStart(2, '0')}:00`,
    tz,
  ).getTime();
  const y = ((nowMs - gridStart) / 3_600_000) * HOUR_PX;
  return y >= 0 && y <= GRID_PX ? y : null;
}

/** "7 AM" … "Noon" … "9 PM" for the hour gutter (6 AM sits on the top edge, unlabeled). */
export function hourLabels(): { label: string; top: number }[] {
  return Array.from({ length: GRID_LAST_HOUR - GRID_FIRST_HOUR - 1 }, (_, i) => {
    const h = GRID_FIRST_HOUR + 1 + i;
    const label = h === 12 ? 'Noon' : h < 12 ? `${h} AM` : `${h - 12} PM`;
    return { label, top: (i + 1) * HOUR_PX };
  });
}
