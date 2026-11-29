import { describe, expect, it } from 'vitest';
import {
  buildWeek,
  choreCard,
  groceryCard,
  partAt,
  type Chore,
  type Completion,
  type Event,
  type Item,
  type Member,
  type Routine,
} from './home-logic.js';

const TZ = 'America/Chicago';
const NOW = Date.parse('2026-11-13T21:42:00Z'); // Fri Nov 13, 3:42 pm in Chicago (afternoon)
const ms = (local: string) => Date.parse(`${local}-06:00`); // CST

const members: Member[] = [
  { memberId: 'mem_alex', name: 'Alex', color: 'sage', isKid: false, sort: 1 },
  { memberId: 'mem_mia', name: 'Mia', color: 'sky', isKid: true, sort: 3 },
  { memberId: 'mem_leo', name: 'Leo', color: 'rose', isKid: true, sort: 4 },
];

function ev(id: string, start: string, end: string, memberIds: string[], allDay = false): Event {
  return {
    calendarId: 'cal',
    eventId: id,
    title: id,
    allDay,
    start,
    end,
    startMs: allDay ? ms(`${start}T00:00:00`) : ms(start),
    endMs: allDay ? ms(`${end}T00:00:00`) : ms(end),
    memberIds,
    countdown: false,
  };
}

describe('partAt', () => {
  it('splits the day at 12:00 and 17:00 home time', () => {
    expect(partAt(ms('2026-11-13T11:59:00'), TZ)).toBe('morning');
    expect(partAt(ms('2026-11-13T12:00:00'), TZ)).toBe('afternoon');
    expect(partAt(ms('2026-11-13T17:00:00'), TZ)).toBe('evening');
  });
});

describe('buildWeek', () => {
  const week = buildWeek(
    [
      ev('swim', '2026-11-13T16:30:00', '2026-11-13T17:30:00', ['mem_mia']),
      ev('dentist', '2026-11-13T10:00:00', '2026-11-13T11:00:00', ['mem_alex']),
      ev('trip', '2026-11-18', '2026-11-20', ['mem_mia'], true),
      ev('pizza', '2026-11-14T18:00:00', '2026-11-14T19:00:00', ['mem_mia', 'mem_leo']),
      ev('later', '2026-11-25T09:00:00', '2026-11-25T10:00:00', []),
    ],
    members,
    NOW,
    TZ,
  );

  it('rolls 7 days from today with Today on the first card', () => {
    expect(week.map((d) => `${d.dow} ${d.num}`)).toEqual([
      'Today Fri 13',
      'Sat 14',
      'Sun 15',
      'Mon 16',
      'Tue 17',
      'Wed 18',
      'Thu 19',
    ]);
  });

  it('orders chips by time, dims the past and colors by owner', () => {
    expect(week[0]?.chips).toMatchObject([
      { id: 'cal_dentist', time: '10:00', title: 'dentist', color: 'sage', past: true },
      { id: 'cal_swim', time: '4:30', title: 'swim', color: 'sky', past: false },
    ]);
    expect(week[1]?.chips[0]?.color).toBe('family'); // two owners
  });

  it('spreads all-day events over their days (end exclusive)', () => {
    expect(week.map((d) => d.chips.filter((c) => c.time === 'All day').length)).toEqual([
      0, 0, 0, 0, 0, 1, 1,
    ]);
  });
});

