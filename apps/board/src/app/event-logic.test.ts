import { describe, expect, it } from 'vitest';
import {
  countdownText,
  formFrom,
  newForm,
  proposalDoc,
  reminderLabel,
  stepReminder,
  weatherText,
  withProposals,
  type CalEvent,
  type Proposal,
} from './event-logic.js';

const TZ = 'America/Chicago';

const event: CalEvent = {
  id: 'fam_ev1',
  calendarId: 'fam',
  eventId: 'ev1',
  title: 'Dentist',
  allDay: false,
  start: '2026-11-18T15:30:00Z',
  end: '2026-11-18T16:30:00Z',
  startMs: Date.parse('2026-11-18T15:30:00Z'),
  endMs: Date.parse('2026-11-18T16:30:00Z'),
  memberIds: ['mem_mia'],
  countdown: false,
  source: 'board',
};

describe('proposalDoc', () => {
  it('timed: local times become UTC instants; a past-midnight end rolls to the next day', () => {
    const f = { ...newForm('2026-11-18', '22:30'), title: ' Late game ', end: '00:15' };
    expect(proposalDoc(f, TZ)).toEqual({
      title: 'Late game',
      allDay: false,
      start: '2026-11-19T04:30:00.000Z',
      end: '2026-11-19T06:15:00.000Z',
      memberIds: [],
      reminderMinutes: null, // timed: always sent, so an edit can clear it
      createdBy: 'board-pin',
      writeState: 'pending',
    });
  });

  it('all-day ends the next day (exclusive); edits carry editOf, a trimmed place and notes', () => {
    const f = {
      ...newForm('2026-11-30'),
      title: 'Trip',
      allDay: true,
      location: ' Lake ',
      description: ' Bring towels\n',
    };
    expect(proposalDoc(f, TZ, 'fam_ev1')).toMatchObject({
      start: '2026-11-30',
      end: '2026-12-01',
      location: 'Lake',
      description: 'Bring towels',
      editOf: 'fam_ev1',
    });
    // all-day leaves Google's reminders alone
    expect(proposalDoc({ ...f, reminderMinutes: 30 }, TZ)).not.toHaveProperty('reminderMinutes');
  });

  it('round-trips an event through the form', () => {
    const f = formFrom({ ...event, description: 'Fluoride', reminderMinutes: 45 }, TZ);
    expect(f).toMatchObject({
      date: '2026-11-18',
      start: '09:30',
      end: '10:30',
      description: 'Fluoride',
      reminderMinutes: 45,
    });
    expect(proposalDoc(f, TZ)).toMatchObject({ reminderMinutes: 45 });
    expect(proposalDoc(newForm('2026-11-30'), TZ)).not.toHaveProperty('description');
    expect(proposalDoc(f, TZ)).toMatchObject({ start: event.start.replace('Z', '.000Z') });
  });
});

describe('reminders', () => {
  it('steps by 5 min under an hour, 30 min under a day, then days, within 5 min – 4 weeks', () => {
    expect(stepReminder(55, 1)).toBe(60);
    expect(stepReminder(60, 1)).toBe(90);
    expect(stepReminder(60, -1)).toBe(55);
    expect(stepReminder(1410, 1)).toBe(1440);
    expect(stepReminder(1440, 1)).toBe(2880);
    expect(stepReminder(2880, -1)).toBe(1440);
    expect(stepReminder(1440, -1)).toBe(1410);
    expect(stepReminder(5, -1)).toBe(5);
    expect(stepReminder(40320, 1)).toBe(40320);
  });

  it('labels a reminder', () => {
    expect(reminderLabel(0)).toBe('At start');
    expect(reminderLabel(45)).toBe('45 min before');
    expect(reminderLabel(90)).toBe('1 hr 30 min before');
    expect(reminderLabel(2880)).toBe('2 days before');
    expect(reminderLabel(1500)).toBe('1 day 1 hr before');
    expect(reminderLabel(45, true)).toBe('45 min');
  });
});

describe('withProposals', () => {
  const p = (id: string, extra: Partial<Proposal>): Proposal => ({
    id,
    title: 'New',
    start: '2026-11-19',
    end: '2026-11-20',
    allDay: true,
    memberIds: [],
    writeState: 'pending',
    ...extra,
  });

  it('adds pending adds, replaces edited events, and drops done proposals', () => {
    const out = withProposals(
      [event],
      [
        p('a', {}),
        p('b', { writeState: 'done' }),
        p('c', { editOf: 'fam_ev1', title: 'Dentist (moved)', writeState: 'error' }),
      ],
      TZ,
    );
    expect(out.map((e) => [e.id, e.title, e.pending])).toEqual([
      ['fam_ev1', 'Dentist (moved)', 'error'],
      ['pending_a', 'New', 'pending'],
    ]);
    expect(out[1]?.startMs).toBe(Date.parse('2026-11-19T06:00:00Z'));
  });
});

describe('badges', () => {
  it('counts down to the start date and stops once past', () => {
    expect(countdownText(event, '2026-11-18')).toBe('Today');
    expect(countdownText(event, '2026-11-17')).toBe('Tomorrow');
    expect(countdownText(event, '2026-11-08')).toBe('In 10 days');
    expect(countdownText(event, '2026-11-19')).toBeNull();
  });

  it('mentions rain from 20%', () => {
    const w = { tempHighF: 51.6, tempLowF: 38.2, code: 61, at: 'x' };
    expect(weatherText({ ...w, precipPct: 10 })).toBe('52° / 38°');
    expect(weatherText({ ...w, precipPct: 40 })).toBe('52° / 38° · 40% rain');
  });
});
