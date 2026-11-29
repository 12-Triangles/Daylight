// Pure logic for Home (T-21): the rolling week, the Chores card and the Grocery card.
// All dates are local calendar dates (YYYY-MM-DD) in the home time zone.
import type {
  ChoreDoc,
  CompletionRow,
  EventDoc,
  ListItemDoc,
  MemberDoc,
  RoutineDoc,
} from '@daylight/shared';
import { PERSON_COLORS } from '@daylight/shared';
import { AISLE_ORDER, aisleRank } from '@daylight/shared/aisles';
import { assignees, isShared, sharedState } from '@daylight/shared/ids';
import { occursOn } from '@daylight/shared/rrule';
import { zonedToUtc } from '@daylight/shared/time';
import { clockText, dtf } from './format';

export type Member = Pick<MemberDoc, 'memberId' | 'name' | 'color' | 'isKid' | 'sort'>;
export type Event = Pick<
  EventDoc,
  | 'calendarId'
  | 'eventId'
  | 'title'
  | 'allDay'
  | 'start'
  | 'end'
  | 'startMs'
  | 'endMs'
  | 'memberIds'
  | 'countdown'
>;
export type Chore = Pick<
  ChoreDoc,
  'choreId' | 'title' | 'assignee' | 'recurrence' | 'startDate' | 'partOfDay' | 'active'
>;
export type Routine = Pick<
  RoutineDoc,
  'routineId' | 'title' | 'assignee' | 'partOfDay' | 'order' | 'days' | 'active'
>;
export type Completion = Pick<
  CompletionRow,
  'date' | 'taskId' | 'memberId' | 'completedAt' | 'undone'
> & { id: string };
export type Item = Pick<ListItemDoc, 'title' | 'checked' | 'aisle' | 'position' | 'updatedAt'> &
  Partial<Pick<ListItemDoc, 'writeState'>> & { id: string };

/** Person-color tokens with classes in styles.css; anything else renders as family gray. */
const COLORS: readonly string[] = PERSON_COLORS;
export const colorOf = (c: string | undefined): string => (c && COLORS.includes(c) ? c : 'family');

// --- dates ------------------------------------------------------------------

/** YYYY-MM-DD in `tz`. Built from parts: Chrome 111's ICU formats en-CA as M/D/YYYY. */
export function localDate(ms: number, tz: string): string {
  const parts = dtf({
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(ms);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export const dayStartMs = (date: string, tz: string): number =>
  zonedToUtc(`${date}T00:00`, tz).getTime();

export type Part = 'morning' | 'afternoon' | 'evening';
export const PARTS: readonly Part[] = ['morning', 'afternoon', 'evening'];

/** morning < 12:00, afternoon < 17:00, evening after (docs/data-model.md, Chores). */
export function partAt(ms: number, tz: string): Part {
  const h = Number(dtf({ timeZone: tz, hour: 'numeric', hourCycle: 'h23' }).format(ms));
  return h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening';
}

export const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

// --- week -------------------------------------------------------------------

export interface Chip {
  id: string;
  time: string;
  title: string;
  color: string;
  past: boolean;
  allDay: boolean;
  startMs: number;
  endMs: number;
  memberIds: string[];
}
export interface Day {
  date: string;
  dow: string;
  num: string;
  today: boolean;
  chips: Chip[];
}

/** Rolling 7 days from today; all-day chips first, then by start time. */
export function buildWeek(events: Event[], members: Member[], nowMs: number, tz: string): Day[] {
  const colors = new Map(members.map((m) => [m.memberId, m.color]));
  const today = localDate(nowMs, tz);
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(today, i);
    return { date, ...dayHeader(date, today), chips: chipsOn(events, date, colors, nowMs, tz) };
  });
}

/** Chips for one local date: all-day first, then by start; owner color; past dimmed. */
export function chipsOn(
  events: Event[],
  date: string,
  colors: Map<string, string>,
  nowMs: number,
  tz: string,
): Chip[] {
  const start = dayStartMs(date, tz);
  const end = dayStartMs(addDays(date, 1), tz);
  return events
    .filter((e) => (e.allDay ? coversDate(e, date) : e.startMs < end && e.endMs > start))
    .sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.startMs - b.startMs)
    .map((e) => ({
      id: `${e.calendarId}_${e.eventId}`,
      time: e.allDay ? 'All day' : clockText(new Date(Math.max(e.startMs, start)), tz),
      title: e.title,
      // One owner → their color; shared or unowned → family gray.
      color: colorOf(e.memberIds.length === 1 ? colors.get(e.memberIds[0] ?? '') : undefined),
      past: e.endMs <= nowMs,
      allDay: e.allDay,
      startMs: e.startMs,
      endMs: e.endMs,
      memberIds: e.memberIds,
    }));
}

