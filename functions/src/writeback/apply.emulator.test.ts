import type { calendar_v3 } from '@googleapis/calendar';
import type { sheets_v4 } from '@googleapis/sheets';
import type { tasks_v1 } from '@googleapis/tasks';
import { sheetHeaders, type SheetTab } from '@daylight/shared';
import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { applyDecision, writeProposedEvent, type ApplyApis } from './apply.js';

// Runs under `firebase emulators:exec "npm test"`; skipped when no emulator is up.
describe.skipIf(!process.env['FIRESTORE_EMULATOR_HOST'])('proposal apply on the emulator', () => {
  // Own project: the sheets test runs in parallel and rewrites settings/board.
  const app = initializeApp({ projectId: 'demo-apply-test' }, 'apply-test');
  const db = getFirestore(app);
  afterAll(() => deleteApp(app));
  beforeAll(async () => {
    for (const c of ['proposedEvents', 'importQueue', 'settings'])
      await db.recursiveDelete(db.collection(c));
    await db.doc('settings/board').set({ calendarIds: { family: 'fam', countdowns: 'cd' } });
  });

  // Mocked Calendar: events by calendar, searchable by private proposalId.
  const cal: Record<string, calendar_v3.Schema$Event[]> = {};
  let inserts = 0;
  const calendar = {
    calendarList: {
      get: async ({ calendarId }: { calendarId: string }) => ({
        data: { accessRole: calendarId === 'read-only' ? 'reader' : 'owner' },
      }),
    },
    events: {
      list: async ({
        calendarId,
        privateExtendedProperty,
      }: calendar_v3.Params$Resource$Events$List) => {
        const [k, v] = String(privateExtendedProperty?.[0]).split('=');
        const items = (cal[calendarId ?? ''] ?? []).filter(
          (e) => e.extendedProperties?.private?.[k ?? ''] === v,
        );
        return { data: { items } };
      },
      insert: async ({ calendarId, requestBody }: calendar_v3.Params$Resource$Events$Insert) => {
        inserts++;
        const ev = { ...requestBody, id: `ev${inserts}` };
        (cal[calendarId ?? ''] ??= []).push(ev);
        return { data: ev };
      },
      get: async ({ calendarId, eventId }: { calendarId: string; eventId: string }) => ({
        data: cal[calendarId]?.find((e) => e.id === eventId) ?? {},
      }),
      patch: async ({
        calendarId,
        eventId,
        requestBody,
      }: calendar_v3.Params$Resource$Events$Patch) => {
        const ev = cal[calendarId ?? '']?.find((e) => e.id === eventId);
        Object.assign(ev ?? {}, requestBody);
        return { data: ev };
      },
    },
  } as unknown as calendar_v3.Calendar;

  // Mocked Tasks: one Grocery list.
  const tasks: tasks_v1.Schema$Task[] = [];
  const tasksApi = {
    tasklists: { list: async () => ({ data: { items: [{ id: 'tl_g', title: 'Grocery' }] } }) },
    tasks: {
      insert: async ({ requestBody }: { requestBody: tasks_v1.Schema$Task }) => {
        const t = { ...requestBody, id: `t${tasks.length + 1}` };
        tasks.push(t);
        return { data: t };
      },
    },
  } as unknown as tasks_v1.Tasks;

  // Mocked Sheets grid with get (header or whole tab), batchGet, append and update.
  const grid: Partial<Record<SheetTab, string[][]>> = {};
  const tab = (range: string) => range.replace(/'/g, '').split('!')[0] as SheetTab;
  const rows = (t: SheetTab) => (grid[t] ??= [sheetHeaders(t)]);
  const sheets = {
    spreadsheets: {
      values: {
        batchGet: async ({ ranges }: { ranges: string[] }) => ({
          data: { valueRanges: ranges.map((r) => ({ values: rows(tab(r)) })) },
        }),
        get: async ({ range }: { range: string }) => ({
          data: {
            values: range.includes('!1:1') ? rows(tab(range)).slice(0, 1) : rows(tab(range)),
          },
        }),
        append: async ({
          range,
          requestBody,
        }: {
          range: string;
          requestBody: { values: string[][] };
        }) => {
          rows(tab(range)).push(...requestBody.values);
          return { data: {} };
        },
        update: async ({
          range,
          requestBody,
        }: {
          range: string;
          requestBody: { values: string[][] };
        }) => {
          const n = Number(/!A(\d+)/.exec(range)?.[1]);
          rows(tab(range))[n - 1] = requestBody.values[0] ?? [];
          return { data: {} };
        },
      },
    },
  } as unknown as sheets_v4.Sheets;
  const cell = (t: SheetTab, id: string, name: string) => {
    const [head = [], ...body] = rows(t);
    return body.find((r) => r[0] === id)?.[head.indexOf(name)];
  };
  const apis: ApplyApis = { calendar, tasks: tasksApi, sheets };

  /** One pending ImportQueue item in both the sheet and Firestore, with an adult decision. */
  async function item(
    id: string,
    kind: string,
    extracted: object,
    extra: Record<string, unknown> = {},
  ) {
    const head = sheetHeaders('ImportQueue');
    const row: Record<string, string> = {
      item_id: id,
      created_at: '2026-11-16T08:00:00-06:00',
      kind,
      source: 'gmail:42',
      extracted_json: JSON.stringify(extracted),
      confidence: '0.6',
      reason: 'low_confidence',
      status: 'pending',
      target_ref: String(extra['targetRef'] ?? ''),
    };
    rows('ImportQueue').push(head.map((h) => row[h] ?? ''));
    await db.doc(`importQueue/${id}`).set({
      createdAt: row['created_at'],
      kind,
      source: 'gmail:42',
      sourceSnippet: '',
      extracted,
      confidence: 0.6,
      reason: 'low_confidence',
      status: 'pending',
      decision: { action: 'approve', by: 'alex@example.com', at: '2026-11-16T09:00:00-06:00' },
      syncedAt: new Date(),
      hash: 'h',
      ...extra,
    });
  }

  it('creates a board proposal on Family once, even when retried', async () => {
    await db.doc('proposedEvents/pe1').set({
      title: 'Dentist',
      start: '2026-11-20T09:00:00-06:00',
      end: '2026-11-20T10:00:00-06:00',
      allDay: false,
      memberIds: ['mem_mia'],
      createdBy: 'board',
      writeState: 'pending',
    });
    const id = await writeProposedEvent(calendar, db, 'pe1');
    expect(cal['fam']?.[0]?.extendedProperties?.private).toEqual({
      proposalId: 'pe1',
      source: 'board',
      members: 'mem_mia',
    });
    expect((await db.doc('proposedEvents/pe1').get()).data()).toMatchObject({
      writeState: 'done',
      eventId: id,
    });
    // A retry after Google wrote it but before Firestore heard back finds the event by proposalId.
    await db.doc('proposedEvents/pe1').update({ writeState: 'pending' });
    expect(await writeProposedEvent(calendar, db, 'pe1')).toBe(id);
    expect(cal['fam']).toHaveLength(1);
  });

  it('writes a weekly event to a connected writable calendar in the household time zone', async () => {
    await db.doc('settings/board').update({ timezone: 'America/New_York' });
    await db.doc('members/schedule-owner').set({ calendarId: 'writable-person', active: true });
    await db.doc('members/read-only-owner').set({ calendarId: 'read-only', active: true });
    const event = {
      title: 'Soccer practice',
      start: '2026-11-20T20:00:00Z',
      end: '2026-11-20T21:00:00Z',
      allDay: false,
      memberIds: [],
      createdBy: 'board',
      writeState: 'pending',
      repeat: 'weekly',
    };
    await db
      .doc('proposedEvents/weekly-writable')
      .set({ ...event, targetCalendarId: 'writable-person' });
    await writeProposedEvent(calendar, db, 'weekly-writable');
    expect(cal['writable-person']?.[0]).toMatchObject({
      recurrence: ['RRULE:FREQ=WEEKLY'],
      start: { timeZone: 'America/New_York' },
    });
    await db
      .doc('proposedEvents/weekly-read-only')
      .set({ ...event, targetCalendarId: 'read-only' });
    await expect(writeProposedEvent(calendar, db, 'weekly-read-only')).rejects.toThrow('read only');
    await db
      .doc('proposedEvents/weekly-disconnected')
      .set({ ...event, targetCalendarId: 'disconnected' });
    await expect(writeProposedEvent(calendar, db, 'weekly-disconnected')).rejects.toThrow(
      'no longer connected',
    );
  });

  it('edits a board-added event in place, keeping its private properties', async () => {
    cal['fam'] = [
      {
        id: 'evB',
        summary: 'Dentist',
        extendedProperties: { private: { proposalId: 'pe0', source: 'board', members: '' } },
      },
    ];
    await db.doc('events/fam_evB').set({ calendarId: 'fam', eventId: 'evB', source: 'board' });
    const edit = {
      title: 'Dentist (moved)',
      start: '2026-11-21T09:00:00-06:00',
      end: '2026-11-21T10:00:00-06:00',
      allDay: false,
      memberIds: ['mem_leo'],
      createdBy: 'board-pin',
      writeState: 'pending',
      editOf: 'fam_evB',
    };
    await db.doc('proposedEvents/pe2').set(edit);
    expect(await writeProposedEvent(calendar, db, 'pe2')).toBe('evB');
    expect(cal['fam']).toHaveLength(1);
    expect(cal['fam']?.[0]).toMatchObject({
      summary: 'Dentist (moved)',
      location: '',
      start: { dateTime: '2026-11-21T09:00:00-06:00' },
      extendedProperties: { private: { proposalId: 'pe0', source: 'board', members: 'mem_leo' } },
    });
    expect((await db.doc('proposedEvents/pe2').get()).get('writeState')).toBe('done');

    expect(cal['fam']?.[0]?.description).toBe('');

    // Any other synced event takes notes only: the title and times in the proposal are ignored.
    cal['fam'].push({ id: 'evG', summary: 'Swim', location: 'Y pool' });
    await db.doc('events/fam_evG').set({ calendarId: 'fam', eventId: 'evG', source: 'kida' });
    await db.doc('proposedEvents/pe3').set({ ...edit, editOf: 'fam_evG', description: 'Goggles' });
    expect(await writeProposedEvent(calendar, db, 'pe3')).toBe('evG');
    expect(cal['fam'][1]).toEqual({
      id: 'evG',
      summary: 'Swim',
      location: 'Y pool',
      description: 'Goggles',
    });
    expect((await db.doc('proposedEvents/pe3').get()).get('writeState')).toBe('done');
  });

  it('applies an approved event with the adult edits, marks the row and logs it once', async () => {
    await item('imq_ev', 'event', {
      calendar: 'countdowns',
      title: 'Recital',
      start: '2026-12-05',
      end: '2026-12-06',
      allDay: true,
      members: [],
    });
    await db.doc('importQueue/imq_ev').update({ 'decision.edited': { title: 'Piano recital' } });
    const ref = await applyDecision(apis, db, 'S', 'imq_ev', 'evt-1');
    expect(ref).toMatch(/^event:cd\/ev\d+$/);
    expect(cal['cd']?.[0]?.summary).toBe('Piano recital');
    expect(cell('ImportQueue', 'imq_ev', 'status')).toBe('approved');
    expect(cell('ImportQueue', 'imq_ev', 'decided_by')).toBe('alex@example.com');
    expect(cell('ImportQueue', 'imq_ev', 'result_ref')).toBe(ref);
    expect(cell('KIDA_Log', 'adult_imq_ev', 'actor')).toBe('adult');
    // Applied: a second event for the doc (a sync rewrite) does nothing.
    expect(await applyDecision(apis, db, 'S', 'imq_ev', 'evt-2')).toBe('skipped');
    expect(rows('KIDA_Log').filter((r) => r[0] === 'adult_imq_ev')).toHaveLength(1);
  });

  it('lets only the claiming event apply', async () => {
    await item('imq_claim', 'other', {}, { applyClaim: 'evt-a' });
    expect(await applyDecision(apis, db, 'S', 'imq_claim', 'evt-b')).toBe('skipped');
    expect(await applyDecision(apis, db, 'S', 'imq_claim', 'evt-a')).toBe('approved');
  });

  it('patches a person event, keeping its other private properties', async () => {
    (cal['fam'] ??= []).push({
      id: 'human1',
      summary: 'Soccer',
      start: { dateTime: '2026-11-21T09:00:00-06:00' },
      extendedProperties: { private: { source: 'phone' } },
    });
    await item(
      'imq_chg',
      'event_change',
      { location: 'North field', members: ['mem_leo'] },
      { targetRef: 'event:fam/human1' },
    );
    await applyDecision(apis, db, 'S', 'imq_chg', 'e');
    const ev = cal['fam']?.find((e) => e.id === 'human1');
    expect(ev).toMatchObject({ summary: 'Soccer', location: 'North field' });
    expect(ev?.extendedProperties?.private).toEqual({ source: 'phone', members: 'mem_leo' });
  });

  it('adds a grocery item once with its aisle tag', async () => {
    await item('imq_li', 'list_item', { list: 'Grocery', title: 'Oat milk', aisle: 'dairy' });
    expect(await applyDecision(apis, db, 'S', 'imq_li', 'e')).toBe('task:tl_g/t1');
    expect(tasks).toEqual([{ id: 't1', title: 'Oat milk', notes: 'aisle:dairy' }]);
  });

  it('upserts a meal and reassigns a chore; a missing chore fails for good', async () => {
    await item('imq_meal', 'meal', {
      meal_id: '2026-11-20_dinner',
      date: '2026-11-20',
      slot: 'dinner',
      title: 'Tacos',
    });
    expect(await applyDecision(apis, db, 'S', 'imq_meal', 'e')).toBe('MealPlan:2026-11-20_dinner');
    expect(cell('MealPlan', '2026-11-20_dinner', 'origin')).toBe('person');

    const head = sheetHeaders('Chores');
    const chore: Record<string, string> = {
      chore_id: 'chr_1',
      title: 'Feed cat',
      assignee: 'mem_mia',
      start_date: '2026-11-01',
      stars: '1',
      active: 'TRUE',
      origin: 'person',
    };
    rows('Chores').push(head.map((h) => chore[h] ?? ''));
    await item('imq_new', 'chore', {
      chore_id: 'chr_2',
      title: 'Dishes',
      assignee: 'mem_alex,mem_jordan',
      start_date: '2026-11-01',
      recurrence: 'FREQ=DAILY',
      active: true,
    });
    await applyDecision(apis, db, 'S', 'imq_new', 'e');
    expect(cell('Chores', 'chr_2', 'assignee')).toBe('mem_alex,mem_jordan');
    expect(cell('Chores', 'chr_2', 'origin')).toBe('person');

    await item('imq_re', 'chore_reassign', { chore_id: 'chr_1', assignee: 'mem_leo' });
    await applyDecision(apis, db, 'S', 'imq_re', 'e');
    expect(cell('Chores', 'chr_1', 'assignee')).toBe('mem_leo');
    expect(cell('Chores', 'chr_1', 'title')).toBe('Feed cat');

    await item('imq_bad', 'chore_reassign', { chore_id: 'chr_nope', assignee: 'mem_leo' });
    await expect(applyDecision(apis, db, 'S', 'imq_bad', 'e')).rejects.toMatchObject({
      status: 400,
    });
  });

  it('rejects without touching Google beyond the sheet', async () => {
    const before = inserts;
    await item('imq_rej', 'event', {
      title: 'Spam',
      start: '2026-11-22',
      end: '2026-11-23',
      allDay: true,
    });
    await db.doc('importQueue/imq_rej').update({ 'decision.action': 'reject' });
    expect(await applyDecision(apis, db, 'S', 'imq_rej', 'e')).toBe('rejected');
    expect(inserts).toBe(before);
    expect(cell('ImportQueue', 'imq_rej', 'status')).toBe('rejected');
    expect(cell('KIDA_Log', 'adult_imq_rej', 'action')).toBe('reject');
  });
});
