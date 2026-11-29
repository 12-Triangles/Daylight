import { describe, expect, it } from 'vitest';
import { eventPayload } from '@daylight/shared';
import { isPermanent } from './rows.js';
import {
  calendarFor,
  checkRow,
  eventBody,
  eventPatch,
  parseTarget,
  rowCells,
} from './apply-model.js';

describe('apply model', () => {
  it('builds a board/KIDA event with proposalId, members and countdown', () => {
    const p = eventPayload.parse({
      title: 'Field trip',
      start: '2026-11-20',
      end: '2026-11-21',
      allDay: true,
      members: ['mem_mia'],
      description: 'Pack a lunch',
      countdown: true,
    });
    expect(eventBody(p, 'imq_1', 'gmail:9')).toEqual({
      summary: 'Field trip',
      start: { date: '2026-11-20' },
      end: { date: '2026-11-21' },
      description: 'Pack a lunch',
      extendedProperties: {
        private: { proposalId: 'imq_1', source: 'gmail:9', members: 'mem_mia', countdown: '1' },
      },
    });
  });

  it('resolves calendars by Settings name or id, and refuses Meals', () => {
    const ids = { family: 'fam@g', countdowns: 'cd@g', meals: 'meals@g' };
    expect(calendarFor(undefined, ids)).toBe('fam@g');
    expect(calendarFor('countdowns', ids)).toBe('cd@g');
    expect(calendarFor('x@group.calendar.google.com', ids)).toBe('x@group.calendar.google.com');
    expect(() => calendarFor('meals', ids)).toThrow();
    let err: unknown;
    try {
      calendarFor('nope', ids);
    } catch (e) {
      err = e;
    }
    expect(isPermanent(err)).toBe(true);
  });

  it('patches only the changed event fields', () => {
    expect(
      eventPatch(
        { title: 'Swim', start: '2026-11-20T09:00:00-06:00', end: '2026-11-20T10:00:00-06:00' },
        false,
      ),
    ).toEqual({
      summary: 'Swim',
      start: { dateTime: '2026-11-20T09:00:00-06:00', timeZone: 'America/Chicago' },
      end: { dateTime: '2026-11-20T10:00:00-06:00', timeZone: 'America/Chicago' },
    });
    expect(eventPatch({ description: '' }, false)).toEqual({ description: '' }); // clears notes
    expect(eventPatch({ reminderMinutes: 30 }, false)).toEqual({
      reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 30 }] },
    });
    // null clears it, without falling back to the calendar's default reminders
    expect(eventPatch({ reminderMinutes: null }, false)).toEqual({
      reminders: { useDefault: false, overrides: [] },
    });
    expect(parseTarget('event:fam@g/ev_1')).toEqual({ calendarId: 'fam@g', eventId: 'ev_1' });
    expect(() => parseTarget('task:x/y')).toThrow();
  });

  it('turns payloads into Sheets cells and validates whole rows', () => {
    const row = rowCells({
      recipeId: 'rcp_1',
      name: 'Tacos',
      ingredients: [{ item: 'beans', qty: '1 can', aisle: 'pantry' }],
      tags: ['quick', 'kid'],
    });
    expect(row).toMatchObject({ recipe_id: 'rcp_1', name: 'Tacos', tags: 'quick,kid' });
    expect(checkRow('Recipes', { ...row, origin: 'person' })).toBe('rcp_1');
    expect(() =>
      checkRow('MealPlan', { meal_id: '2026-11-20_dinner', date: '2026-11-20', slot: 'dinner' }),
    ).toThrow(/recipe_id or a title/);
  });
});
