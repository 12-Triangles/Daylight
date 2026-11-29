import { eventDoc as eventSchema } from '@daylight/shared';
import { describe, expect, it } from 'vitest';
import { calendarsToSync, eventDoc, US_HOLIDAYS, type Cal } from './calendars-model.js';

const now = new Date('2026-11-16T18:00:00Z');
const family: Cal = { id: 'fam@group', name: 'Daylight · Family', kind: 'family' };
const members = new Set(['mem_mia', 'mem_leo']);

describe('calendars model', () => {
  it('lists the Daylight calendars, holidays and optional person calendars once each', () => {
    const cals = calendarsToSync({ family: 'fam@group', meals: 'meals@group' }, [
      { id: 'mem_alex', name: 'Alex', calendarId: 'alex@example.com' },
      { id: 'mem_mia', name: 'Mia' },
      { id: 'mem_odd', name: 'Odd', calendarId: 'fam@group' },
    ]);
    expect(cals.map((c) => [c.id, c.kind])).toEqual([
      ['fam@group', 'family'],
      ['meals@group', 'meals'],
      [US_HOLIDAYS, 'holidays'],
      ['alex@example.com', 'person'],
    ]);
  });

  it('maps a timed event with members and KIDA properties to a valid doc', () => {
    const doc = eventDoc(
      {
        id: 'ev1_20261117T150000Z',
        recurringEventId: 'ev1',
        summary: ' Swim ',
        location: 'Y pool',
        description: '<b>Bring</b> goggles<br>Tom &amp; Jerry &lt;3',
        status: 'confirmed',
        start: { dateTime: '2026-11-17T09:00:00-06:00' },
        end: { dateTime: '2026-11-17T10:00:00-06:00' },
        reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 30 }] },
        extendedProperties: {
          private: {
            members: 'mem_mia, mem_gone,mem_mia',
            kidaId: 'k'.repeat(64),
            source: 'gmail:1',
          },
        },
      },
      family,
      members,
      now,
    );
    expect(doc).toMatchObject({
      title: 'Swim',
      allDay: false,
      startMs: Date.parse('2026-11-17T15:00:00Z'),
      memberIds: ['mem_mia'],
      recurringEventId: 'ev1',
      description: 'Bring goggles\nTom & Jerry <3',
      kidaId: 'k'.repeat(64),
      countdown: false,
      reminderMinutes: 30,
      remindAtMs: Date.parse('2026-11-17T14:30:00Z'),
    });
    expect(eventSchema.omit({ syncedAt: true, hash: true }).parse(doc)).toBeTruthy();
  });

  it('puts all-day events at home midnight and counts down on the Countdowns calendar', () => {
    const doc = eventDoc(
      {
        id: 'trip',
        summary: 'Trip',
        start: { date: '2026-12-20' },
        end: { date: '2026-12-23' },
        reminders: { overrides: [{ method: 'popup', minutes: 900 }] }, // all-day: ignored
      },
      { id: 'cd', name: 'Daylight · Countdowns', kind: 'countdowns' },
      members,
      now,
    );
    expect(doc).toMatchObject({
      allDay: true,
      start: '2026-12-20',
      startMs: Date.parse('2026-12-20T06:00:00Z'),
      countdown: true,
      memberIds: [],
    });
    expect(doc).not.toHaveProperty('remindAtMs');
  });

  it('gives a person calendar its owner and drops cancelled or out-of-window events', () => {
    const person: Cal = { id: 'a', name: 'Alex', kind: 'person', memberId: 'mem_alex' };
    const ev = {
      id: 'x',
      start: { dateTime: '2026-11-18T12:00:00Z' },
      end: { dateTime: '2026-11-18T13:00:00Z' },
    };
    expect(eventDoc(ev, person, members, now)?.['memberIds']).toEqual(['mem_alex']);
    expect(eventDoc({ ...ev, status: 'cancelled' }, person, members, now)).toBeUndefined();
    const far = { id: 'y', start: { date: '2027-03-01' }, end: { date: '2027-03-02' } };
    expect(eventDoc(far, family, members, now)).toBeUndefined();
    const old = { id: 'z', start: { date: '2026-11-01' }, end: { date: '2026-11-02' } };
    expect(eventDoc(old, family, members, now)).toBeUndefined();
  });
});
