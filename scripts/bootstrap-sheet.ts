// T-9: creates or tops up "Daylight DB" in the family account's Drive, then the Gmail
// import labels and filter. Idempotent: re-runs only add missing tabs, columns, Settings
// keys and labels (scripts/sheet-plan.ts); they never reorder, overwrite or delete data.
// Re-run after H-5 to (re)build the Gmail filter from the `import_senders` Setting.
//
// Usage: node scripts/bootstrap-sheet.ts --project <project-id> [--sheet <spreadsheet-id>]
// --sheet adopts a sheet you already have (docs/adopt.md); later runs remember it.
// Prereqs: H-3 done (family token in Secret Manager); gcloud signed in with access to it.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import type { sheets_v4 } from '@googleapis/sheets';
import { sheetHeaders } from '@daylight/shared';
import { appendRows, readTabs, updateRowById } from '../functions/src/google/sheets.ts';
import { localGoogle } from './google-local.ts';
import {
  columnRules,
  DRIVE_FOLDERS,
  folderQuery,
  missingSettings,
  planTabs,
  savedSheetId,
  senderQuery,
  SHEET_NAME,
  TABS,
} from './sheet-plan.ts';

const { values: args } = parseArgs({
  options: { project: { type: 'string' }, sheet: { type: 'string' } },
});
if (!args.project) {
  console.error('Usage: node scripts/bootstrap-sheet.ts --project <project-id> [--sheet <id>]');
  process.exit(1);
}
const project = args.project;
const g = localGoogle(project);

/** A, B, … Z, AA, AB … */
const colLetter = (i: number): string =>
  (i >= 26 ? colLetter(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + (i % 26));
const quote = (tab: string) => `'${tab.replace(/'/g, "''")}'`;

// 1. Use the household's own sheet when it's known: --sheet, else the id saved for this
// project. Its name doesn't matter. Searching by name first would miss a sheet called
// something else and create an empty one, and the next deploy would point the board at it.
const envFile = new URL(`../functions/.env.${project}`, import.meta.url);
const envText = existsSync(envFile) ? readFileSync(envFile, 'utf8') : '';
const savedId = savedSheetId(envText);
if (args.sheet && savedId && args.sheet !== savedId)
  throw new Error(
    `functions/.env.${project} already names a different sheet. Check which is right.`,
  );
let spreadsheetId = args.sheet ?? savedId;
if (!spreadsheetId) {
  const found = await g.drive.files.list({
    q: `name = '${SHEET_NAME}' and mimeType = 'application/vnd.google-apps.spreadsheet' and 'me' in owners and trashed = false`,
    fields: 'files(id)',
  });
  const ids = (found.data.files ?? []).map((f) => f.id ?? '');
  if (ids.length > 1)
    throw new Error(
      `Found ${ids.length} sheets named "${SHEET_NAME}": ${ids.join(', ')}. Trash the extras.`,
    );
  spreadsheetId = ids[0];
}
if (!spreadsheetId) {
  const created = await g.sheets.spreadsheets.create({
    requestBody: {
      properties: { title: SHEET_NAME, timeZone: 'America/Chicago' },
      sheets: TABS.map((title) => ({
        properties: { title, gridProperties: { frozenRowCount: 1 } },
      })),
    },
  });
  spreadsheetId = created.data.spreadsheetId ?? '';
  console.log(`Created "${SHEET_NAME}".`);
}

const meta = async () =>
  (await g.sheets.spreadsheets.get({ spreadsheetId, fields: 'sheets.properties' })).data.sheets ??
  [];

// 2. Add missing tabs, then append missing columns to every header row.
let props = (await meta()).map((s) => s.properties ?? {});
const titles = props.map((p) => p.title ?? '');
const heads = await g.sheets.spreadsheets.values.batchGet({
  spreadsheetId,
  ranges: TABS.filter((t) => titles.includes(t)).map((t) => `${quote(t)}!1:1`),
});
const existing: Partial<Record<string, string[]>> = {};
TABS.filter((t) => titles.includes(t)).forEach((t, i) => {
  existing[t] = (heads.data.valueRanges?.[i]?.values?.[0] ?? []).map((h) => String(h).trim());
});
const { addTabs, appendCols } = planTabs(existing, sheetHeaders);
if (addTabs.length) {
  await g.sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: {
      requests: addTabs.map((title) => ({
        addSheet: { properties: { title, gridProperties: { frozenRowCount: 1 } } },
      })),
    },
  });
  console.log(`Added tabs: ${addTabs.join(', ')}`);
  props = (await meta()).map((s) => s.properties ?? {});
}
for (const [tab, cols] of Object.entries(appendCols))
  console.log(`${tab}: adding columns ${cols.join(', ')}`);

