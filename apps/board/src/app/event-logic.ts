// Pure logic for Calendar add/edit (T-22b): the event form, its proposedEvents doc, pending
// proposals shown before sync catches up, and countdown badges.
import type { EventWeather, ProposedEventDoc } from '@daylight/shared';
import { zonedToUtc } from '@daylight/shared/time';
import { addDays, dayStartMs, localDate, type Event } from './home-logic';
import { dtf } from './format';

/** A calendar event as the Calendar screen holds it, plus what the event sheet shows. */
export type CalEvent = Event & {
  id: string;
  location?: string;
  /** Notes: Google's `description`, as plain text. */
  description?: string;
  source?: string;
  recurringEventId?: string;
  kidaId?: string;
  weather?: EventWeather;
  /** A popup reminder this many minutes before start (timed events). */
  reminderMinutes?: number;
  /** Set while a board add or edit hasn't reached Google yet. */
  pending?: 'pending' | 'error';
};

export type Proposal = Pick<
  ProposedEventDoc,
  | 'title'
  | 'start'
  | 'end'
  | 'allDay'
  | 'memberIds'
  | 'location'
  | 'description'
  | 'reminderMinutes'
  | 'writeState'
  | 'editOf'
> & { id: string };

export interface Form {
  targetCalendarId?: string;
  repeat?: 'daily' | 'weekly';
  title: string;
  date: string;
  allDay: boolean;
  /** "HH:MM" in the home time zone; an end at or before the start ends the next day. */
  start: string;
  end: string;
  memberIds: string[];
  location: string;
  description: string;
  /** Minutes before start; null = no reminder. Timed events only. */
  reminderMinutes: number | null;
}

