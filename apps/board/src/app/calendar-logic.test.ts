import { describe, expect, it } from 'vitest';
import {
  hourLabels,
  layoutDay,
  nowOffset,
  rangeFor,
  startOfWeek,
  visible,
} from './calendar-logic.js';
import type { Chip } from './home-logic.js';

const TZ = 'America/Chicago';
const ms = (local: string) => Date.parse(`${local}-06:00`); // CST

function chip(id: string, start: string, end: string, memberIds: string[] = []): Chip {
  return {
    id,
    time: '',
    title: id,
    color: 'family',
    past: false,
    allDay: false,
    startMs: ms(start),
    endMs: ms(end),
    memberIds,
  };
}

describe('rangeFor', () => {
  it('week follows the week-start setting; rows always start Monday', () => {
    expect(rangeFor('week', '2026-11-13', 'sun')).toMatchObject({
      title: 'November 8 – 14',
      prev: '2026-11-06',
      next: '2026-11-20',
    });
    expect(rangeFor('week', '2026-11-13', 'mon').days[0]).toBe('2026-11-09');
    const rows = rangeFor('rows', '2026-11-15', 'sun'); // a Sunday
    expect([rows.days[0], rows.days[6], rows.title]).toEqual([
      '2026-11-09',
      '2026-11-15',
      'November 9 – 15',
    ]);
  });

  it('month covers whole weeks; titles and steps', () => {
    const m = rangeFor('month', '2026-11-13', 'sun');
    expect([m.title, m.days.length, m.days[0], m.days.at(-1), m.prev, m.next]).toEqual([
      'November 2026',
      35,
      '2026-11-01',
      '2026-12-05',
      '2026-10-01',
      '2026-12-01',
    ]);
    expect(rangeFor('month', '2026-08-20', 'sun').days.length).toBe(42); // Aug 2026 spans 6 weeks
  });

  it('day, schedule and cross-month spans', () => {
    expect(rangeFor('day', '2026-11-15', 'sun').title).toBe('Sunday, November 15');
    expect(rangeFor('schedule', '2026-11-25', 'sun')).toMatchObject({
      title: 'November 25 – December 8',
      next: '2026-12-09',
    });
    expect(startOfWeek('2026-11-15', 'mon')).toBe('2026-11-09');
  });
});

describe('visible', () => {
  it('hides owned events whose owners are all off; family events always show', () => {
    const off = new Set(['mem_leo']);
    expect(visible(chip('a', '2026-11-13T09:00:00', '2026-11-13T10:00:00', ['mem_leo']), off)).toBe(
      false,
    );
    expect(
      visible(chip('b', '2026-11-13T09:00:00', '2026-11-13T10:00:00', ['mem_leo', 'mem_mia']), off),
    ).toBe(true);
    expect(visible(chip('c', '2026-11-13T09:00:00', '2026-11-13T10:00:00'), off)).toBe(true);
  });
});

describe('layoutDay', () => {
  const day = '2026-11-14';
  it('places events at 120px per hour from 6:00 and splits overlaps into lanes', () => {
    const placed = layoutDay(
      [
        chip('piano', `${day}T09:00:00`, `${day}T10:00:00`),
        chip('soccer', `${day}T09:00:00`, `${day}T10:30:00`),
        chip('party', `${day}T12:30:00`, `${day}T14:30:00`),
      ],
      day,
      TZ,
    );
    expect(placed.map((p) => [p.chip.id, p.top, p.height, p.lane, p.lanes])).toEqual([
      ['soccer', 360, 174, 0, 2],
      ['piano', 360, 114, 1, 2],
      ['party', 780, 234, 0, 1],
    ]);
  });

  it('reuses a free lane and clamps to the 6:00–22:00 window', () => {
    const placed = layoutDay(
      [
        chip('long', `${day}T09:00:00`, `${day}T12:00:00`),
        chip('a', `${day}T09:00:00`, `${day}T10:00:00`),
        chip('b', `${day}T10:00:00`, `${day}T11:00:00`),
        chip('early', `${day}T05:00:00`, `${day}T06:30:00`),
        chip('late', `${day}T22:30:00`, `${day}T23:00:00`),
      ],
      day,
      TZ,
    );
    const by = Object.fromEntries(placed.map((p) => [p.chip.id, p]));
    expect([by['b']?.lane, by['b']?.lanes]).toEqual([1, 2]);
    expect([by['early']?.top, by['early']?.height]).toEqual([0, 64]);
    expect(by['late']?.top).toBe(1920 - 64);
  });

  it('places the now-line and labels hours', () => {
    expect(nowOffset(ms('2026-11-13T15:42:00'), '2026-11-13', TZ)).toBe(1164);
    expect(nowOffset(ms('2026-11-13T05:00:00'), '2026-11-13', TZ)).toBeNull();
    expect(hourLabels().map((h) => h.label)).toEqual([
      '7 AM',
      '8 AM',
      '9 AM',
      '10 AM',
      '11 AM',
      'Noon',
      '1 PM',
      '2 PM',
      '3 PM',
      '4 PM',
      '5 PM',
      '6 PM',
      '7 PM',
      '8 PM',
      '9 PM',
    ]);
  });
});
