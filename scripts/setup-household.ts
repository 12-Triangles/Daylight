import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { readTabs, updateRowById } from '../functions/src/google/sheets.ts';
import { localGoogle } from './google-local.ts';

const { values } = parseArgs({
  options: { project: { type: 'string' }, adult: { type: 'string' } },
});
const project = values.project ?? '';
const adult = values.adult?.toLowerCase() ?? '';
if (
  !/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(project) ||
  project.startsWith('demo-') ||
  !/^[^\s,@/]+@[^\s,@/]+\.[^\s,@/]+$/.test(adult)
)
  throw new Error('Supply --project and --adult for your own household.');

const env = readFileSync(new URL(`../functions/.env.${project}`, import.meta.url), 'utf8');
const sheet = /^DAYLIGHT_SHEET_ID=(.+)$/m.exec(env)?.[1]?.trim();
if (!sheet) throw new Error('Run bootstrap-sheet before setting up the household.');
const api = localGoogle(project);
const settings = (await readTabs(api.sheets, sheet, ['Settings']))['Settings']?.rows ?? [];
const current = settings.find((row) => row['key'] === 'adult_emails')?.['value'] ?? '';
const adults = new Set(
  current
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean),
);
adults.add(adult);
if (
  !(await updateRowById(api.sheets, sheet, 'Settings', 'key', 'adult_emails', {
    value: [...adults].join(','),
  }))
)
  throw new Error('Run bootstrap-sheet to add the adult_emails setting.');

const names = new Set<string>();
let pageToken: string | undefined;
do {
  const { data } = await api.tasks.tasklists.list({ pageToken });
  for (const item of data.items ?? []) if (item.title) names.add(item.title);
  pageToken = data.nextPageToken ?? undefined;
} while (pageToken);
for (const title of ['Grocery', 'Family To-Do'])
  if (!names.has(title))
    await api.tasks.tasklists.insert({ requestBody: { title } }, { retry: false });

// The Sheet remains authoritative. Seed its first allow-list mirror so sign-in is
// available as soon as Hosting is deployed, even before the first scheduled sync.
const token = execFileSync('gcloud', ['auth', 'print-access-token'], { encoding: 'utf8' }).trim();
const ref = `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents/adultEmails/${encodeURIComponent(adult)}`;
const response = await fetch(ref, {
  method: 'PATCH',
  headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
  body: JSON.stringify({ fields: {} }),
});
if (!response.ok)
  throw new Error(
    `Couldn’t initialize the adult allow-list mirror (HTTP ${response.status}). Verify the selected project's Firestore and CLI access, then rerun setup.`,
  );
