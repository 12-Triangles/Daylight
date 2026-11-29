import { describe, expect, it } from 'vitest';
import { expandDates, isValidRrule, occursOn } from './rrule.js';

describe('expandDates', () => {
  it('daily', () => {
    expect(expandDates('FREQ=DAILY', '2026-11-01', '2026-11-13', '2026-11-15')).toEqual([
      '2026-11-13',
      '2026-11-14',
      '2026-11-15',
    ]);
  });

  it('weekdays (BYDAY) skip the weekend', () => {
    // 2026-11-13 is a Friday.
    expect(
      expandDates('FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR', '2026-11-01', '2026-11-13', '2026-11-16'),
    ).toEqual(['2026-11-13', '2026-11-16']);
  });

  it('weekly on the anchor weekday, every other week', () => {
    expect(expandDates('FREQ=WEEKLY;INTERVAL=2', '2026-11-02', '2026-11-01', '2026-11-30')).toEqual(
      ['2026-11-02', '2026-11-16', '2026-11-30'],
    );
  });

  it('crosses the DST change without shifting days', () => {
    // US DST ends 2026-11-01.
    expect(expandDates('FREQ=DAILY', '2026-10-30', '2026-10-31', '2026-11-02')).toEqual([
      '2026-10-31',
      '2026-11-01',
      '2026-11-02',
    ]);
  });

  it('nothing before the anchor', () => {
    expect(expandDates('FREQ=DAILY', '2026-11-14', '2026-11-10', '2026-11-13')).toEqual([]);
  });

  it('blank rule is a one-off on the start date', () => {
    expect(expandDates(undefined, '2026-11-14', '2026-11-10', '2026-11-20')).toEqual([
      '2026-11-14',
    ]);
    expect(expandDates('', '2026-11-14', '2026-11-15', '2026-11-20')).toEqual([]);
  });

  it('occursOn', () => {
    expect(occursOn('FREQ=WEEKLY;BYDAY=SA,SU', '2026-11-01', '2026-11-14')).toBe(true);
    expect(occursOn('FREQ=WEEKLY;BYDAY=SA,SU', '2026-11-01', '2026-11-13')).toBe(false);
  });

  it('occursOn (cached by month) agrees with expandDates on every day, edges included', () => {
    const rules = [
      'FREQ=DAILY;INTERVAL=3',
      'FREQ=WEEKLY;BYDAY=MO,TH',
      'FREQ=MONTHLY;BYMONTHDAY=-1',
    ];
    for (const rule of rules) {
      const expected = new Set(expandDates(rule, '2027-12-15', '2027-12-01', '2028-03-31'));
      for (let t = Date.UTC(2027, 11, 1); t <= Date.UTC(2028, 2, 31); t += 86_400_000) {
        const day = new Date(t).toISOString().slice(0, 10);
        expect(occursOn(rule, '2027-12-15', day), `${rule} ${day}`).toBe(expected.has(day));
      }
    }
    expect(occursOn(undefined, '2026-11-14', '2026-11-14')).toBe(true);
    expect(occursOn('', '2026-11-14', '2026-11-15')).toBe(false);
  });
});

describe('isValidRrule', () => {
  it.each(['FREQ=DAILY', 'FREQ=WEEKLY;BYDAY=MO,WE,FR', 'FREQ=MONTHLY;BYMONTHDAY=1'])(
    'accepts %s',
    (r) => expect(isValidRrule(r)).toBe(true),
  );
  it.each(['', 'BYDAY=MO', 'FREQ=NOPE', 'DTSTART:20261101T000000Z\nRRULE:FREQ=DAILY'])(
    'rejects %j',
    (r) => expect(isValidRrule(r)).toBe(false),
  );
});
