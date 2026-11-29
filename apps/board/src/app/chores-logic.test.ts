import { describe, expect, it } from 'vitest';
import {
  kidColumn,
  mayTap,
  showsColumn,
  weekStrip,
  type ChoreItem,
  type RoutineItem,
} from './chores-logic.js';
import type { Completion, Member } from './home-logic.js';

const TZ = 'America/Chicago';
const NOW = Date.parse('2026-11-13T21:42:00Z'); // Fri Nov 13, 3:42 pm Chicago (afternoon)
const leo: Member = { memberId: 'mem_leo', name: 'Leo', color: 'rose', isKid: true, sort: 4 };

const r = (
  id: string,
  title: string,
  part: RoutineItem['partOfDay'],
  order: number,
  days = 'FREQ=DAILY',
): RoutineItem => ({
  routineId: id,
  title,
  assignee: 'mem_leo',
  partOfDay: part,
  order,
  days,
  active: true,
  icon: 'bed',
  stars: 0,
});
const c = (
  id: string,
  title: string,
  part: ChoreItem['partOfDay'],
  stars: number,
  recurrence = 'FREQ=DAILY',
): ChoreItem => ({
  choreId: id,
  title,
  assignee: 'mem_leo',
  recurrence,
  startDate: '2026-11-01',
  partOfDay: part,
  active: true,
  stars,
  icon: 'utensils',
});
const done = (
  taskId: string,
  date = '2026-11-13',
  at = `${date}T15:00:00Z`,
  undone = false,
): Completion => ({
  id: `${date}_${taskId}`,
  date,
  taskId,
  memberId: 'mem_leo',
  completedAt: at,
  undone,
});

const routines = [
  r('rtn_bed', 'Make bed', 'morning', 1),
  r('rtn_teeth', 'Brush teeth', 'morning', 2),
  r('rtn_unpack', 'Unpack backpack', 'afternoon', 1),
  r('rtn_read', 'Read 15 min', 'afternoon', 2),
  r('rtn_pjs', 'Pajamas', 'evening', 1),
];
const chores = [
  c('chr_toys', 'Toys away', 'any', 1),
  c('chr_table', 'Set the table', 'evening', 2),
  c('chr_mon', 'Trash out', 'any', 1, 'FREQ=WEEKLY;BYDAY=MO'),
];

describe('kidColumn', () => {
  it('summarizes earlier parts, keeps overdue steps, then the current routine and chores', () => {
    const col = kidColumn(
      leo,
      [leo],
      chores,
      routines,
      [done('rtn_teeth'), done('rtn_unpack')],
      NOW,
      TZ,
    );
    expect(col.summaries).toEqual([{ text: 'Morning · 1 of 2 done', complete: false }]);
    expect(col.overdue.map((x) => [x.title, x.sub])).toEqual([['Make bed', 'From this morning']]);
    expect(col.partLabel).toBe('Afternoon');
    expect(col.routine.map((x) => [x.title, x.done])).toEqual([
      ['Unpack backpack', true],
      ['Read 15 min', false],
    ]);
    expect(col.chores.map((x) => [x.title, x.sub, x.stars])).toEqual([
      ['Toys away', null, 1],
      ['Set the table', 'Evening', 2],
    ]);
    expect([col.allDone, col.empty]).toEqual([false, false]);
  });

  it('is all done when every due item is done; keeps a just-tapped earlier step', () => {
    const all = ['rtn_bed', 'rtn_teeth', 'rtn_unpack', 'rtn_read', 'chr_toys', 'chr_table'].map(
      (t) => done(t),
    );
    const col = kidColumn(leo, [leo], chores, routines, all, NOW, TZ, new Set(['rtn_bed|mem_leo']));
    expect(col.allDone).toBe(true);
    expect(col.later).toBe(1); // Pajamas this evening: "All done for now"
    expect(col.summaries[0]?.complete).toBe(true);
    expect(col.overdue.map((x) => [x.title, x.done])).toEqual([['Make bed', true]]);
  });

  it('honors undo and says empty when nothing is assigned', () => {
    const col = kidColumn(
      leo,
      [leo],
      chores,
      routines,
      [done('rtn_read'), done('rtn_read', '2026-11-13', '2026-11-13T16:00:00Z', true)],
      NOW,
      TZ,
    );
    expect(col.routine.find((x) => x.taskId === 'rtn_read')?.done).toBe(false);
    expect(kidColumn(leo, [leo], [], [], [], NOW, TZ).empty).toBe(true);
  });
});

