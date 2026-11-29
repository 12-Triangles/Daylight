// Pure logic for the Chores screen (T-23): one column per person, and the "This week" strip.
// Parts of day: morning < 12:00, afternoon < 17:00, evening after (docs/data-model.md).
// Shared chores (T-49/T-50): assignee `*` or several ids; one claim does it for everyone.
import { assignees, isShared, sharedState, type SharedState } from '@daylight/shared/ids';
import { occursOn } from '@daylight/shared/rrule';
import type { Toggle } from './complete';
import {
  PARTS,
  ROUTINE_ANCHOR,
  addDays,
  cap,
  doneMap,
  partAt,
  localDate,
  type Chore,
  type Completion,
  type Member,
  type Part,
  type Routine,
} from './home-logic';

export type ChoreItem = Chore & { stars?: number; icon?: string };
export type RoutineItem = Routine & { stars?: number; icon?: string };

export interface KidRow {
  key: string;
  taskId: string;
  taskType: 'chore' | 'routine';
  memberId: string;
  title: string;
  icon: string;
  stars: number;
  sub: string | null;
  done: boolean;
  /** A shared chore: done for everyone once anyone claims it (`sharedState`). */
  shared?: SharedState & { by: string | null };
}

/** A tappable chore or routine row: Home's `ChoreRowView` or a column's `KidRow`. */
export type ChoreTap = Toggle & { key: string; shared?: { round: number; doneBy?: string | null } };

/**
 * Whether this row's person may tap it: anyone, unless it's a shared chore someone else did
 * (firestore.rules lets only the doer undo a claim). Home shows a done shared chore as its
 * doer, so a tap there passes.
 */
export const mayTap = (r: ChoreTap): boolean => !r.shared?.doneBy || r.shared.doneBy === r.memberId;

/** Whether a chore is on `memberId`'s list; `active` is every active member's id (for `*`). */
const choreFor = (c: ChoreItem, memberId: string, active: readonly string[]) =>
  isShared(c.assignee) ? assignees(c.assignee, active).includes(memberId) : c.assignee === memberId;

export interface KidColumn {
  memberId: string;
  name: string;
  /** Earlier parts of day collapsed: "Morning · 4 of 5 done". */
  summaries: { text: string; complete: boolean }[];
  /** Unfinished routine steps from earlier parts ("From this morning"). */
  overdue: KidRow[];
  /** Current part of day's routine, as ordered steps. */
  partLabel: string;
  routine: KidRow[];
  /** Today's chores, any part of day. */
  chores: KidRow[];
  /** Everything due so far today is done (and there was something to do). */
  allDone: boolean;
  /** Routine steps still to come in later parts of day ("All done for now" vs "for today"). */
  later: number;
  /** Nothing assigned today at all. */
  empty: boolean;
}

const routineToday = (r: RoutineItem, date: string) =>
  r.active && occursOn(r.days, ROUTINE_ANCHOR, date);
const choreToday = (c: ChoreItem, date: string) =>
  c.active && occursOn(c.recurrence, c.startDate, date);

/** Kids always get a column; an adult only on a day they have a chore or routine. */
export const showsColumn = (m: Member, col: KidColumn): boolean => m.isKid || !col.empty;

/**
 * A person's column for today. `members` is every active member (for `*` chores and the
 * "Done by" name). `keep` holds row keys tapped this session, so an earlier step someone just
 * finished stays in view instead of vanishing under their finger.
 */
