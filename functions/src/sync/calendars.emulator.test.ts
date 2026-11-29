import type { calendar_v3 } from '@googleapis/calendar';
import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { syncCalendarsOnce } from './calendars.js';
import { US_HOLIDAYS } from './calendars-model.js';

// Runs under `firebase emulators:exec "npm test"`; skipped when no emulator is up.
describe.skipIf(!process.env['FIRESTORE_EMULATOR_HOST'])('syncCalendars on the emulator', () => {
  // Own project: the sheets test runs in parallel and rewrites settings/board.
  const app = initializeApp({ projectId: 'demo-calendars-test' }, 'calendars-test');
  const db = getFirestore(app);
  afterAll(() => deleteApp(app));
  beforeAll(async () => {
    for (const c of ['events', 'calendars', '_sync']) await db.recursiveDelete(db.collection(c));
  });

  // Mocked Calendar: full lists return `events`, incremental ones return `changes` (or a 410).
  let events: calendar_v3.Schema$Event[] = [];
  let changes: calendar_v3.Schema$Event[] = [];
  let expired = false;
  const calls: string[] = [];
  const api = {
    events: {
      list: async (p: calendar_v3.Params$Resource$Events$List) => {
        if (p.calendarId !== 'fam') return { data: { items: [], nextSyncToken: 'other' } };
        calls.push(p.syncToken ? 'incremental' : 'full');
        if (p.syncToken && expired) throw Object.assign(new Error('Gone'), { status: 410 });
        return { data: { items: p.syncToken ? changes : events, nextSyncToken: 'tok' } };
      },
    },
  } as unknown as calendar_v3.Calendar;
  const ev = (id: string, summary: string, extra: calendar_v3.Schema$Event = {}) => ({
    id,
    summary,
    start: { dateTime: '2026-11-17T09:00:00-06:00' },
    end: { dateTime: '2026-11-17T10:00:00-06:00' },
    ...extra,
  });
  const now = new Date('2026-11-16T18:00:00Z');
  const ids = async () =>
    (await db.collection('events').where('calendarId', '==', 'fam').get()).docs
      .map((d) => d.id)
      .sort();

  it('full-syncs, then applies incremental changes, and resyncs on 410', async () => {
    await db.doc('settings/board').set({ calendarIds: { family: 'fam' } });
    events = [ev('a', 'Swim'), ev('b', 'Piano')];
    expect(await syncCalendarsOnce(api, db, now)).toMatchObject({ full: 2, written: 2 });
    expect(await ids()).toEqual(['fam_a', 'fam_b']);
    expect((await db.doc('calendars/fam').get()).data()).toEqual({
      name: 'Daylight · Family',
      kind: 'family',
    });
    expect((await db.doc(`calendars/${US_HOLIDAYS}`).get()).get('kind')).toBe('holidays');

    // Incremental: a rename and a cancellation; unchanged events aren't rewritten.
    changes = [ev('a', 'Swim lesson'), { id: 'b', status: 'cancelled' }];
    expect(await syncCalendarsOnce(api, db, now)).toMatchObject({
      full: 0,
      written: 1,
      deleted: 1,
    });
    expect((await db.doc('events/fam_a').get()).get('title')).toBe('Swim lesson');
    expect(await ids()).toEqual(['fam_a']);
    changes = [];
    expect(await syncCalendarsOnce(api, db, now)).toMatchObject({ written: 0, deleted: 0 });

    // 410: the token expired; a full sync replaces the calendar's docs.
    expired = true;
    calls.length = 0;
    events = [ev('c', 'Dentist')];
    expect(await syncCalendarsOnce(api, db, now)).toMatchObject({ full: 1 });
    expect(calls).toEqual(['incremental', 'full']);
    expect(await ids()).toEqual(['fam_c']);
    expired = false;

    // A day later the window rolls: full sync again without trying the token.
    calls.length = 0;
    await syncCalendarsOnce(api, db, new Date(now.getTime() + 25 * 3600e3));
    expect(calls).toEqual(['full']);

    // Family removed from Settings: its events and state go.
    await db.doc('settings/board').set({ calendarIds: {} });
    await syncCalendarsOnce(api, db, now);
    expect(await ids()).toEqual([]);
    expect((await db.doc('calendars/fam').get()).exists).toBe(false);
  });
});
