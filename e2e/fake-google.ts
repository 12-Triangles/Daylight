// T-40: an in-memory Google account (Calendar, Sheets "Daylight DB", Tasks) holding a synthetic
// family, so the scenarios can run the real Functions code — the sync jobs and the write-back
// and apply handlers — end to end on the emulators. The emulator's own triggers stay idle
// (no DAYLIGHT_SHEET_ID), so each scenario calls the Functions code itself, as the triggers and
// schedules would in production. KIDA runs in Muse, outside this repo; `kida*` helpers write
// to Google exactly as kida/KIDA.md tells it to.
import type { calendar_v3 } from '@googleapis/calendar';
import type { sheets_v4 } from '@googleapis/sheets';
import type { tasks_v1 } from '@googleapis/tasks';
import { idempotencyKey, sheetHeaders, toUtcIso, type SheetTab } from '@daylight/shared';

export const SHEET = 'sheet_e2e';
export const FAMILY_CAL = 'cal_family';
export const GROCERY = 'tl_grocery';

type Row = Record<string, string>;

export class FakeGoogle {
  readonly events: Record<string, calendar_v3.Schema$Event[]> = { [FAMILY_CAL]: [] };
  readonly grid: Partial<Record<SheetTab, string[][]>> = {};
  readonly lists: tasks_v1.Schema$TaskList[] = [{ id: GROCERY, title: 'Grocery' }];
  readonly tasksByList: Record<string, tasks_v1.Schema$Task[]> = { [GROCERY]: [] };
  private n = 0;

  private next(prefix: string): string {
    return `${prefix}${++this.n}`;
  }

  // --- Sheets ---------------------------------------------------------------------------
  rows(tab: SheetTab): string[][] {
    return (this.grid[tab] ??= [sheetHeaders(tab)]);
  }

  addRow(tab: SheetTab, row: Row): void {
    this.rows(tab).push(sheetHeaders(tab).map((h) => row[h] ?? ''));
  }

  /** The tab as header-keyed rows. */
  table(tab: SheetTab): Row[] {
    const [head = [], ...body] = this.rows(tab);
    return body.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
  }

