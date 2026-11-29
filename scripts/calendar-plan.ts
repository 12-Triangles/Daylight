// Pure planning for bootstrap-calendars.ts (docs/data-model.md §2).
// Calendars are found by exact name in the family account's calendar list, so re-runs
// reuse them; a calendar a person renamed gets recreated, which is visible and harmless.

/** Settings key → calendar name. */
export const DAYLIGHT_CALENDARS = {
  calendar_id_family: 'Daylight · Family',
  calendar_id_meals: 'Daylight · Meals',
  calendar_id_countdowns: 'Daylight · Countdowns',
  calendar_id_ics_mirror: 'Daylight · School & Teams',
} as const;
export type CalendarKey = keyof typeof DAYLIGHT_CALENDARS;

export const US_HOLIDAYS = 'en.usa#holiday@group.v.calendar.google.com';

export interface ListedCalendar {
  id?: string | null;
  summary?: string | null;
  accessRole?: string | null;
}

/** Which Daylight calendars exist (key → id) and which still need creating. */
export function planCalendars(list: ListedCalendar[]) {
  const found: Partial<Record<CalendarKey, string>> = {};
  const create: CalendarKey[] = [];
  for (const [key, name] of Object.entries(DAYLIGHT_CALENDARS) as [CalendarKey, string][]) {
    // Only calendars the family account owns; a same-named calendar shared in by someone else doesn't count.
    const hits = list.filter((c) => c.summary === name && c.accessRole === 'owner' && c.id);
    if (hits.length > 1) throw new Error(`Two calendars named "${name}". Delete one and re-run.`);
    if (hits[0]?.id) found[key] = hits[0].id;
    else create.push(key);
  }
  return { found, create, holidays: list.some((c) => c.id === US_HOLIDAYS) };
}
