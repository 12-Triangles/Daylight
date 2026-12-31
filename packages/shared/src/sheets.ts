// "Daylight DB" tabs (docs/data-model.md §1). Keys are the camelCased header names;
// `sheetHeaders` turns them back into the exact snake_case headers. Rows are always
// addressed by their id column, never by position.
import { z } from 'zod';
import {
  bool,
  confidence,
  date,
  datetime,
  enumCell,
  id,
  int,
  json,
  list,
  optDate,
  optDatetime,
  optId,
  optInt,
  optRrule,
  optText,
  origin,
  rrule,
  text,
} from './cells.js';

export const partOfDay = ['morning', 'afternoon', 'evening'] as const;
export const mealSlots = ['breakfast', 'lunch', 'dinner', 'snack'] as const;
export const importKinds = [
  'event',
  'event_change',
  'list_item',
  'recipe',
  'meal',
  'chore',
  'chore_reassign',
  'other',
] as const;
export const importStatuses = ['pending', 'approved', 'rejected', 'expired'] as const;
export const logOutcomes = [
  'written',
  'proposed',
  'replayed',
  'dry_run',
  'refused',
  'error',
] as const;

export const memberRow = z.object({
  memberId: id,
  name: text,
  color: text, // a person-color token name from DESIGN.md, never a hex
  avatar: optText,
  calendarId: optText,
  isKid: bool,
  birthDate: optDate,
  sort: int,
  active: bool,
  /** Optional: the adult's phone sign-in email, so their event reminders reach their phone. */
  email: optText,
});

/**
 * Chores `assignee`: one member id, `*` (every active member) or comma-separated ids; `*` or
 * more than one id is a shared chore (ids.ts `isShared`). Spaces around commas are dropped, so
 * Firestore holds `mem_a,mem_b`.
 */
const choreAssignee = z.preprocess(
  (v) =>
    typeof v === 'string'
      ? v
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
          .join(',')
      : v,
  z
    .string()
    .regex(/^(\*|[^,*\s]+(,[^,*\s]+)*)$/, 'assignee is *, a member id or ids, comma-separated'),
);

export const choreRow = z.object({
  choreId: id,
  title: text,
  assignee: choreAssignee,
  recurrence: optRrule,
  startDate: date,
  partOfDay: enumCell([...partOfDay, 'any'] as const, 'any'),
  // Blank = no stars, like Routines; a family's first sheet often leaves it empty (T-41).
  stars: z.preprocess((v) => (v === '' || v == null ? 0 : v), int),
  icon: optText,
  active: bool,
  origin,
});

export const routineRow = z.object({
  routineId: id,
  title: text,
  assignee: id,
  partOfDay: enumCell(partOfDay),
  order: int,
  days: z.preprocess((v) => (v === '' || v == null ? 'FREQ=DAILY' : v), rrule),
  stars: z.preprocess((v) => (v === '' || v == null ? 0 : v), int),
  icon: optText,
  active: bool,
  origin,
});

export const completionRow = z.object({
  completionId: id,
  date,
  taskId: id,
  taskType: enumCell(['chore', 'routine', 'habit'] as const),
  memberId: id,
  completedAt: datetime,
  by: enumCell(['board', 'phone', 'kida'] as const),
  undone: bool,
});

export const rewardRow = z.object({
  rewardId: id,
  title: text,
  starCost: int,
  eligibleMembers: list, // [] = all kids
  icon: optText,
  active: bool,
  origin,
});

const quantity = z.coerce.number().finite().min(0).max(1_000_000);
export const inventoryRow = z.object({
  inventoryId: id,
  title: z.string().trim().min(1).max(120),
  quantity,
  unit: z.string().trim().min(1).max(40),
  replacementLevel: quantity,
  staple: bool,
  active: bool,
});

export const ledgerRow = z.object({
  entryId: id,
  ts: datetime,
  memberId: id,
  delta: int,
  reason: enumCell(['chore', 'routine', 'habit', 'redeem', 'adjust'] as const),
  refId: optText,
  note: optText,
});

export const ingredient = z.object({ item: z.string().min(1), qty: z.string(), aisle: z.string() });

export const recipeRow = z.object({
  recipeId: id,
  name: text,
  sourceUrl: optText,
  ingredients: json(z.array(ingredient)),
  steps: z.preprocess((v) => v ?? '', z.string()),
  tags: list,
  prepMinutes: optInt,
  driveFileId: optText,
  origin,
});

export const mealRow = z
  .object({
    mealId: id, // `{date}_{slot}`
    date,
    slot: enumCell(mealSlots),
    recipeId: optId,
    title: optText,
    cook: optId,
    calendarEventId: optText,
    origin,
  })
  .refine((m) => m.recipeId || m.title, 'A meal needs a recipe_id or a title');

export const habitRow = z.object({
  habitId: id,
  memberId: id,
  title: text,
  targetPerWeek: int,
  icon: optText,
  active: bool,
  origin,
});

