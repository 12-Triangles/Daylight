import { describe, expect, it } from 'vitest';
import type { KidColumn, KidRow } from './chores-logic';
import type { Chip } from './home-logic';
import { kidSummary, nowIndex } from './phone-logic';

const row = (title: string, done: boolean): KidRow => ({
  key: title,
  taskId: title,
  taskType: 'chore',
  memberId: 'm',
  title,
  icon: '',
  stars: 0,
  sub: null,
  done,
});
const col = (over: Partial<KidColumn>): KidColumn => ({
  memberId: 'm',
  name: 'Mia',
  summaries: [],
  overdue: [],
  partLabel: 'Morning',
  routine: [],
  chores: [],
  allDone: false,
  later: 0,
  empty: false,
  ...over,
});

describe('kidSummary', () => {
  it('counts what is due and names the next thing', () => {
    expect(
      kidSummary(
        col({ overdue: [row('Brush', true)], chores: [row('Fish', false), row('Bed', false)] }),
      ),
    ).toEqual({ text: '1 of 3 · Fish next', done: false });
  });
  it('says all done or nothing today', () => {
    expect(kidSummary(col({ allDone: true }))).toEqual({ text: 'All done', done: true });
    expect(kidSummary(col({ allDone: true, later: 2 }))).toEqual({
      text: 'All done for now',
      done: true,
    });
    expect(kidSummary(col({ empty: true }))).toEqual({ text: 'Nothing today', done: false });
  });
});

describe('nowIndex', () => {
  const chip = (startMs: number, allDay = false) => ({ startMs, allDay }) as Chip;
  it('sits before the first timed event still to start, after all-day ones', () => {
    expect(nowIndex([chip(0, true), chip(10), chip(30)], 20)).toBe(2);
    expect(nowIndex([chip(0, true), chip(30)], 5)).toBe(1);
    expect(nowIndex([chip(10)], 20)).toBe(1);
    expect(nowIndex([], 20)).toBe(0);
  });
});
