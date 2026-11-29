// T-32: checks KIDA's first dry run in Muse. Reads Google with the family token (as the
// bootstrap scripts do) and fails if any job didn't run or KIDA wrote anything except
// KIDA_Log rows with outcome=dry_run. See kida/SETUP.md.
//
// Usage: node scripts/check-kida-dry-run.ts --project <project-id> --since <ISO time>
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { readTabs } from '../functions/src/google/sheets.ts';
import { localGoogle } from './google-local.ts';
import { checkDryRun, KIDA_JOBS, OWNED_TABS } from './kida-check-plan.ts';

const { values: args } = parseArgs({
  options: { project: { type: 'string' }, since: { type: 'string' } },
});
if (!args.project || !args.since || Number.isNaN(Date.parse(args.since))) {
  console.error('Usage: node scripts/check-kida-dry-run.ts --project <id> --since <ISO time>');
  process.exit(1);
}
const since = new Date(args.since).toISOString();
const env = readFileSync(new URL(`../functions/.env.${args.project}`, import.meta.url), 'utf8');
const spreadsheetId = /^DAYLIGHT_SHEET_ID=(.+)$/m.exec(env)?.[1]?.trim();
if (!spreadsheetId) throw new Error('No DAYLIGHT_SHEET_ID; run bootstrap-sheet.ts first.');
const g = localGoogle(args.project);

const tabs = await readTabs(g.sheets, spreadsheetId, [
  'Settings',
  'KIDA_Log',
  'ImportQueue',
  ...OWNED_TABS,
]);
const rows = (t: string) => tabs[t]?.rows ?? [];
const settings = rows('Settings');
const setting = (k: string) => settings.find((r) => r['key'] === k)?.['value']?.trim();

// Calendars KIDA may write: anything changed since `since` with a kidaId is a dry-run breach.
const kidaEvents: string[] = [];
for (const key of ['calendar_id_family', 'calendar_id_countdowns', 'calendar_id_ics_mirror']) {
  const calendarId = setting(key);
  if (!calendarId) continue;
  let pageToken: string | undefined;
  do {
    const { data } = await g.calendar.events.list({
      calendarId,
      updatedMin: since,
      showDeleted: true,
      maxResults: 2500,
      pageToken,
    });
    for (const e of data.items ?? [])
      if (e.extendedProperties?.private?.['kidaId']) kidaEvents.push(`${key}/${e.id ?? ''}`);
    pageToken = data.nextPageToken ?? undefined;
  } while (pageToken);
}

const kidaTasks: string[] = [];
for (const list of (await g.tasks.tasklists.list({ maxResults: 100 })).data.items ?? []) {
  if (!list.id) continue;
  const { data } = await g.tasks.tasks.list({
    tasklist: list.id,
    updatedMin: since,
    showCompleted: true,
    showHidden: true,
    showDeleted: true,
    maxResults: 100,
  });
  for (const t of data.items ?? [])
    if (/(^|\s)kida:[0-9a-f]{8}(\s|$)/i.test(t.notes ?? ''))
      kidaTasks.push(`${list.title ?? list.id}/${t.title ?? t.id}`);
}

const sentRes = await g.gmail.users.messages.list({
  userId: 'me',
  q: `in:sent after:${Math.floor(Date.parse(since) / 1000)}`,
  maxResults: 100,
});

const report = checkDryRun({
  since,
  settings,
  log: rows('KIDA_Log'),
  importQueue: rows('ImportQueue'),
  owned: Object.fromEntries(OWNED_TABS.map((t) => [t, rows(t)])),
  kidaEvents,
  kidaTasks,
  sent: sentRes.data.messages?.length ?? 0,
});

console.log(`KIDA_Log rows from KIDA since ${since}: ${report.rows}`);
for (const job of KIDA_JOBS) console.log(`  run:${job.padEnd(16)} ${report.ran[job] ?? 0}`);
const acts = Object.entries(report.actions);
if (acts.length) {
  console.log('Would have done:');
  for (const [action, n] of acts) console.log(`  ${action.padEnd(20)} ${n}`);
}
if (report.problems.length) {
  console.log('\nProblems:');
  for (const p of report.problems) console.log(`  - ${p}`);
  process.exit(1);
}
console.log('\nDry run clean: every job ran and KIDA wrote only KIDA_Log dry_run rows.');
