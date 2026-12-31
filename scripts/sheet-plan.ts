// Pure planning for bootstrap-sheet.ts: what "Daylight DB" should contain (from the
// shared zod schemas, so the sheet can't drift from the code) and what's missing.
// Re-runs only add: missing tabs, missing columns at the end, missing Settings keys.
// Nothing is reordered, renamed, overwritten or deleted.
import {
  BOARD_SETTINGS_KEYS,
  HIDDEN_SETTINGS_KEYS,
  SHEET_TABS,
  toSnake,
  type SheetTab,
} from '@daylight/shared';

export const SHEET_NAME = 'Daylight DB';
export const TABS = Object.keys(SHEET_TABS) as SheetTab[];

interface ZodLike {
  def: { type: string; out?: ZodLike; innerType?: ZodLike; format?: string };
  options?: string[];
}

export type Rule =
  | { col: string; kind: 'enum'; values: string[] }
  | { col: string; kind: 'bool' }
  | { col: string; kind: 'text' }
  | { col: string; kind: 'unique' }
  | { col: string; kind: 'pattern'; regex: string; message: string };

/** Column → validation, read off the zod cell schemas (enumCell, bool) plus the id column. */
export function columnRules(tab: SheetTab): Rule[] {
  const { schema, idField } = SHEET_TABS[tab];
  const shape = (schema as unknown as { shape: Record<string, ZodLike> }).shape;
  const rules: Rule[] = [{ col: toSnake(idField), kind: 'unique' }];
  for (const [key, field] of Object.entries(shape)) {
    // Cells are z.preprocess(...) pipes; the real type sits in `out`, maybe under a default.
    let t: ZodLike | undefined = field.def.out ?? field;
    if (t?.def.type === 'default' || t?.def.type === 'optional') t = t.def.innerType;
    if (t?.def.type === 'enum' && t.options)
      rules.push({ col: toSnake(key), kind: 'enum', values: t.options });
    if (t?.def.type === 'boolean') rules.push({ col: toSnake(key), kind: 'bool' });
    // Plain-text format: a typed 2026-11-20 stays that string instead of a locale-formatted date.
    if (t?.def.format === 'date' || t?.def.format === 'datetime')
      rules.push({ col: toSnake(key), kind: 'text' });
  }
  // Same shape as sheets.ts `choreAssignee`; members aren't checked, the sync logs unknown ids.
  if (tab === 'Chores')
    rules.push({
      col: 'assignee',
      kind: 'pattern',
      regex: '^\\s*(\\*|[^,*\\s]+(\\s*,\\s*[^,*\\s]+)*)\\s*$',
      message: 'A member_id, * for everyone, or member_ids separated by commas (shared).',
    });
  return rules;
}

/** Wanted headers vs what's there: tabs to create, and columns to append to existing tabs. */
export function planTabs(
  existing: Partial<Record<string, string[]>>,
  wanted: (tab: SheetTab) => string[],
) {
  const addTabs = TABS.filter((t) => !existing[t]);
  const appendCols: Partial<Record<SheetTab, string[]>> = {};
  for (const t of TABS) {
    const have = existing[t];
    if (!have) continue;
    const missing = wanted(t).filter((h) => !have.includes(h));
    if (missing.length) appendCols[t] = missing;
  }
  return { addTabs, appendCols };
}

