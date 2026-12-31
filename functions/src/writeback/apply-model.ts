// Pure part of proposal apply (T-15, docs/architecture.md §3.2): board proposals and approved
// ImportQueue payloads → the Google writes they become. No I/O here; unit-tested directly.
import type { calendar_v3 } from '@googleapis/calendar';
import {
  parseSheetRow,
  SHEET_TABS,
  toSnake,
  type EventChange,
  type EventPayload,
  type ImportQueueDoc,
  type SheetTab,
} from '@daylight/shared';
import { HOME_TIME_ZONE } from '@daylight/shared/time';
import type { Row } from '../google/sheets.ts';

const time = (t: string, allDay: boolean): calendar_v3.Schema$EventDateTime =>
  allDay ? { date: t.slice(0, 10) } : { dateTime: t, timeZone: HOME_TIME_ZONE };

/** Google's reminders for one popup reminder; null → none (and not the calendar's defaults). */
const reminders = (minutes: number | null): calendar_v3.Schema$Event['reminders'] => ({
  useDefault: false,
  overrides: minutes === null ? [] : [{ method: 'popup', minutes }],
});

/**
 * The Calendar event for a proposal. `proposalId` (private) is how a retry finds the event
 * it already made. All-day `end` is exclusive, as in Google. No `kidaId`: once an adult
 * approves it, the event is person-owned and KIDA leaves it alone.
 */
export function eventBody(
  p: EventPayload,
  proposalId: string,
  source: string,
): calendar_v3.Schema$Event {
  return {
    summary: p.title,
    start: time(p.start, p.allDay),
    end: time(p.end, p.allDay),
    ...(p.location ? { location: p.location } : {}),
    ...(p.description ? { description: p.description } : {}),
    ...(p.reminderMinutes != null ? { reminders: reminders(p.reminderMinutes) } : {}),
    extendedProperties: {
      private: {
        proposalId,
        source,
        members: p.members.join(','),
        ...(p.countdown ? { countdown: '1' } : {}),
      },
    },
  };
}

/** `calendar` names a Settings calendar (`family`, `countdowns`, …) or is a raw id; blank = Family. */
export function calendarFor(name: string | undefined, ids: Record<string, string | undefined>) {
  const key = name?.trim() || 'family';
  const id = ids[key] ?? (key.includes('@') ? key : undefined);
  if (!id || key === 'meals') throw permanent(`No writable calendar "${key}"`); // Meals is Functions-only
  return id;
}

export function eventPatch(change: EventChange, allDay: boolean): calendar_v3.Schema$Event {
  const day = change.allDay ?? allDay;
  const patch: calendar_v3.Schema$Event = {};
  if (change.title !== undefined) patch.summary = change.title;
  if (change.location !== undefined) patch.location = change.location;
  if (change.description !== undefined) patch.description = change.description;
  if (change.start !== undefined) patch.start = time(change.start, day);
  if (change.end !== undefined) patch.end = time(change.end, day);
  if (change.reminderMinutes !== undefined) patch.reminders = reminders(change.reminderMinutes);
  if (change.members !== undefined)
    patch.extendedProperties = { private: { members: change.members.join(',') } };
  return patch;
}

export function parseTarget(ref: string | undefined): { calendarId: string; eventId: string } {
  const m = /^event:(.+)\/([^/]+)$/.exec(ref ?? '');
  if (!m?.[1] || !m[2]) throw permanent(`Bad target_ref "${ref ?? ''}"`);
  return { calendarId: m[1], eventId: m[2] };
}

/** Which tab a row-shaped `kind` writes, and whether the row must already exist. */
export const ROW_KINDS = {
  recipe: { tab: 'Recipes', mustExist: false },
  meal: { tab: 'MealPlan', mustExist: false },
  chore: { tab: 'Chores', mustExist: false },
  chore_reassign: { tab: 'Chores', mustExist: true },
} as const satisfies Record<string, { tab: SheetTab; mustExist: boolean }>;

/** Sheets cells: strings as is, booleans as TRUE/FALSE, arrays of ids comma-joined, the rest JSON. */
function cell(v: unknown): string {
  if (typeof v === 'string') return v;
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  if (typeof v === 'number') return String(v);
  if (Array.isArray(v) && v.every((x) => typeof x === 'string')) return v.join(',');
  return v === null || v === undefined ? '' : JSON.stringify(v);
}

/**
 * The cells to write for a row-shaped payload (keys in snake or camel case). New rows are
 * validated whole; a `chore_reassign` patch is validated after merging onto the current row.
 */
export function rowCells(payload: Record<string, unknown>): Row {
  return Object.fromEntries(
    Object.entries(payload).map(([k, v]) => [k.includes('_') ? k : toSnake(k), cell(v)]),
  );
}

export function checkRow(tab: SheetTab, row: Row) {
  try {
    parseSheetRow(tab, row);
  } catch (e) {
    throw permanent(`Invalid ${tab} row: ${(e as Error).message.slice(0, 300)}`);
  }
  const id = row[toSnake(SHEET_TABS[tab].idField)];
  if (!id) throw permanent(`${tab} row has no id`);
  return id;
}

/** What an adult approved: KIDA's payload with the adult's edits on top. */
export const approvedPayload = (doc: Pick<ImportQueueDoc, 'extracted' | 'decision'>) => ({
  ...doc.extracted,
  ...(doc.decision?.edited ?? {}),
});

/** A bad payload can't be fixed by retrying; `isPermanent` treats status 400 as final. */
export function permanent(message: string): Error {
  return Object.assign(new Error(message), { status: 400 });
}