// Existing tabs keep their column order; new columns go on the end.
const headerOf = (t: (typeof TABS)[number]) => {
  const have = existing[t];
  return have?.length ? [...have, ...(appendCols[t] ?? [])] : sheetHeaders(t);
};
const sheetId = (t: string) => props.find((p) => p.title === t)?.sheetId ?? -1;

// Grow any tab whose grid is narrower than its header (values.update can't write past it).
const grow = TABS.flatMap((t) => {
  const need =
    headerOf(t).length - (props.find((p) => p.title === t)?.gridProperties?.columnCount ?? 0);
  return need > 0
    ? [{ appendDimension: { sheetId: sheetId(t), dimension: 'COLUMNS', length: need } }]
    : [];
});
if (grow.length)
  await g.sheets.spreadsheets.batchUpdate({ spreadsheetId, requestBody: { requests: grow } });

await g.sheets.spreadsheets.values.batchUpdate({
  spreadsheetId,
  requestBody: {
    valueInputOption: 'RAW',
    data: TABS.map((t) => ({ range: `${quote(t)}!A1`, values: [headerOf(t)] })),
  },
});

// 3. By header name: enum dropdowns, checkboxes, a duplicate-id warning, text-format dates.
// Re-applying is safe; setDataValidation replaces the rule on that column.
const requests = TABS.flatMap((t) => {
  const header = headerOf(t);
  return columnRules(t).flatMap((r): sheets_v4.Schema$Request[] => {
    const c = header.indexOf(r.col);
    if (c < 0) return [];
    const L = colLetter(c);
    const range = {
      sheetId: sheetId(t),
      startRowIndex: 1,
      startColumnIndex: c,
      endColumnIndex: c + 1,
    };
    if (r.kind === 'text')
      return [
        {
          repeatCell: {
            range,
            cell: { userEnteredFormat: { numberFormat: { type: 'TEXT' } } },
            fields: 'userEnteredFormat.numberFormat',
          },
        },
      ];
    const rule =
      r.kind === 'enum'
        ? {
            condition: {
              type: 'ONE_OF_LIST',
              values: r.values.map((v) => ({ userEnteredValue: v })),
            },
            strict: true,
            showCustomUi: true,
          }
        : r.kind === 'bool'
          ? { condition: { type: 'BOOLEAN' }, strict: true }
          : r.kind === 'pattern'
            ? {
                condition: {
                  type: 'CUSTOM_FORMULA',
                  values: [{ userEnteredValue: `=REGEXMATCH(${L}2,"${r.regex}")` }],
                },
                strict: true,
                inputMessage: r.message,
              }
            : {
                condition: {
                  type: 'CUSTOM_FORMULA',
                  values: [{ userEnteredValue: `=COUNTIF($${L}:$${L},${L}2)=1` }],
                },
                strict: false, // warn, don't block: a person fixing a duplicate needs to type
                inputMessage: `${r.col} must be unique; Daylight finds rows by it.`,
              };
    return [{ setDataValidation: { range, rule } }];
  });
});
await g.sheets.spreadsheets.batchUpdate({ spreadsheetId, requestBody: { requests } });

// 4. Seed Settings keys that aren't there yet. Existing values are never touched.
const { Settings } = await readTabs(g.sheets, spreadsheetId, ['Settings']);
const seed = missingSettings((Settings?.rows ?? []).map((r) => r['key'] ?? ''));
await appendRows(g.sheets, spreadsheetId, 'Settings', seed);
if (seed.length) console.log(`Settings: added ${seed.map((r) => r.key).join(', ')}`);