const hm = (ms: number, tz: string): string =>
  dtf({
    timeZone: tz,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(ms);

/** A new event on `date`, an hour long from `start` (default 9:00). */
export function newForm(date: string, start = '09:00'): Form {
  const [h = 9, m = 0] = start.split(':').map(Number);
  const end = `${String(Math.min(h + 1, 23)).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  return {
    title: '',
    date,
    allDay: false,
    start,
    end,
    memberIds: [],
    location: '',
    description: '',
    reminderMinutes: null,
  };
}

export function formFrom(e: CalEvent, tz: string): Form {
  return {
    title: e.title,
    date: e.allDay ? e.start.slice(0, 10) : localDate(e.startMs, tz),
    allDay: e.allDay,
    start: e.allDay ? '09:00' : hm(e.startMs, tz),
    end: e.allDay ? '10:00' : hm(e.endMs, tz),
    memberIds: [...e.memberIds],
    location: e.location ?? '',
    description: e.description ?? '',
    reminderMinutes: e.reminderMinutes ?? null,
  };
}

/** The `proposedEvents` doc for a form (rules: firestore.rules `proposedEvents`). */
export function proposalDoc(
  f: Form,
  tz: string,
  editOf?: string,
): Omit<ProposedEventDoc, 'eventId'> {
  const iso = (date: string, t: string) => zonedToUtc(`${date}T${t}`, tz).toISOString();
  const location = f.location.trim();
  const description = f.description.trim();
  return {
    title: f.title.trim(),
    allDay: f.allDay,
    // All-day end is exclusive, as in Google.
    start: f.allDay ? f.date : iso(f.date, f.start),
    end: f.allDay ? addDays(f.date, 1) : iso(f.end > f.start ? f.date : addDays(f.date, 1), f.end),
    memberIds: f.memberIds,
    ...(location ? { location } : {}),
    ...(description ? { description } : {}),
    // Timed only, and always sent (null clears it). All-day events leave Google's alone.
    ...(f.allDay ? {} : { reminderMinutes: f.reminderMinutes }),
    createdBy: 'board-pin', // writeProposal swaps in the phone's email when a phone sends it
    writeState: 'pending',
    ...(editOf
      ? { editOf }
      : {
          ...(f.targetCalendarId ? { targetCalendarId: f.targetCalendarId } : {}),
          ...(f.repeat ? { repeat: f.repeat } : {}),
        }),
  };
}

/**
 * Lays unsynced proposals over the synced events: an add shows as its own event, an edit
 * replaces the event it targets. `pending`/`error` proposals only: once Functions marks one
 * done, the synced event takes over.
 * shortcut: between Functions writing Google and the next calendar sync the old version shows
 * for a moment; keep done proposals until the event's sync stamp moves if that's noticeable.
 */
export function withProposals(events: CalEvent[], proposals: Proposal[], tz: string): CalEvent[] {
  const live = proposals.filter((p) => p.writeState !== 'done');
  const edits = new Map(live.filter((p) => p.editOf).map((p) => [p.editOf, p]));
  const asEvent = (p: Proposal, base: Partial<CalEvent>): CalEvent => ({
    calendarId: 'pending',
    eventId: p.id,
    id: `pending_${p.id}`,
    countdown: false,
    source: 'board',
    ...base,
    title: p.title,
    allDay: p.allDay,
    start: p.start,
    end: p.end,
    startMs: p.allDay ? dayStartMs(p.start, tz) : Date.parse(p.start),
    endMs: p.allDay ? dayStartMs(p.end, tz) : Date.parse(p.end),
    memberIds: p.memberIds,
    ...(p.location ? { location: p.location } : { location: undefined }),
    ...(p.description ? { description: p.description } : { description: undefined }),
    ...(p.reminderMinutes != null
      ? { reminderMinutes: p.reminderMinutes }
      : { reminderMinutes: undefined }),
    pending: p.writeState === 'error' ? 'error' : 'pending',
  });
  return [
    ...events.map((e) => {
      const p = edits.get(e.id);
      return p ? asEvent(p, e) : e;
    }),
    ...live.filter((p) => !p.editOf).map((p) => asEvent(p, {})),
  ];
}

/** The reminder choices the event form offers as one tap (DESIGN.md Event sheet). */
export const REMINDER_PRESETS = [
  { label: 'None', minutes: null },
  { label: '10 min', minutes: 10 },
  { label: '30 min', minutes: 30 },
  { label: '1 hr', minutes: 60 },
  { label: '1 day', minutes: 1440 },
] as const;
/** Google Calendar's cap: 4 weeks. */
const REMINDER_MAX = 40320;

/**
 * One tap of the custom reminder stepper: 5 min up to an hour, 30 min up to a day, then
 * whole days, between 5 min and 4 weeks.
 */
export function stepReminder(minutes: number, dir: 1 | -1): number {
  const edge = dir > 0 ? minutes : minutes - 1; // the step size of the band being entered
  const step = edge < 60 ? 5 : edge < 1440 ? 30 : 1440;
  return Math.min(REMINDER_MAX, Math.max(5, minutes + dir * step));
}

/** "At start", "45 min before", "1 hr 30 min before", "2 days before"; `short` drops " before". */
export function reminderLabel(minutes: number, short = false): string {
  if (minutes === 0) return 'At start';
  const d = Math.floor(minutes / 1440);
  const h = Math.floor((minutes % 1440) / 60);
  const m = minutes % 60;
  const parts = [d && `${d} day${d > 1 ? 's' : ''}`, h && `${h} hr`, m && `${m} min`];
  return parts.filter(Boolean).join(' ') + (short ? '' : ' before');
}

/** Counts down to events marked `countdown` or on the Countdowns calendar. */
export const isCountdown = (e: CalEvent, countdownsCalendar: string | undefined): boolean =>
  e.countdown || (!!countdownsCalendar && e.calendarId === countdownsCalendar);

/** "Today", "Tomorrow", "In 10 days"; null once it's past. */
export function countdownText(e: CalEvent, today: string): string | null {
  const days = Math.round((Date.parse(e.start.slice(0, 10)) - Date.parse(today)) / 86_400_000);
  if (days < 0) return null;
  return days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : `In ${days} days`;
}

/** "52° / 38° · 40% rain" for the event sheet and Schedule rows. */
export function weatherText(w: EventWeather): string {
  const rain = w.precipPct >= 20 ? ` · ${Math.round(w.precipPct)}% rain` : '';
  return `${Math.round(w.tempHighF)}° / ${Math.round(w.tempLowF)}°${rain}`;
}

const longDay = (date: string): string =>
  dtf({
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${date}T12:00:00Z`));

/** "Thursday, November 19 · 4:30 PM – 5:30 PM", "Saturday, November 21 · All day", or a range. */
export function whenText(
  e: Pick<CalEvent, 'allDay' | 'start' | 'end' | 'startMs' | 'endMs'>,
  tz: string,
): string {
  if (e.allDay) {
    const last = addDays(e.end.slice(0, 10), -1);
    const first = e.start.slice(0, 10);
    return last > first ? `${longDay(first)} – ${longDay(last)}` : `${longDay(first)} · All day`;
  }
  const t = (ms: number) => dtf({ hour: 'numeric', minute: '2-digit', timeZone: tz }).format(ms);
  const day = dtf({
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    timeZone: tz,
  }).format(e.startMs);
  return `${day} · ${t(e.startMs)} – ${t(e.endMs)}`;
}
