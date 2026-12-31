// T-10: creates the Daylight calendars in the family account if missing, subscribes US
// holidays, and writes the calendar ids into the Settings tab (calendar_id_* keys).
// Idempotent: calendars saved in Settings are kept, others are found by name (scripts/calendar-plan.ts).
//
// Usage: node scripts/bootstrap-calendars.ts --project <project-id>
// Prereqs: bootstrap-sheet.ts has run (it writes DAYLIGHT_SHEET_ID to functions/.env.<project>).
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { HOME_TIME_ZONE } from '@daylight/shared/time';
import { readTabs, updateRowById } from '../functions/src/google/sheets.ts';
import { DAYLIGHT_CALENDARS, planCalendars, US_HOLIDAYS } from './calendar-plan.ts';
import { localGoogle } from './google-local.ts';

const { values: args } = parseArgs({ options: { project: { type: 'string' } } });
if (!args.project) {
  console.error('Usage: node scripts/bootstrap-calendars.ts --project <project-id>');
  process.exit(1);
}
const env = readFileSync(new URL(`../functions/.env.${args.project}`, import.meta.url), 'utf8');
const spreadsheetId = /^DAYLIGHT_SHEET_ID=(.+)$/m.exec(env)?.[1]?.trim();
if (!spreadsheetId) throw new Error('No DAYLIGHT_SHEET_ID; run bootstrap-sheet.ts first.');
const g = localGoogle(args.project);

const list =
  (await g.calendar.calendarList.list({ maxResults: 250, showHidden: true })).data.items ?? [];
const { Settings } = await readTabs(g.sheets, spreadsheetId, ['Settings']);
const saved = Object.fromEntries(
  (Settings?.rows ?? []).map((r) => [r['key'] ?? '', r['value'] ?? '']),
);
const { found, create, holidays } = planCalendars(list, saved);

const ids = { ...found };
for (const key of create) {
  const res = await g.calendar.calendars.insert({
    requestBody: { summary: DAYLIGHT_CALENDARS[key], timeZone: HOME_TIME_ZONE },
  });
  ids[key] = res.data.id ?? '';
  console.log(`Created ${DAYLIGHT_CALENDARS[key]}.`);
}
if (!holidays) {
  await g.calendar.calendarList.insert({ requestBody: { id: US_HOLIDAYS } });
  console.log('Subscribed to US holidays.');
}

// Settings rows are found by `key` (bootstrap-sheet seeded them), never by position.
for (const [key, id] of Object.entries(ids)) {
  const ok = await updateRowById(g.sheets, spreadsheetId, 'Settings', 'key', key, { value: id });
  if (!ok) throw new Error(`Settings has no ${key} row; re-run bootstrap-sheet.ts.`);
}
console.log(`Settings updated: ${Object.keys(ids).join(', ')}.`);
