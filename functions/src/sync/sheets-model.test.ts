import { describe, expect, it } from 'vitest';
import {
  adultEmails,
  boardSettings,
  diff,
  hashOf,
  MIRRORED_TABS,
  tabDocs,
  starBalances,
} from './sheets-model.js';

const now = new Date('2026-11-16T12:00:00-06:00');
const chore = {
  chore_id: 'chr_1',
  title: 'Feed cat',
  assignee: 'mem_mia',
  recurrence: 'FREQ=DAILY',
  start_date: '2026-11-01',
  part_of_day: '',
  stars: '2',
  icon: '',
  active: 'TRUE',
  origin: '',
};

describe('sheets model', () => {
  it('mirrors every synced tab except Completions', () => {
    expect(MIRRORED_TABS).not.toContain('Completions');
    expect(MIRRORED_TABS).not.toContain('Settings');
    expect(MIRRORED_TABS).toContain('KIDA_Log');
  });

  it('parses rows into docs keyed by id, keeping the id field, without undefined', () => {
    const { docs, invalid } = tabDocs('Chores', [chore, { ...chore, chore_id: '' }], now);
    expect(invalid).toEqual([]);
    expect([...docs.keys()]).toEqual(['chr_1']);
    expect(docs.get('chr_1')).toEqual({
      choreId: 'chr_1',
      title: 'Feed cat',
      assignee: 'mem_mia',
      recurrence: 'FREQ=DAILY',
      startDate: '2026-11-01',
      partOfDay: 'any',
      stars: 2,
      active: true,
      origin: 'person',
    });
  });

  it('reports bad rows instead of dropping them silently', () => {
    const { docs, invalid } = tabDocs(
      'Chores',
      [
        { ...chore, stars: 'lots' },
        { ...chore, chore_id: 'a/b' },
      ],
      now,
    );
    expect(docs.size).toBe(0);
    expect(invalid.map((i) => i.id)).toEqual(['chr_1', 'a/b']);
  });

  it('renames extracted_json and keeps only 90 days of KIDA_Log', () => {
    const iq = tabDocs(
      'ImportQueue',
      [
        {
          item_id: 'imq_1',
          created_at: '2026-11-16T08:00:00-06:00',
          kind: 'event',
          source: 'gmail:abc',
          source_snippet: 'Game Saturday',
          extracted_json: '{"title":"Game"}',
          target_ref: '',
          confidence: '0.6',
          reason: 'low_confidence',
          status: '',
          decided_by: '',
          decided_at: '',
          result_ref: '',
        },
      ],
      now,
    );
    expect(iq.docs.get('imq_1')).toMatchObject({ extracted: { title: 'Game' }, status: 'pending' });
    expect(iq.docs.get('imq_1')).not.toHaveProperty('extractedJson');

    const log = (id: string, ts: string) => ({
      log_id: id,
      ts,
      action: 'events.upsert',
      source: 'gmail:x',
      outcome: 'written',
      actor: 'kida',
    });
    const kl = tabDocs(
      'KIDA_Log',
      [log('new', '2026-11-01T00:00:00-06:00'), log('old', '2026-07-01T00:00:00-05:00')],
      now,
    );
    expect([...kl.docs.keys()]).toEqual(['new']);
  });

  it('builds settings/board, leaving out blank or bad values', () => {
    const rows = Object.entries({
      timezone: 'America/Chicago',
      week_start: 'sun',
      sleep_window: '21:30-06:30',
      idle_return_seconds: '120',
      screensaver_minutes: '5',
      screensaver_enabled: 'false',
      screensaver_overlay: '',
      screensaver_shuffle: 'TRUE',
      screensaver_paused_until: '2026-11-18T21:30:00.000Z',
      weather_location: '',
      theme: 'light',
      calendar_id_family: 'fam@group',
      calendar_id_meals: '',
      pin_set: 'TRUE',
    }).map(([key, value]) => ({ key, value }));
    const { doc, invalid } = boardSettings(rows);
    expect(doc).toEqual({
      timezone: 'America/Chicago',
      weekStart: 'sun',
      sleepWindow: { start: '21:30', end: '06:30' },
      idleReturnSeconds: 120,
      screensaverMinutes: 5,
      screensaverEnabled: false,
      screensaverShuffle: true,
      screensaverPausedUntil: '2026-11-18T21:30:00.000Z',
      theme: 'light',
      calendarIds: { family: 'fam@group' },
      pinSet: true,
    });
    expect(invalid).toEqual([]); // blank is fine before H-5
    expect(boardSettings([{ key: 'weather_location', value: 'Dallas' }]).invalid).toContain(
      'settings.weatherLocation',
    );
    const withPlace = boardSettings([{ key: 'weather_location', value: '32.7,-96.8,Home, TX' }]);
    expect(withPlace.doc['weatherLocation']).toEqual({ lat: 32.7, lon: -96.8, label: 'Home, TX' });
  });

  it('lowercases and dedupes adult emails, skipping junk', () => {
    expect(
      adultEmails([
        { key: 'adult_emails', value: 'A@example.com, a@example.com ,nope, b@example.org' },
      ]),
    ).toEqual(['a@example.com', 'b@example.org']);
    expect(adultEmails([])).toEqual([]);
  });

  it('hashes by content, not key order', () => {
    expect(hashOf({ a: 1, b: [1, { c: 2, d: 3 }] })).toBe(hashOf({ b: [1, { d: 3, c: 2 }], a: 1 }));
    expect(hashOf({ a: 1 })).not.toBe(hashOf({ a: 2 }));
  });

  it('writes only changes and never deletes a row that is present but invalid', () => {
    const wanted = new Map([
      ['same', 'h1'],
      ['changed', 'h2'],
      ['new', 'h3'],
    ]);
    const manifest = { same: 'h1', changed: 'old', gone: 'x', broken: 'y' };
    expect(diff(wanted, manifest, new Set(['broken']))).toEqual({
      upsert: ['changed', 'new'],
      remove: ['gone'],
    });
  });
});