/** Day-card header: "Today" over "Sun 15" for today, else "Mon" over "16". */
export function dayHeader(date: string, today: string): Pick<Day, 'dow' | 'num' | 'today'> {
  const wd = dtf({ weekday: 'short', timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`));
  const day = String(Number(date.slice(8)));
  return date === today
    ? { dow: 'Today', num: `${wd} ${day}`, today: true }
    : { dow: wd, num: day, today: false };
}

/** All-day `end` is exclusive (Google Calendar); a same-day end still covers the start. */
function coversDate(e: Event, date: string): boolean {
  const s = e.start.slice(0, 10);
  const end = e.end.slice(0, 10);
  return date >= s && (date < end || date === s);
}

// --- chores -----------------------------------------------------------------

/** Routines have no start date; any past anchor works for their weekly/daily rules. */
export const ROUTINE_ANCHOR = '2026-01-04';

export interface ChoreRowView {
  key: string;
  taskId: string;
  taskType: 'chore' | 'routine';
  memberId: string;
  title: string;
  sub: string | null;
  color: string;
  initial: string;
  done: boolean;
  /** A shared chore: one row for all its people; `round` is what `writeCompletion` claims. */
  shared?: { round: number };
}

/** Latest completion per task+member wins; an undo is a later doc with `undone`. */
export function doneMap(completions: Completion[]): Map<string, boolean> {
  const latest = new Map<string, Completion>();
  for (const c of completions) {
    const k = `${c.taskId}|${c.memberId}`;
    const prev = latest.get(k);
    if (!prev || c.completedAt > prev.completedAt) latest.set(k, c);
  }
  return new Map([...latest].map(([k, c]) => [k, !c.undone]));
}

/**
 * Today's chores and routines around the current part of day: everything due now,
 * unfinished items from earlier ("From this morning") and chores still to come later.
 */
export function choreCard(
  chores: Chore[],
  routines: Routine[],
  members: Member[],
  completions: Completion[],
  nowMs: number,
  tz: string,
  keep: ReadonlySet<string> = new Set(),
): { rows: ChoreRowView[]; meta: string } {
  const today = localDate(nowMs, tz);
  const now = partAt(nowMs, tz);
  const nowIdx = PARTS.indexOf(now);
  const people = new Map(members.map((m) => [m.memberId, m]));
  const active = members.map((m) => m.memberId);
  const done = doneMap(completions.filter((c) => c.date === today));

  type Task = Omit<ChoreRowView, 'sub' | 'color' | 'initial' | 'done' | 'key'> & {
    part: Part | 'any';
    order: number;
    sharedDone?: boolean;
  };
  const tasks: Task[] = [
    ...routines
      .filter((r) => r.active && occursOn(r.days, ROUTINE_ANCHOR, today))
      .map((r) => ({
        taskId: r.routineId,
        taskType: 'routine' as const,
        memberId: r.assignee,
        title: r.title,
        part: r.partOfDay,
        order: r.order,
      })),
    ...chores
      .filter((c) => c.active && occursOn(c.recurrence, c.startDate, today))
      .map((c) => {
        // A shared chore is one row: shown as its doer once claimed, else its first person.
        const s = isShared(c.assignee) ? sharedState(today, c.choreId, completions) : undefined;
        return {
          taskId: c.choreId,
          taskType: 'chore' as const,
          memberId: s?.doneBy ?? assignees(c.assignee, active)[0] ?? c.assignee,
          title: c.title,
          part: c.partOfDay,
          order: Number.MAX_SAFE_INTEGER,
          ...(s && { shared: { round: s.round }, sharedDone: s.doneBy !== null }),
        };
      }),
  ];

  const sorted: { sortKey: [number, number, number, string]; row: ChoreRowView }[] = [];
  for (const t of tasks) {
    const kid = people.get(t.memberId);
    if (!kid) continue;
    const isDone = t.sharedDone ?? done.get(`${t.taskId}|${t.memberId}`) ?? false;
    const idx = t.part === 'any' ? nowIdx : PARTS.indexOf(t.part);
    let sub: string | null = null;
    if (idx < nowIdx) {
      // Finished earlier: out of the way, unless it was just tapped here.
      if (isDone && !keep.has(`${t.taskId}|${t.memberId}`)) continue;
      sub = `From this ${t.part}`;
    } else if (idx > nowIdx) {
      if (t.taskType === 'routine') continue; // later routines wait for their part of day
      sub = cap(t.part);
    }
    sorted.push({
      sortKey: [kid.sort, idx, t.order, t.title],
      row: {
        key: `${t.taskId}|${t.memberId}`,
        taskId: t.taskId,
        taskType: t.taskType,
        memberId: t.memberId,
        title: t.title,
        sub,
        color: colorOf(kid.color),
        initial: kid.name.charAt(0).toUpperCase(),
        done: isDone,
        ...(t.shared && { shared: t.shared }),
      },
    });
  }
  const rows = sorted.sort((a, b) => cmp(a.sortKey, b.sortKey)).map((x) => x.row);

  const left = [...people.values()]
    .sort((a, b) => a.sort - b.sort)
    .map((k) => ({ k, n: rows.filter((r) => r.memberId === k.memberId && !r.done).length }))
    .filter((x) => x.n > 0)
    .map((x) => `${x.k.name} ${x.n} left`);
  const status = left.length ? left.join(' · ') : rows.length ? 'All done' : null;
  return {
    rows,
    meta: status ? `${cap(now)} · ${status}` : cap(now),
  };
}

export function cmp(a: readonly (number | string)[], b: readonly (number | string)[]): number {
  for (let i = 0; i < a.length; i++) {
    const x = a[i] as number | string;
    const y = b[i] as number | string;
    if (x !== y) return x < y ? -1 : 1;
  }
  return 0;
}

// --- grocery ----------------------------------------------------------------

export interface Aisle {
  label: string;
  items: Item[];
}

/**
 * Unchecked items grouped by aisle in store order ("Other" last). Items checked today stay in place,
 * struck through, so a tap shows its result and can be undone.
 */
/** Items grouped by aisle in store order ("Other" last), each group by Tasks position. */
export function byAisle(items: Item[]): Aisle[] {
  const groups = new Map<string, { rank: [number, string]; items: Item[] }>();
  for (const i of items) {
    const rank = aisleRank(i.aisle);
    const label = rank[0] > AISLE_ORDER.length ? 'Other' : cap(i.aisle?.trim().toLowerCase() ?? '');
    const g = groups.get(label) ?? { rank, items: [] };
    g.items.push(i);
    groups.set(label, g);
  }
  return [...groups]
    .sort(([, a], [, b]) => cmp(a.rank, b.rank))
    .map(([label, g]) => ({ label, items: g.items.sort(byPosition) }));
}

export const byPosition = (a: Item, b: Item): number =>
  a.position < b.position ? -1 : a.position > b.position ? 1 : 0;

export function groceryCard(
  items: Item[],
  nowMs: number,
  tz: string,
): { aisles: Aisle[]; count: number } {
  const today = localDate(nowMs, tz);
  const visible = items.filter(
    (i) => !i.checked || localDate(Date.parse(i.updatedAt), tz) === today,
  );
  const aisles = byAisle(visible);
  return { aisles, count: items.filter((i) => !i.checked).length };
}