export function kidColumn(
  kid: Member,
  members: Member[],
  chores: ChoreItem[],
  routines: RoutineItem[],
  completions: Completion[],
  nowMs: number,
  tz: string,
  keep: ReadonlySet<string> = new Set(),
): KidColumn {
  const today = localDate(nowMs, tz);
  const now = partAt(nowMs, tz);
  const nowIdx = PARTS.indexOf(now);
  const done = doneMap(completions.filter((c) => c.date === today && c.memberId === kid.memberId));
  const row = (
    taskId: string,
    taskType: KidRow['taskType'],
    title: string,
    icon: string | undefined,
    stars: number | undefined,
    sub: string | null,
    shared?: SharedState,
  ): KidRow => ({
    key: `${taskId}|${kid.memberId}`,
    taskId,
    taskType,
    memberId: kid.memberId,
    title,
    icon: icon || 'sparkles',
    stars: stars ?? 0,
    sub,
    done: shared ? shared.doneBy !== null : (done.get(`${taskId}|${kid.memberId}`) ?? false),
    ...(shared && {
      shared: { ...shared, by: members.find((m) => m.memberId === shared.doneBy)?.name ?? null },
    }),
  });
  const active = members.map((m) => m.memberId);

  const mine = routines
    .filter((r) => r.assignee === kid.memberId && routineToday(r, today))
    .sort((a, b) => a.order - b.order || a.title.localeCompare(b.title));

  const summaries: KidColumn['summaries'] = [];
  const overdue: KidRow[] = [];
  for (const part of PARTS.slice(0, nowIdx)) {
    const steps = mine.filter((r) => r.partOfDay === part);
    if (!steps.length) continue;
    const rows = steps.map((r) =>
      row(r.routineId, 'routine', r.title, r.icon, r.stars, `From this ${part}`),
    );
    const n = rows.filter((r) => r.done).length;
    summaries.push({
      text: `${cap(part)} · ${n} of ${rows.length} done`,
      complete: n === rows.length,
    });
    overdue.push(...rows.filter((r) => !r.done || keep.has(r.key)));
  }

  const routine = mine
    .filter((r) => r.partOfDay === now)
    .map((r) => row(r.routineId, 'routine', r.title, r.icon, r.stars, null));

  const choreRows = chores
    .filter((c) => choreFor(c, kid.memberId, active) && choreToday(c, today))
    .map((c) => {
      const idx = c.partOfDay === 'any' ? nowIdx : PARTS.indexOf(c.partOfDay as Part);
      const sub =
        idx < nowIdx ? `From this ${c.partOfDay}` : idx > nowIdx ? cap(c.partOfDay) : null;
      const shared = isShared(c.assignee) ? sharedState(today, c.choreId, completions) : undefined;
      return { r: row(c.choreId, 'chore', c.title, c.icon, c.stars, sub, shared), idx };
    })
    .sort((a, b) => a.idx - b.idx || a.r.title.localeCompare(b.r.title))
    .map((x) => x.r);

  const due = [...overdue, ...routine, ...choreRows];
  const earlierDone = summaries.every((s) => s.complete);
  return {
    memberId: kid.memberId,
    name: kid.name,
    summaries,
    overdue,
    partLabel: cap(now),
    routine,
    chores: choreRows,
    allDone: earlierDone && due.every((r) => r.done) && (due.length > 0 || summaries.length > 0),
    later: mine.filter((r) => PARTS.indexOf(r.partOfDay) > nowIdx).length,
    empty: !mine.length && !choreRows.length,
  };
}

export interface WeekCell {
  date: string;
  kind: 'full' | 'partial' | 'none' | 'future';
  done: number;
  assigned: number;
  today: boolean;
}

/** Done of assigned per day for one person over the 7 days starting `first`. A done shared
 * chore counts as done for each of its people. */
export function weekStrip(
  kid: Member,
  members: Member[],
  first: string,
  chores: ChoreItem[],
  routines: RoutineItem[],
  completions: Completion[],
  today: string,
): WeekCell[] {
  const active = members.map((m) => m.memberId);
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(first, i);
    const day = completions.filter((c) => c.date === date);
    const doneOn = doneMap(day.filter((c) => c.memberId === kid.memberId));
    const tasks = [
      ...routines
        .filter((r) => r.assignee === kid.memberId && routineToday(r, date))
        .map((r) => doneOn.get(`${r.routineId}|${kid.memberId}`) ?? false),
      ...chores
        .filter((c) => choreFor(c, kid.memberId, active) && choreToday(c, date))
        .map((c) =>
          isShared(c.assignee)
            ? sharedState(date, c.choreId, day).doneBy !== null
            : (doneOn.get(`${c.choreId}|${kid.memberId}`) ?? false),
        ),
    ];
    const done = tasks.filter(Boolean).length;
    const kind: WeekCell['kind'] =
      date > today ? 'future' : !tasks.length ? 'none' : done === tasks.length ? 'full' : 'partial';
    return { date, kind, done, assigned: tasks.length, today: date === today };
  });
}