describe('starBalances', () => {
  it("sums deltas per member; weekEarned counts this week's earnings only", () => {
    const led = (memberId: string, delta: number, ts: string, reason = 'chore') => ({
      memberId,
      delta,
      ts,
      reason,
    });
    const ledger = new Map(
      Object.entries({
        a: led('mem_mia', 5, '2026-11-10T18:00:00-06:00'), // last week
        b: led('mem_mia', 3, '2026-11-15T09:00:00-06:00'), // Sunday, this week
        c: led('mem_mia', -4, '2026-11-16T09:00:00-06:00', 'redeem'),
        d: led('mem_mia', 2, '2026-11-17T09:00:00-06:00', 'adjust'),
        e: led('mem_leo', 1, '2026-11-17T23:30:00-06:00'), // the 18th in UTC, the 17th here
      }),
    );
    const now = new Date('2026-11-18T03:00:00Z'); // Tue 17th, 9pm Chicago
    const sun = starBalances(ledger, now, 'America/Chicago', 'sun');
    expect(sun.get('mem_mia')).toEqual({
      balance: 6,
      weekEarned: 3,
      recentIds: ['a', 'b', 'c', 'd'],
    });
    expect(sun.get('mem_leo')).toEqual({ balance: 1, weekEarned: 1, recentIds: ['e'] });
    expect(starBalances(ledger, now, 'America/Chicago', 'mon').get('mem_mia')).toMatchObject({
      balance: 6,
      weekEarned: 0,
    });
  });

  it('lists only the last 8 days of entry ids', () => {
    const ledger = new Map(
      Object.entries({
        old: { memberId: 'mem_mia', delta: 1, ts: '2026-11-09T02:59:00Z', reason: 'chore' },
        new: { memberId: 'mem_mia', delta: 1, ts: '2026-11-10T03:01:00Z', reason: 'chore' },
      }),
    );
    const now = new Date('2026-11-18T03:00:00Z');
    expect(starBalances(ledger, now, 'America/Chicago', 'sun').get('mem_mia')).toMatchObject({
      balance: 2,
      recentIds: ['new'],
    });
  });
});
