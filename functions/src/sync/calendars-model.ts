// Pure part of syncCalendars: which calendars to mirror, and Google events → `events/*` docs
// (docs/data-model.md §2, §5). No I/O here, so it's unit-tested directly.
import type { calendar_v3 } from '@googleapis/calendar';
import { zonedToUtc, HOME_TIME_ZONE } from '@daylight/shared/time';
import type { DocData } from './sheets-model.ts';

/** Same id scripts/calendar-plan.ts subscribes (T-10). */
export const US_HOLIDAYS = 'en.usa#holiday@group.v.calendar.google.com';
/** The mirrored window: today − 7 days … today + 60 days. */
export const PAST_DAYS = 7;
export const FUTURE_DAYS = 60;
/** A full resync this often rolls the window forward (incremental sync never adds new days). */
export const FULL_SYNC_MS = 24 * 3600e3;

/**
 * Google Calendar's web UI saves descriptions as light HTML (`<br>`, `<b>`, links); the board
 * shows plain text. Block breaks become newlines, tags go, the common entities decode.
 */
export function plainText(html: string): string {
  return html
    .replace(/<br\s*\/?>|<\/(p|div|li)>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&') // last, so "&amp;lt;" stays "&lt;"
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export type CalendarKind = 'family' | 'person' | 'meals' | 'countdowns' | 'icsMirror' | 'holidays';
export interface Cal {
  id: string;
  name: string;
  kind: CalendarKind;
  memberId?: string;
}
export interface Member {
  id: string;
  name: string;
  calendarId?: string;
}

const NAMES: Record<Exclude<CalendarKind, 'person' | 'holidays'>, string> = {
  family: 'Daylight · Family',
  meals: 'Daylight · Meals',
  countdowns: 'Daylight · Countdowns',
  icsMirror: 'Daylight · School & Teams',
};

/** The Daylight calendars from `settings/board.calendarIds`, US holidays, and any person calendar. */
export function calendarsToSync(
  calendarIds: Partial<Record<keyof typeof NAMES, string>>,
  members: Member[],
): Cal[] {
  const out: Cal[] = [];
  for (const kind of Object.keys(NAMES) as (keyof typeof NAMES)[]) {
    const id = calendarIds[kind];
    if (id) out.push({ id, name: NAMES[kind], kind });
  }
  out.push({ id: US_HOLIDAYS, name: 'US Holidays', kind: 'holidays' });
  // Personal calendars are optional (H-4: the family shares Daylight · Family today).
  for (const m of members)
    if (m.calendarId) out.push({ id: m.calendarId, name: m.name, kind: 'person', memberId: m.id });
  // One calendar listed twice (a person row pointing at Family) keeps its first role.
  return out.filter((c, i) => out.findIndex((o) => o.id === c.id) === i);
}

export function windowOf(now: Date): { timeMin: string; timeMax: string } {
  return {
    timeMin: new Date(now.getTime() - PAST_DAYS * 864e5).toISOString(),
    timeMax: new Date(now.getTime() + FUTURE_DAYS * 864e5).toISOString(),
  };
}

// All-day dates are home-time midnights, so a board range query by startMs/endMs works.
const ms = (t: calendar_v3.Schema$EventDateTime | undefined, tz: string): number =>
  t?.date ? zonedToUtc(`${t.date}T00:00:00`, tz).getTime() : Date.parse(t?.dateTime ?? '');

/**
 * One event doc, or undefined when the event should not be in Firestore (cancelled,
 * outside the window, unreadable). The caller deletes the doc in that case.
 */
export function eventDoc(
  ev: calendar_v3.Schema$Event,
  cal: Cal,
  memberIds: Set<string>,
  now: Date,
  tz: string = HOME_TIME_ZONE,
): DocData | undefined {
  if (!ev.id || ev.status === 'cancelled' || !ev.start || !ev.end) return undefined;
  const startMs = ms(ev.start, ev.start.timeZone ?? tz);
  const endMs = ms(ev.end, ev.end.timeZone ?? tz);
  if (Number.isNaN(startMs) || Number.isNaN(endMs)) return undefined;
  const { timeMin, timeMax } = windowOf(now);
  if (endMs <= Date.parse(timeMin) || startMs >= Date.parse(timeMax)) return undefined;

  const priv = ev.extendedProperties?.private ?? {};
  // Color rule (data-model §2): a person calendar → that member; else the `members` property.
  const members = cal.memberId
    ? [cal.memberId]
    : (priv['members'] ?? '')
        .split(',')
        .map((s) => s.trim())
        .filter((id) => memberIds.has(id));
  const allDay = Boolean(ev.start.date);
  const doc: DocData = {
    calendarId: cal.id,
    eventId: ev.id,
    title: (ev.summary ?? '').trim() || '(No title)',
    allDay,
    start: allDay ? ev.start.date : ev.start.dateTime,
    end: allDay ? ev.end.date : ev.end.dateTime,
    startMs,
    endMs,
    memberIds: [...new Set(members)],
    countdown: cal.kind === 'countdowns' || priv['countdown'] === '1',
    status: ev.status === 'tentative' ? 'tentative' : 'confirmed',
  };
  if (ev.recurringEventId) doc['recurringEventId'] = ev.recurringEventId;
  if (ev.location?.trim()) doc['location'] = ev.location.trim();
  const notes = plainText(ev.description ?? '');
  if (notes) doc['description'] = notes;
  if (priv['kidaId']) doc['kidaId'] = priv['kidaId'];
  if (priv['source']) doc['source'] = priv['source'];
  // Only an explicit popup reminder: `useDefault` would buzz phones for every event.
  const minutes = ev.reminders?.overrides?.find((r) => r.method === 'popup')?.minutes;
  if (!allDay && typeof minutes === 'number') {
    doc['reminderMinutes'] = minutes;
    doc['remindAtMs'] = startMs - minutes * 60_000;
  }
  return doc;
}