  readonly sheets = (() => {
    const tab = (range: string) => range.replace(/'/g, '').split('!')[0] as SheetTab;
    return {
      spreadsheets: {
        values: {
          batchGet: async ({ ranges }: { ranges: string[] }) => ({
            data: { valueRanges: ranges.map((r) => ({ values: this.rows(tab(r)) })) },
          }),
          get: async ({ range }: { range: string }) => ({
            data: {
              values: range.includes('!1:1')
                ? this.rows(tab(range)).slice(0, 1)
                : this.rows(tab(range)),
            },
          }),
          append: async ({
            range,
            requestBody,
          }: {
            range: string;
            requestBody: { values: string[][] };
          }) => {
            this.rows(tab(range)).push(...requestBody.values);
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
            this.rows(tab(range))[n - 1] = requestBody.values[0] ?? [];
            return { data: {} };
          },
        },
      },
    } as unknown as sheets_v4.Sheets;
  })();

  // --- Calendar -------------------------------------------------------------------------
  // shortcut: list ignores time bounds and sync tokens and always returns the whole calendar,
  // which the sync treats as a set of changes; enough for scenarios that only add and patch.
  readonly calendar = {
    events: {
      list: async ({
        calendarId,
        privateExtendedProperty,
      }: calendar_v3.Params$Resource$Events$List) => {
        let items = this.events[calendarId ?? ''] ?? [];
        const [k, v] = String(privateExtendedProperty?.[0] ?? '').split('=');
        if (k) items = items.filter((e) => e.extendedProperties?.private?.[k] === v);
        return { data: { items, nextSyncToken: 'tok' } };
      },
      insert: async ({ calendarId, requestBody }: calendar_v3.Params$Resource$Events$Insert) => {
        const ev = { ...requestBody, id: this.next('ev'), status: 'confirmed' };
        (this.events[calendarId ?? ''] ??= []).push(ev);
        return { data: ev };
      },
      get: async ({ calendarId, eventId }: { calendarId: string; eventId: string }) => ({
        data: this.event(calendarId, eventId) ?? {},
      }),
      patch: async ({
        calendarId,
        eventId,
        requestBody,
      }: calendar_v3.Params$Resource$Events$Patch) => {
        const ev = this.event(calendarId ?? '', eventId ?? '');
        if (!ev) throw Object.assign(new Error('Not Found'), { status: 404 });
        Object.assign(ev, requestBody);
        return { data: ev };
      },
    },
  } as unknown as calendar_v3.Calendar;

  event(calendarId: string, eventId: string): calendar_v3.Schema$Event | undefined {
    return this.events[calendarId]?.find((e) => e.id === eventId);
  }

  // --- Tasks ----------------------------------------------------------------------------
  readonly tasks = {
    tasklists: { list: async () => ({ data: { items: this.lists } }) },
    tasks: {
      list: async ({ tasklist }: { tasklist: string }) => ({
        data: { items: this.tasksByList[tasklist] ?? [] },
      }),
      insert: async ({
        tasklist,
        requestBody,
      }: {
        tasklist: string;
        requestBody: tasks_v1.Schema$Task;
      }) => {
        const list = (this.tasksByList[tasklist] ??= []);
        const t = {
          ...requestBody,
          id: this.next('task'),
          updated: new Date().toISOString(),
          position: String(list.length).padStart(8, '0'),
        };
        list.push(t);
        return { data: t };
      },
      patch: async ({
        tasklist,
        task,
        requestBody,
      }: {
        tasklist: string;
        task: string;
        requestBody: tasks_v1.Schema$Task;
      }) => {
        const t = this.tasksByList[tasklist]?.find((x) => x.id === task);
        Object.assign(t ?? {}, requestBody, { updated: new Date().toISOString() });
        return { data: t };
      },
    },
  } as unknown as tasks_v1.Tasks;

  // --- What a person or KIDA does in Google ---------------------------------------------
  /** A person adds an event in Google Calendar (no kidaId: KIDA must never touch it). */
  personEvent(title: string, startLocal: string, endLocal: string, members: string[]): string {
    const ev = {
      id: this.next('ev'),
      status: 'confirmed',
      summary: title,
      start: { dateTime: toUtcIso(startLocal, TZ) },
      end: { dateTime: toUtcIso(endLocal, TZ) },
      extendedProperties: { private: { members: members.join(',') } },
    };
    this.events[FAMILY_CAL]?.push(ev);
    return ev.id;
  }

  /** KIDA's high-confidence import (KIDA.md "Write it"): an event on Daylight · Family with
   *  kidaId, source, members and thread, plus its KIDA_Log row. */
  async kidaEvent(
    source: string,
    thread: string,
    title: string,
    startLocal: string,
    endLocal: string,
    members: string[],
  ): Promise<string> {
    const start = toUtcIso(startLocal, TZ);
    const kidaId = await idempotencyKey(source, title, start);
    const ev = {
      id: this.next('ev'),
      status: 'confirmed',
      summary: title,
      start: { dateTime: start },
      end: { dateTime: toUtcIso(endLocal, TZ) },
      extendedProperties: { private: { kidaId, source, members: members.join(','), thread } },
    };
    this.events[FAMILY_CAL]?.push(ev);
    this.addRow('KIDA_Log', {
      log_id: this.next('log_'),
      ts: new Date().toISOString(),
      action: 'create_event',
      target: `event:${FAMILY_CAL}/${ev.id}`,
      after: title,
      source,
      idempotency_key: kidaId,
      outcome: 'written',
      actor: 'kida',
    });
    return ev.id;
  }

  /** KIDA rule 3: it wants to change a person's event, so it files a proposal instead. */
  kidaProposeChange(
    itemId: string,
    eventId: string,
    change: Record<string, unknown>,
    snippet: string,
  ): void {
    this.addRow('ImportQueue', {
      item_id: itemId,
      created_at: new Date().toISOString(),
      kind: 'event_change',
      source: 'gmail:e2e-change',
      source_snippet: snippet,
      extracted_json: JSON.stringify(change),
      target_ref: `event:${FAMILY_CAL}/${eventId}`,
      confidence: '0.9',
      reason: 'human_owned',
      status: 'pending',
    });
  }
}

export const TZ = 'America/Chicago';

/** Local date in the home time zone, `n` days from now. */
export function day(n = 0): string {
  const d = new Date(Date.now() + n * 86_400_000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d);
}

/** A family's Google account as the bootstrap scripts and H-5 leave it, with two kids. */
export function familyGoogle(): FakeGoogle {
  const g = new FakeGoogle();
  const member = (member_id: string, name: string, color: string, is_kid: string, sort: string) =>
    g.addRow('Family', { member_id, name, color, is_kid, sort, active: 'TRUE' });
  member('mem_alex', 'Alex', 'sage', 'FALSE', '1');
  member('mem_jordan', 'Jordan', 'lilac', 'FALSE', '2');
  member('mem_mia', 'Mia', 'sky', 'TRUE', '3');
  member('mem_leo', 'Leo', 'rose', 'TRUE', '4');
  for (const [key, value] of [
    ['timezone', TZ],
    ['week_start', 'sun'],
    ['sleep_window', '00:00-00:00'], // empty: the night dim never covers a scenario
    ['idle_return_seconds', '120'],
    ['theme', 'light'],
    ['calendar_id_family', FAMILY_CAL],
    ['pin_set', 'TRUE'],
    ['adult_emails', 'alex@example.com, jordan@example.com'],
  ])
    g.addRow('Settings', { key: key ?? '', value: value ?? '' });
  g.addRow('Chores', {
    chore_id: 'chr_fish',
    title: 'Feed the fish',
    assignee: 'mem_mia',
    recurrence: 'FREQ=DAILY',
    start_date: '2026-01-01',
    part_of_day: 'any',
    stars: '3',
    icon: 'fish',
    active: 'TRUE',
    origin: 'person',
  });
  g.addRow('Rewards', {
    reward_id: 'rwd_dessert',
    title: 'Pick dessert',
    star_cost: '10',
    eligible_members: '',
    icon: 'gift',
    active: 'TRUE',
    origin: 'person',
  });
  // Mia has 8 stars: two short of dessert.
  g.addRow('Ledger', {
    entry_id: 'led_start',
    ts: `${day(-3)}T18:00:00-06:00`,
    member_id: 'mem_mia',
    delta: '8',
    reason: 'adjust',
    note: 'starting balance',
  });
  g.tasksByList[GROCERY]?.push({
    id: 'task_bread',
    title: 'Bread',
    status: 'needsAction',
    notes: 'aisle:bakery',
    position: '00000000',
    updated: new Date().toISOString(),
  });
  return g;
}