describe('weekStrip', () => {
  it('marks full, partial, none and future days', () => {
    const cells = weekStrip(
      leo,
      [leo],
      '2026-11-08',
      [c('chr_mon', 'Trash out', 'any', 1, 'FREQ=WEEKLY;BYDAY=MO')],
      [r('rtn_bed', 'Make bed', 'morning', 1, 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR')],
      [done('rtn_bed', '2026-11-09'), done('chr_mon', '2026-11-09'), done('rtn_bed', '2026-11-13')],
      '2026-11-13',
    );
    expect(cells.map((x) => [x.date.slice(8), x.kind, `${x.done}/${x.assigned}`, x.today])).toEqual(
      [
        ['08', 'none', '0/0', false],
        ['09', 'full', '2/2', false],
        ['10', 'partial', '0/1', false],
        ['11', 'partial', '0/1', false],
        ['12', 'partial', '0/1', false],
        ['13', 'full', '1/1', true],
        ['14', 'future', '0/0', false],
      ],
    );
  });
});

describe('shared chores', () => {
  const mia: Member = { memberId: 'mem_mia', name: 'Mia', color: 'sky', isKid: true, sort: 5 };
  const alex: Member = { memberId: 'mem_alex', name: 'Alex', color: 'sage', isKid: false, sort: 1 };
  const family = [alex, leo, mia];
  const dog = { ...c('chr_dog', 'Feed the dog', 'any', 2), assignee: '*' };
  const pair = { ...c('chr_dish', 'Dishes', 'any', 1), assignee: 'mem_leo,mem_mia' };
  const claim = (suffix: string, memberId: string, undone = false, date = '2026-11-13') => ({
    id: `${date}_chr_dog_shared${suffix}`,
    date,
    taskId: 'chr_dog',
    memberId,
    completedAt: `${date}T15:00:00Z`,
    undone,
  });

  it('shows on every assignee, done for all with the doer named', () => {
    const cs = [claim('', 'mem_mia')];
    const rowOf = (m: Member) =>
      kidColumn(m, family, [dog, pair], [], cs, NOW, TZ).chores.find((x) => x.taskId === 'chr_dog');
    for (const m of family) {
      expect(rowOf(m)).toMatchObject({
        done: true,
        memberId: m.memberId,
        shared: { round: 0, doneBy: 'mem_mia', by: 'Mia' },
      });
    }
    // The pair chore is only on Leo's and Mia's lists; an individual chore has no `shared`.
    const alexCol = kidColumn(alex, family, [dog, pair], [], [], NOW, TZ);
    expect(alexCol.chores.map((x) => x.taskId)).toEqual(['chr_dog']);
    expect(kidColumn(leo, family, chores, routines, [], NOW, TZ).chores[0]?.shared).toBe(undefined);
  });

  it('gives adults a column only when they have something today', () => {
    const col = (cs: ChoreItem[]) => kidColumn(alex, family, cs, [], [], NOW, TZ);
    expect(showsColumn(alex, col([dog]))).toBe(true);
    expect(showsColumn(alex, col([pair]))).toBe(false);
    expect(showsColumn(leo, kidColumn(leo, family, [], [], [], NOW, TZ))).toBe(true);
  });

  it('counts a done shared chore for every assignee in the week strip', () => {
    const cells = (m: Member) =>
      weekStrip(m, family, '2026-11-08', [dog], [], [claim('', 'mem_mia')], '2026-11-13');
    for (const m of family) expect(cells(m)[5]).toMatchObject({ kind: 'full', done: 1 });
    expect(cells(leo)[4]).toMatchObject({ kind: 'partial', done: 0, assigned: 1 });
  });
});

describe('mayTap', () => {
  const tap = { key: 'k', taskId: 'chr_dog', taskType: 'chore' as const, memberId: 'mem_leo' };
  it('lets anyone tap a plain row or an open shared chore', () => {
    expect(mayTap({ ...tap, done: true })).toBe(true);
    expect(mayTap({ ...tap, done: false, shared: { round: 0, doneBy: null } })).toBe(true);
  });
  it('lets only the doer undo a shared chore', () => {
    expect(mayTap({ ...tap, done: true, shared: { round: 0, doneBy: 'mem_leo' } })).toBe(true);
    expect(mayTap({ ...tap, done: true, shared: { round: 0, doneBy: 'mem_mia' } })).toBe(false);
  });
  it("passes Home's shared row, which carries only the round", () => {
    expect(mayTap({ ...tap, done: true, shared: { round: 1 } })).toBe(true);
  });
});