export const importQueueRow = z.object({
  itemId: id,
  createdAt: datetime,
  kind: enumCell(importKinds),
  source: text,
  sourceSnippet: z.preprocess((v) => v ?? '', z.string().max(500)),
  extractedJson: json(z.record(z.string(), z.unknown())),
  targetRef: optText,
  confidence,
  reason: enumCell(['low_confidence', 'human_owned', 'check'] as const),
  status: enumCell(importStatuses, 'pending'),
  decidedBy: optText,
  decidedAt: optDatetime,
  resultRef: optText,
});

export const settingsRow = z.object({ key: id, value: optText, note: optText });

export const kidaLogRow = z.object({
  logId: id,
  ts: datetime,
  action: text,
  target: optText,
  before: json(z.unknown()).optional(),
  after: json(z.unknown()).optional(),
  source: text,
  idempotencyKey: optText,
  outcome: enumCell(logOutcomes),
  actor: enumCell(['kida', 'board', 'adult'] as const),
});

export type MemberRow = z.infer<typeof memberRow>;
export type ChoreRow = z.infer<typeof choreRow>;
export type RoutineRow = z.infer<typeof routineRow>;
export type CompletionRow = z.infer<typeof completionRow>;
export type RewardRow = z.infer<typeof rewardRow>;
export type LedgerRow = z.infer<typeof ledgerRow>;
export type Ingredient = z.infer<typeof ingredient>;
export type RecipeRow = z.infer<typeof recipeRow>;
export type MealRow = z.infer<typeof mealRow>;
export type HabitRow = z.infer<typeof habitRow>;
export type ImportQueueRow = z.infer<typeof importQueueRow>;
export type SettingsRow = z.infer<typeof settingsRow>;
export type KidaLogRow = z.infer<typeof kidaLogRow>;

/**
 * Every tab: its row schema, id column and Firestore mirror. `collection` is null
 * for Settings, which syncs into the single `settings/board` doc instead.
 */
export const SHEET_TABS = {
  Family: { schema: memberRow, idField: 'memberId', collection: 'members', appendOnly: false },
  Chores: { schema: choreRow, idField: 'choreId', collection: 'chores', appendOnly: false },
  Routines: { schema: routineRow, idField: 'routineId', collection: 'routines', appendOnly: false },
  Completions: {
    schema: completionRow,
    idField: 'completionId',
    collection: 'completions',
    appendOnly: true,
  },
  Rewards: { schema: rewardRow, idField: 'rewardId', collection: 'rewards', appendOnly: false },
  Inventory: {
    schema: inventoryRow,
    idField: 'inventoryId',
    collection: 'inventory',
    appendOnly: false,
  },
  Ledger: { schema: ledgerRow, idField: 'entryId', collection: 'ledger', appendOnly: true },
  Recipes: { schema: recipeRow, idField: 'recipeId', collection: 'recipes', appendOnly: false },
  MealPlan: { schema: mealRow, idField: 'mealId', collection: 'mealPlan', appendOnly: false },
  Habits: { schema: habitRow, idField: 'habitId', collection: 'habits', appendOnly: false },
  ImportQueue: {
    schema: importQueueRow,
    idField: 'itemId',
    collection: 'importQueue',
    appendOnly: false,
  },
  Settings: { schema: settingsRow, idField: 'key', collection: null, appendOnly: false },
  KIDA_Log: { schema: kidaLogRow, idField: 'logId', collection: 'kidaLog', appendOnly: true },
} as const;

export type SheetTab = keyof typeof SHEET_TABS;

export const toSnake = (key: string): string => key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
export const toCamel = (header: string): string =>
  header.replace(/_([a-z])/g, (_m, c: string) => c.toUpperCase());

/** Exact header row for a tab, in column order. */
export function sheetHeaders(tab: SheetTab): string[] {
  return Object.keys(SHEET_TABS[tab].schema.shape).map(toSnake);
}

/** Parses one Sheets row (header → raw cell) into its typed row. Throws a ZodError on bad data. */
export function parseSheetRow<T extends SheetTab>(
  tab: T,
  cells: Record<string, unknown>,
): z.infer<(typeof SHEET_TABS)[T]['schema']> {
  const camel = Object.fromEntries(Object.entries(cells).map(([k, v]) => [toCamel(k), v]));
  return SHEET_TABS[tab].schema.parse(camel) as z.infer<(typeof SHEET_TABS)[T]['schema']>;
}

/** Settings key → the board-visible flag from the data model. */
export const BOARD_SETTINGS_KEYS = [
  'timezone',
  'week_start',
  'show_rewards_in_chores',
  'sleep_window',
  'idle_return_seconds',
  'screensaver_minutes',
  'screensaver_enabled',
  'screensaver_overlay',
  'screensaver_shuffle',
  'screensaver_paused_until',
  'weather_location',
  'theme',
  'calendar_id_family',
  'calendar_id_meals',
  'calendar_id_countdowns',
  'calendar_id_ics_mirror',
  'pin_set',
] as const;
export const HIDDEN_SETTINGS_KEYS = [
  'import_senders',
  'ics_feeds',
  'meal_preferences',
  'adult_emails',
  'kida_enabled',
  'kida_dry_run',
  'notify_digest_email',
  'drive_folder_inbox',
  'drive_folder_inbox_processed',
  'drive_folder_recipes',
] as const;