// 4b. Drive folders (Inbox for KIDA's Drive import, Photos, Recipes): found by name under
// their parent, created if missing; their ids go into the drive_folder_* Settings.
const folderIds: Record<string, string> = {};
for (const f of DRIVE_FOLDERS) {
  // A folder id already in Settings is kept, like the sheet and calendars.
  const have = (Settings?.rows ?? []).find((r) => r['key'] === f.key)?.['value'] ?? '';
  if (have) {
    folderIds[f.key] = have;
    continue;
  }
  const parentId = f.parent ? (folderIds[f.parent] ?? '') : 'root';
  const hits =
    (await g.drive.files.list({ q: folderQuery(f.name, parentId), fields: 'files(id)' })).data
      .files ?? [];
  if (hits.length > 1)
    throw new Error(`Two Drive folders named "${f.name}" in one place. Merge them and re-run.`);
  let id = hits[0]?.id ?? '';
  if (!id) {
    const made = await g.drive.files.create({
      requestBody: {
        name: f.name,
        mimeType: 'application/vnd.google-apps.folder',
        parents: [parentId],
      },
      fields: 'id',
    });
    id = made.data.id ?? '';
    console.log(`Drive: created ${f.parent ? `.../${f.name}` : f.name}.`);
  }
  folderIds[f.key] = id;
  if (f.key === 'root') continue;
  await updateRowById(g.sheets, spreadsheetId, 'Settings', 'key', f.key, { value: id });
}
console.log('Drive: folders ready; ids in Settings drive_folder_*.');

// 5. Gmail labels, and the import filter from `import_senders` (H-5).
const labels = (await g.gmail.users.labels.list({ userId: 'me' })).data.labels ?? [];
const labelId = async (name: string) =>
  labels.find((l) => l.name === name)?.id ??
  (await g.gmail.users.labels.create({ userId: 'me', requestBody: { name } })).data.id ??
  '';
const importLabel = await labelId('Daylight/Import');
await labelId('Daylight/Import/Done');
const senders = (Settings?.rows ?? []).find((r) => r['key'] === 'import_senders')?.['value'] ?? '';
const query = senderQuery(senders);
if (!query) {
  console.log('Gmail: labels ready. No import_senders yet (H-5), so no filter; re-run after H-5.');
} else {
  try {
    const filters = (await g.gmail.users.settings.filters.list({ userId: 'me' })).data.filter ?? [];
    const ours = filters.filter((f) => f.action?.addLabelIds?.includes(importLabel));
    if (ours.length === 1 && ours[0]?.criteria?.query === query) {
      console.log('Gmail: filter already up to date.');
    } else {
      for (const f of ours)
        if (f.id) await g.gmail.users.settings.filters.delete({ userId: 'me', id: f.id });
      await g.gmail.users.settings.filters.create({
        userId: 'me',
        requestBody: { criteria: { query }, action: { addLabelIds: [importLabel] } },
      });
      console.log(`Gmail: filter set to ${query}`);
    }
  } catch (e) {
    // Filters need the gmail.settings.basic scope, which the Functions token doesn't hold.
    console.log(`Gmail: couldn't set the filter (${(e as Error).message}).`);
    console.log(
      `Create it by hand in Gmail: Search "${query}" → Create filter → Apply the label "Daylight/Import".`,
    );
  }
}

// 6. Tell Functions where the sheet is (Firebase params file for this project).
const lines = envText.split('\n').filter((l) => l && !l.startsWith('DAYLIGHT_SHEET_ID='));
writeFileSync(envFile, [...lines, `DAYLIGHT_SHEET_ID=${spreadsheetId}`, ''].join('\n'));
console.log(`\nHousehold sheet: https://docs.google.com/spreadsheets/d/${spreadsheetId}`);
console.log(`Wrote DAYLIGHT_SHEET_ID to functions/.env.${project}.`);