describe('choreCard', () => {
  const routines: Routine[] = [
    r('rtn_bed', 'Make bed', 'mem_leo', 'morning', 1),
    r('rtn_teeth', 'Brush teeth', 'mem_mia', 'morning', 1),
    r('rtn_read', 'Read 15 min', 'mem_leo', 'afternoon', 2),
    r('rtn_snack', 'Snack cleanup', 'mem_leo', 'afternoon', 1),
    r('rtn_pjs', 'Pajamas', 'mem_leo', 'evening', 1),
    r('rtn_mon', 'Library book', 'mem_leo', 'afternoon', 3, 'FREQ=WEEKLY;BYDAY=MO'),
  ];
  const chores: Chore[] = [
    {
      choreId: 'chr_table',
      title: 'Set the table',
      assignee: 'mem_leo',
      recurrence: 'FREQ=DAILY',
      startDate: '2026-11-01',
      partOfDay: 'evening',
      active: true,
    },
    {
      choreId: 'chr_alex',
      title: 'Taxes',
      assignee: 'mem_alex',
      recurrence: undefined,
      startDate: '2026-11-13',
      partOfDay: 'any',
      active: true,
    },
  ];
  const completions: Completion[] = [
    done('rtn_teeth', 'mem_mia', '2026-11-13T13:00:00Z'),
    done('rtn_snack', 'mem_leo', '2026-11-13T21:00:00Z'),
    done('rtn_read', 'mem_leo', '2026-11-13T21:10:00Z'),
    { ...done('rtn_read', 'mem_leo', '2026-11-13T21:20:00Z'), id: 'undo', undone: true },
  ];

  it('shows now, unfinished earlier items and later chores, adults included', () => {
    const card = choreCard(chores, routines, members, completions, NOW, TZ);
    expect(card.rows.map((x) => [x.title, x.sub, x.done])).toEqual([
      ['Taxes', null, false],
      ['Make bed', 'From this morning', false],
      ['Snack cleanup', null, true],
      ['Read 15 min', null, false], // undone after being done
      ['Set the table', 'Evening', false],
    ]);
    expect(card.meta).toBe('Afternoon · Alex 1 left · Leo 3 left');
  });

  it('says All done when every row is done', () => {
    const all = [
      ...completions.slice(0, 2),
      done('rtn_bed', 'mem_leo', '2026-11-13T14:00:00Z'),
      done('rtn_read', 'mem_leo', '2026-11-13T21:30:00Z'),
      done('chr_table', 'mem_leo', '2026-11-13T21:31:00Z'),
      done('chr_alex', 'mem_alex', '2026-11-13T21:32:00Z'),
    ];
    expect(choreCard(chores, routines, members, all, NOW, TZ).meta).toBe('Afternoon · All done');
  });

  describe('shared chore', () => {
    const dishes: Chore = {
      choreId: 'chr_dishes',
      title: 'Dishes',
      assignee: 'mem_alex,mem_mia',
      recurrence: 'FREQ=DAILY',
      startDate: '2026-11-01',
      partOfDay: 'any',
      active: true,
    };
    const claim = (memberId: string, id: string): Completion => ({
      ...done('chr_dishes', memberId, '2026-11-13T21:00:00Z'),
      id,
    });

    it('is one open row on its first person, claiming round 0', () => {
      const rows = choreCard([dishes], [], members, [], NOW, TZ).rows;
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ memberId: 'mem_alex', done: false, shared: { round: 0 } });
    });

    it('is done as its doer once anyone claims it', () => {
      const rows = choreCard(
        [dishes],
        [],
        members,
        [claim('mem_mia', '2026-11-13_chr_dishes_shared')],
        NOW,
        TZ,
      ).rows;
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ memberId: 'mem_mia', done: true, shared: { round: 0 } });
    });

    it('opens the next round after an undo', () => {
      const undo = { ...claim('mem_mia', '2026-11-13_chr_dishes_shared_undo'), undone: true };
      const rows = choreCard(
        [dishes],
        [],
        members,
        [claim('mem_mia', '2026-11-13_chr_dishes_shared'), undo],
        NOW,
        TZ,
      ).rows;
      expect(rows[0]).toMatchObject({ memberId: 'mem_alex', done: false, shared: { round: 1 } });
    });
  });
});

describe('groceryCard', () => {
  const item = (
    id: string,
    aisle: string | undefined,
    checked = false,
    updatedAt = '2026-11-10T00:00:00Z',
  ): Item => ({
    id,
    title: id,
    aisle,
    checked,
    position: id,
    updatedAt,
  });

  it('groups by aisle in store order, unknown aisles next, Other last, keeping items checked today', () => {
    const { aisles, count } = groceryCard(
      [
        item('limes', 'produce'),
        item('avocados', 'produce'),
        item('foil', undefined),
        item('candles', 'party'),
        item('milk', 'dairy', true, '2026-11-13T20:00:00Z'),
        item('old', 'dairy', true),
      ],
      NOW,
      TZ,
    );
    expect(aisles.map((a) => [a.label, a.items.map((i) => i.id)])).toEqual([
      ['Produce', ['avocados', 'limes']],
      ['Dairy', ['milk']],
      ['Party', ['candles']],
      ['Other', ['foil']],
    ]);
    expect(count).toBe(4);
  });
});

function r(
  routineId: string,
  title: string,
  assignee: string,
  partOfDay: Routine['partOfDay'],
  order: number,
  days = 'FREQ=DAILY',
): Routine {
  return { routineId, title, assignee, partOfDay, order, days, active: true };
}

function done(taskId: string, memberId: string, completedAt: string): Completion {
  return {
    id: `${taskId}_${memberId}`,
    date: '2026-11-13',
    taskId,
    memberId,
    completedAt,
    undone: false,
  };
}
