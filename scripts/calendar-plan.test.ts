import { describe, expect, it } from 'vitest';
import { planCalendars, US_HOLIDAYS } from './calendar-plan.js';

describe('calendar plan', () => {
  it('creates everything on an empty account', () => {
    expect(planCalendars([])).toEqual({
      found: {},
      create: [
        'calendar_id_family',
        'calendar_id_meals',
        'calendar_id_countdowns',
        'calendar_id_ics_mirror',
      ],
      holidays: false,
    });
  });

  it('reuses owned calendars by exact name and spots holidays', () => {
    const plan = planCalendars([
      { id: 'fam', summary: 'Daylight · Family', accessRole: 'owner' },
      { id: 'other', summary: 'Daylight · Meals', accessRole: 'reader' }, // shared in, not ours
      { id: US_HOLIDAYS, summary: 'Holidays in United States', accessRole: 'reader' },
    ]);
    expect(plan.found).toEqual({ calendar_id_family: 'fam' });
    expect(plan.create).not.toContain('calendar_id_family');
    expect(plan.create).toContain('calendar_id_meals');
    expect(plan.holidays).toBe(true);
  });

  it('keeps calendars saved in Settings whatever they are called', () => {
    const list = [
      { id: 'old', summary: 'Our calendar', accessRole: 'owner' },
      { id: 'new', summary: 'Daylight · Family', accessRole: 'owner' },
    ];
    const plan = planCalendars(list, { calendar_id_family: 'old', calendar_id_meals: '' });
    expect(plan.found).toEqual({ calendar_id_family: 'old' });
    expect(plan.create).toContain('calendar_id_meals');
  });

  it('stops when a saved calendar is missing or not owned', () => {
    const saved = { calendar_id_family: 'old' };
    expect(() => planCalendars([], saved)).toThrow(/calendar_id_family/);
    expect(() => planCalendars([{ id: 'old', accessRole: 'reader' }], saved)).toThrow(
      /calendar_id_family/,
    );
  });

  it('refuses duplicate names', () => {
    const dup = { summary: 'Daylight · Family', accessRole: 'owner' };
    expect(() =>
      planCalendars([
        { ...dup, id: 'a' },
        { ...dup, id: 'b' },
      ]),
    ).toThrow(/Two calendars/);
  });
});