const DEFAULTS: Record<string, [value: string, note: string]> = {
  timezone: ['America/Chicago', 'IANA time zone'],
  week_start: ['sun', 'sun | mon'],
  sleep_window: ['21:30-06:30', 'Board dims between these times (HH:MM-HH:MM)'],
  idle_return_seconds: ['120', 'Board returns to Home after this many idle seconds'],
  screensaver_minutes: ['2', 'Board shows its screensaver after this many idle minutes; 0 = off'],
  screensaver_enabled: ['TRUE', 'FALSE turns the board screensaver off'],
  screensaver_overlay: ['TRUE', 'TRUE shows the clock, date and weather over the screensaver'],
  screensaver_shuffle: ['FALSE', 'TRUE shows the photos in random order; FALSE = newest first'],
  screensaver_paused_until: [
    '',
    'No screensaver before this UTC time (Settings Pause); blank = not paused',
  ],
  weather_location: ['', 'lat,lon,label — e.g. 32.78,-96.80,Home'],
  theme: ['light', 'light | auto'],
  show_rewards_in_chores: ['TRUE', 'Show the reward catalog on Chores'],
  calendar_id_family: ['', 'Written by bootstrap-calendars (T-10)'],
  calendar_id_meals: ['', 'Written by bootstrap-calendars (T-10)'],
  calendar_id_countdowns: ['', 'Written by bootstrap-calendars (T-10)'],
  calendar_id_ics_mirror: ['', 'Written by bootstrap-calendars (T-10)'],
  pin_set: ['TRUE', 'BOARD_PIN_HASH is in Secret Manager; the PIN itself never lives here'],
  import_senders: [
    '',
    'H-5: comma-separated school/team emails or domains; re-run bootstrap-sheet',
  ],
  ics_feeds: ['', 'H-5: JSON [{"feed_id":"school","url":"…","members":["mem_…"]}]'],
  meal_preferences: ['', 'Optional dinner planning preferences saved by phone setup'],
  adult_emails: ['', 'H-5: comma-separated Google emails allowed to sign in on phones'],
  kida_enabled: ['FALSE', 'TRUE lets KIDA run its jobs'],
  kida_dry_run: ['TRUE', 'TRUE: KIDA logs what it would do without writing'],
  notify_digest_email: ['', 'Comma-separated adult emails for the Gmail digest'],
  drive_folder_inbox: ['', 'Drive folder id (Daylight/Inbox); written by bootstrap-sheet'],
  drive_folder_inbox_processed: [
    '',
    'Drive folder id (Daylight/Inbox/Processed); written by bootstrap-sheet',
  ],
  drive_folder_recipes: ['', 'Drive folder id (Daylight/Recipes); written by bootstrap-sheet'],
};

/** The sheet id a project's Functions env file already names, if any. */
export const savedSheetId = (env: string): string | undefined =>
  /^DAYLIGHT_SHEET_ID=(.+)$/m.exec(env)?.[1]?.trim() || undefined;

/** Settings rows to append: every known key not already present, with its default. */
export function missingSettings(existingKeys: string[]) {
  return [...BOARD_SETTINGS_KEYS, ...HIDDEN_SETTINGS_KEYS]
    .filter((k) => !existingKeys.includes(k))
    .map((key) => {
      const [value, note] = DEFAULTS[key] ?? ['', ''];
      return { key, value, note };
    });
}

/** Gmail search for the import filter: `from:(a OR b)`. Blank senders → no filter. */
export function senderQuery(importSenders: string): string | undefined {
  const s = importSenders
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);
  return s.length ? `from:(${s.join(' OR ')})` : undefined;
}

/**
 * Daylight's Drive folders (docs/data-model.md §4), parents first. `parent` is another
 * entry's key, or null for the top `Daylight` folder in My Drive.
 */
export const DRIVE_FOLDERS = [
  { key: 'root', name: 'Daylight', parent: null },
  { key: 'drive_folder_inbox', name: 'Inbox', parent: 'root' },
  { key: 'drive_folder_inbox_processed', name: 'Processed', parent: 'drive_folder_inbox' },
  { key: 'drive_folder_recipes', name: 'Recipes', parent: 'root' },
] as const;

/** Drive search for a folder the family account owns, by exact name under one parent. */
export function folderQuery(name: string, parentId: string): string {
  const esc = (v: string) => v.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  return [
    `name = '${esc(name)}'`,
    "mimeType = 'application/vnd.google-apps.folder'",
    `'${esc(parentId)}' in parents`,
    "'me' in owners",
    'trashed = false',
  ].join(' and ');
}
