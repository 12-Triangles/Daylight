// Sheets by row id. Every tab's row 1 is its header; rows are found by their `*_id` (or
// Settings `key`) column, never by position (docs/data-model.md, Conventions), because a
// person can sort, insert or delete rows by hand at any time.
import type { sheets_v4 } from '@googleapis/sheets';
import { SHEET_TABS, toSnake, type SheetTab } from '@daylight/shared';

export type Row = Record<string, string>;
export interface Tab {
  header: string[];
  rows: Row[];
}

/** Turns a values grid into header-keyed rows. Blank cells become ''; fully blank rows are dropped. */
export function toTab(values: unknown[][] | null | undefined): Tab {
  const [head = [], ...body] = values ?? [];
  const header = head.map((h) => String(h).trim());
  const rows = body
    .filter((r) => r.some((c) => String(c ?? '').trim() !== ''))
    .map((r) => Object.fromEntries(header.map((h, i) => [h, String(r[i] ?? '')])));
  return { header, rows };
}

/** One row's cells in header order. Unknown keys are refused so a typo can't vanish silently. */
export function toCells(header: string[], row: Row): string[] {
  const extra = Object.keys(row).filter((k) => !header.includes(k));
  if (extra.length) throw new Error(`Unknown column(s): ${extra.join(', ')}`);
  return header.map((h) => row[h] ?? '');
}

/** 1-based sheet row number of the row whose `idCol` equals `id`. Duplicate ids are an error. */
export function findRowNumber(values: unknown[][], idCol: string, id: string): number | undefined {
  const col = (values[0] ?? []).map((h) => String(h).trim()).indexOf(idCol);
  if (col < 0) throw new Error(`No ${idCol} column.`);
  const hits = values.flatMap((r, i) => (i > 0 && String(r[col] ?? '') === id ? [i + 1] : []));
  if (hits.length > 1) throw new Error(`Duplicate ${idCol} ${id} on rows ${hits.join(', ')}.`);
  return hits[0];
}

const quote = (tab: string) => `'${tab.replace(/'/g, "''")}'`;

/** All tabs in one batchGet (the 2-min sync budget is one call, docs/architecture.md). */
export async function readTabs(
  api: sheets_v4.Sheets,
  spreadsheetId: string,
  tabs: string[],
): Promise<Record<string, Tab>> {
  const res = await api.spreadsheets.values.batchGet({
    spreadsheetId,
    ranges: tabs.map(quote),
    valueRenderOption: 'FORMATTED_VALUE',
  });
  const ranges = res.data.valueRanges ?? [];
  return Object.fromEntries(tabs.map((t, i) => [t, toTab(ranges[i]?.values)]));
}

async function header(
  api: sheets_v4.Sheets,
  spreadsheetId: string,
  tab: string,
): Promise<string[]> {
  const res = await api.spreadsheets.values.get({ spreadsheetId, range: `${quote(tab)}!1:1` });
  return (res.data.values?.[0] ?? []).map((h) => String(h).trim());
}

/** Appends rows after the last row (Completions, Ledger and KIDA_Log only ever grow this way). */
export async function appendRows(
  api: sheets_v4.Sheets,
  spreadsheetId: string,
  tab: string,
  rows: Row[],
  { retry = true } = {},
): Promise<void> {
  if (!rows.length) return;
  const head = await header(api, spreadsheetId, tab);
  await api.spreadsheets.values.append(
    {
      spreadsheetId,
      range: quote(tab),
      valueInputOption: 'RAW', // RAW: a cell starting with "=" stays text, never a formula
      insertDataOption: 'INSERT_ROWS',
      requestBody: { values: rows.map((r) => toCells(head, r)) },
    },
    { retry },
  );
}

/**
 * Merges `patch` into the row whose `idCol` is `id`. Returns false if no such row.
 * shortcut: read-then-write, so a hand-inserted row between the two calls could shift the
 * target; re-check the id cell in the same batch if that ever shows up in KIDA_Log.
 */
export async function updateRowById(
  api: sheets_v4.Sheets,
  spreadsheetId: string,
  tab: string,
  idCol: string,
  id: string,
  patch: Row,
): Promise<boolean> {
  const res = await api.spreadsheets.values.get({ spreadsheetId, range: quote(tab) });
  const values = res.data.values ?? [];
  const n = findRowNumber(values, idCol, id);
  if (n === undefined) return false;
  const { header: head, rows } = toTab([values[0] ?? [], values[n - 1] ?? []]);
  const merged = { ...rows[0], ...patch, [idCol]: id };
  await api.spreadsheets.values.update({
    spreadsheetId,
    range: `${quote(tab)}!A${n}`,
    valueInputOption: 'RAW',
    requestBody: { values: [toCells(head, merged)] },
  });
  return true;
}

/** Ids already in a tab's id column. shortcut: reads the whole tab; read one column if Ledger gets large. */
async function idsIn(
  api: sheets_v4.Sheets,
  spreadsheetId: string,
  tab: SheetTab,
): Promise<Set<string>> {
  const t = (await readTabs(api, spreadsheetId, [tab]))[tab];
  const col = toSnake(SHEET_TABS[tab].idField);
  return new Set((t?.rows ?? []).map((r) => r[col] ?? ''));
}

/** Appends only rows whose id isn't in the tab yet (append-only tabs: Completions, Ledger, KIDA_Log). */
export async function appendOnce(
  api: sheets_v4.Sheets,
  spreadsheetId: string,
  tab: SheetTab,
  rows: Record<string, string>[],
): Promise<number> {
  if (!rows.length) return 0;
  const have = await idsIn(api, spreadsheetId, tab);
  const col = toSnake(SHEET_TABS[tab].idField);
  const fresh = rows.filter((r) => !have.has(r[col] ?? ''));
  await appendRows(api, spreadsheetId, tab, fresh);
  return fresh.length;
}
