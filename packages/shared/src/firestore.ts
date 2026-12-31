// Firestore read model and device-written docs (docs/data-model.md §5). Field names
// are camelCase. Synced docs are written only by Functions and carry syncedAt + hash.
import { z } from 'zod';
import { date, datetime, id, timestamp } from './cells.js';
import {
  choreRow,
  completionRow,
  habitRow,
  importQueueRow,
  kidaLogRow,
  ledgerRow,
  mealRow,
  memberRow,
  recipeRow,
  rewardRow,
  routineRow,
} from './sheets.js';
import { PERSON_COLORS, SETTINGS_KEYS, settingsKeys } from './settings-keys.js';

/** Added by sync to every synced doc; `hash` is the content hash used for diffing. */
export const syncMeta = z.object({ syncedAt: timestamp, hash: z.string() });

// Docs mirrored one-to-one from Sheets rows (doc id = the row id).
export const memberDoc = memberRow.extend(syncMeta.shape);
export const choreDoc = choreRow.extend(syncMeta.shape);
export const routineDoc = routineRow.extend(syncMeta.shape);
export const rewardDoc = rewardRow.extend(syncMeta.shape);
export const recipeDoc = recipeRow.extend(syncMeta.shape);
export const mealPlanDoc = mealRow.extend(syncMeta.shape);
export const habitDoc = habitRow.extend(syncMeta.shape);
export const ledgerDoc = ledgerRow.extend(syncMeta.shape);
export const kidaLogDoc = kidaLogRow.extend(syncMeta.shape);

/** Adult decision written from Review; Functions apply it to the ImportQueue row. */
export const importDecision = z.object({
  action: z.enum(['approve', 'reject']),
  edited: z.record(z.string(), z.unknown()).optional(),
  by: z.string().min(1),
  at: datetime,
});
export const importQueueDoc = importQueueRow
  .omit({ extractedJson: true })
  .extend({
    extracted: z.record(z.string(), z.unknown()),
    decision: importDecision.optional(),
    /** Set by T-15 while it applies the decision; `error` keeps `applyError`. */
    writeState: z.enum(['pending', 'done', 'error']).optional(),
    applyError: z.string().optional(),
    /** The trigger event applying it; later events for the same doc skip. */
    applyClaim: z.string().optional(),
  })
  .extend(syncMeta.shape);

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

const when = z.union([z.iso.date(), z.iso.datetime({ offset: true })]);

/** Google Calendar caps a reminder at 4 weeks. */
export const REMINDER_MAX_MINUTES = 40320;
const reminderMinutes = z.number().int().min(0).max(REMINDER_MAX_MINUTES);

/** ImportQueue `extracted_json` for `kind=event` (data-model ImportQueue); applied by T-15. */
export const eventPayload = z.object({
  calendar: z.string().optional(),
  title: z.string().trim().min(1),
  start: when,
  end: when,
  allDay: z.boolean(),
  members: z.array(z.string()).default([]),
  location: z.string().optional(),
  /** Google's `description`; shown as notes in the event sheet. */
  description: z.string().optional(),
  countdown: z.boolean().optional(),
  /** A popup reminder this many minutes before start; null clears it (edits). */
  reminderMinutes: reminderMinutes.nullable().optional(),
});
/** `kind=event_change`: the fields to change on `target_ref` `event:<calendarId>/<eventId>`. */
export const eventChange = eventPayload.omit({ calendar: true }).partial();
/** `kind=list_item`: `{list, title, aisle?}`; `list` is the Google Tasks list title. */
export const listItemPayload = z.object({
  list: z.string().trim().min(1),
  title: z.string().trim().min(1),
  aisle: z
    .string()
    .regex(/^[a-z][a-z-]*$/)
    .optional(),
});

/** `settings/board`: the board-visible Settings keys in one doc. */
export const boardSettingsDoc = z
  .object({
    timezone: z.string().min(1),
    showRewardsInChores: z.boolean().optional(),
    weekStart: z.enum(['sun', 'mon']),
    sleepWindow: z.object({ start: hhmm, end: hhmm }),
    idleReturnSeconds: z.number().int().positive(),
    /** Photo screensaver after this many idle minutes (T-28b); 0 = off, missing = 10. */
    screensaverMinutes: z.number().int().min(0).optional(),
    /** Master switch (T-46); missing = on. */
    screensaverEnabled: z.boolean().optional(),
    /** Clock, date and weather over the screensaver (T-46); missing = on. */
    screensaverOverlay: z.boolean().optional(),
    /** Photos in random order; missing = off, newest first. */
    screensaverShuffle: z.boolean().optional(),
    /** No screensaver before this UTC instant (T-46 pause); missing or past = not paused. */
    screensaverPausedUntil: datetime.optional(),
    weatherLocation: z.object({ lat: z.number(), lon: z.number(), label: z.string() }),
    theme: z.enum(['light', 'auto']),
    calendarIds: z.object({
      family: z.string().optional(),
      meals: z.string().optional(),
      countdowns: z.string().optional(),
      icsMirror: z.string().optional(),
    }),
    pinSet: z.boolean(),
  })
  .extend(syncMeta.shape);

/**
 * `photos/list` (T-55, Functions-only): the screensaver's photos, newest first, each a Storage
 * download-token URL to `photos/{id}.jpg` that adults uploaded from a phone (addPhoto).
 */
export const photoListDoc = z.object({
  photos: z.array(z.object({ id: z.string().min(1), url: z.string().min(1) })),
  updatedAt: timestamp,
});

/** `adultEmails/{email}`: presence is what rules check. */
export const adultEmailDoc = z.object({});

// --- Calendar ---------------------------------------------------------------

export const eventWeather = z.object({
  tempHighF: z.number(),
  tempLowF: z.number(),
  precipPct: z.number(),
  code: z.number().int(),
  at: datetime,
});

/** `events/{calendarId}_{eventId}`; for recurring events eventId is the instance id. */
export const eventDoc = z
  .object({
    calendarId: id,
    eventId: id,
    recurringEventId: z.string().optional(),
    title: z.string(),
    location: z.string().optional(),
    description: z.string().optional(),
    allDay: z.boolean(),
    start: z.union([z.iso.date(), z.iso.datetime({ offset: true })]),
    end: z.union([z.iso.date(), z.iso.datetime({ offset: true })]),
    startMs: z.number(),
    endMs: z.number(),
    memberIds: z.array(z.string()),
    kidaId: z.string().optional(),
    source: z.string().optional(),
    countdown: z.boolean(),
    status: z.enum(['confirmed', 'tentative']),
    weather: eventWeather.optional(),
    /** Google's first popup reminder, minutes before start (timed events only). */
    reminderMinutes: reminderMinutes.optional(),
    /** startMs − reminderMinutes; what sendReminders queries. */
    remindAtMs: z.number().optional(),
  })
  .extend(syncMeta.shape);

export const eventDocId = (calendarId: string, eventId: string): string =>
  `${calendarId}_${eventId}`;

export const calendarKinds = [
  'family',
  'person',
  'meals',
  'countdowns',
  'icsMirror',
  'holidays',
] as const;
export const calendarDoc = z.object({
  name: z.string(),
  writable: z.boolean().optional(),
  kind: z.enum(calendarKinds),
  memberId: z.string().optional(),
});

// --- Tasks ------------------------------------------------------------------

export const listDoc = z.object({
  title: z.string(),
  kind: z.enum(['grocery', 'family', 'adult']),
  memberId: z.string().optional(),
});

/** `lists/{listId}/items/{itemId}`; board-created items use `local_{ulid}` until write-back. */
export const listItemDoc = z.object({
  title: z.string().min(1),
  checked: z.boolean(),
  aisle: z.string().optional(),
  notes: z.string().optional(),
  position: z.string(),
  updatedAt: datetime,
  kidaOwned: z.boolean(),
  writeState: z.enum(['pending', 'done', 'error']).optional(),
  origin: z.enum(['board', 'phone']).optional(),
});

// --- Device-written (board/phone create; Functions process) ------------------

export { SHARED, assignees, completionId, isShared, sharedCompletionId } from './ids.js';

export const completionDoc = completionRow.omit({ completionId: true });

export const rewardRedemptionDoc = z.object({
  memberId: id,
  rewardId: id,
  starCost: z.number().int().positive(),
  at: datetime,
  by: z.enum(['board', 'phone']),
});

export const proposedEventDoc = z.object({
  targetCalendarId: z
    .string()
    .min(1)
    .max(500)
    .regex(/^[^/]+$/)
    .optional(),
  repeat: z.enum(['daily', 'weekly']).optional(),
  title: z.string().min(1),
  start: z.union([z.iso.date(), z.iso.datetime({ offset: true })]),
  end: z.union([z.iso.date(), z.iso.datetime({ offset: true })]),
  allDay: z.boolean(),
  memberIds: z.array(z.string()),
  location: z.string().optional(),
  description: z.string().optional(),
  /** Minutes before start; null clears the reminder; absent leaves it as is. */
  reminderMinutes: reminderMinutes.nullable().optional(),
  createdBy: z.string().min(1),
  writeState: z.enum(['pending', 'done', 'error']),
  /** The Calendar event T-15 created, once `writeState` is `done`. */
  eventId: z.string().optional(),
  /**
   * Set for an edit (T-22b): the `events/{calendarId}_{eventId}` doc id to patch with these
   * fields. Board-added events (`source=board`) take every field; on any other event Functions
   * writes only `description` (notes), so the rest stays read-only.
   */
  editOf: z.string().optional(),
});

/**
 * `settingsEdits/{id}`: an adult's change to the Settings or Family tab, made on the board
 * (behind the PIN) or a phone. A Functions trigger patches the sheet row by key or
 * `member_id`, then sets writeState; the next sync updates `settings/board` / `members`.
 * `weather_location` carries a 5-digit US zip that Functions geocodes into `lat,lon,label`.
 */
const editMeta = {
  by: z.string().min(1),
  at: datetime,
  writeState: z.enum(['pending', 'done', 'error']),
  /** Set by Functions with writeState `error`, e.g. `zip_not_found`. */
  error: z.string().optional(),
};
const settingsKeyEdit = (key: (typeof settingsKeys)[number]) =>
  z.object({
    target: z.literal('settings'),
    key: z.literal(key),
    value: SETTINGS_KEYS[key].value,
    ...editMeta,
  });
export const settingsEditDoc = z.union([
  ...settingsKeys.map(settingsKeyEdit),
  z.object({
    target: z.literal('member'),
    memberId: id,
    key: z.literal('color'),
    value: z.enum(PERSON_COLORS),
    ...editMeta,
  }),
]);

export const fcmTokenDoc = z.object({
  email: z.email(),
  platform: z.string(),
  createdAt: datetime,
});

export const deviceDoc = z.object({ label: z.string(), pairedBy: z.string(), pairedAt: datetime });

// --- Functions-only -----------------------------------------------------------

export const starBalanceDoc = z.object({
  balance: z.number().int(),
  weekEarned: z.number().int(),
  /** Ledger entry ids from the last 8 days already in `balance` (sheets-model `starBalances`). */
  recentIds: z.array(z.string()).default([]),
  updatedAt: timestamp,
});

export const weatherCurrentDoc = z.object({
  tempF: z.number(),
  code: z.number().int(),
  label: z.string(),
  at: datetime,
});

export const weatherDailyDoc = z.object({
  days: z.array(
    z.object({
      date,
      highF: z.number(),
      lowF: z.number(),
      code: z.number().int(),
      precipPct: z.number(),
    }),
  ),
});

export const syncStatusDoc = z.object({
  lastSuccessAt: timestamp,
  lastErrorAt: timestamp.optional(),
  lastError: z.string().optional(),
  state: z.enum(['ok', 'lagging', 'auth_failed']),
});

/** `_sync/{calendarId}`: incremental Calendar sync state. */
export const calendarSyncDoc = z.object({
  syncToken: z.string().optional(),
  lastFullSyncAt: timestamp.optional(),
});

export type MemberDoc = z.infer<typeof memberDoc>;
export type ChoreDoc = z.infer<typeof choreDoc>;
export type RoutineDoc = z.infer<typeof routineDoc>;
export type RewardDoc = z.infer<typeof rewardDoc>;
export type RecipeDoc = z.infer<typeof recipeDoc>;
export type MealPlanDoc = z.infer<typeof mealPlanDoc>;
export type HabitDoc = z.infer<typeof habitDoc>;
export type LedgerDoc = z.infer<typeof ledgerDoc>;
export type KidaLogDoc = z.infer<typeof kidaLogDoc>;
export type ImportDecision = z.infer<typeof importDecision>;
export type EventPayload = z.infer<typeof eventPayload>;
export type EventChange = z.infer<typeof eventChange>;
export type ImportQueueDoc = z.infer<typeof importQueueDoc>;
export type BoardSettingsDoc = z.infer<typeof boardSettingsDoc>;
export type EventWeather = z.infer<typeof eventWeather>;
export type EventDoc = z.infer<typeof eventDoc>;
export type CalendarDoc = z.infer<typeof calendarDoc>;
export type ListDoc = z.infer<typeof listDoc>;
export type ListItemDoc = z.infer<typeof listItemDoc>;
export type CompletionDoc = z.infer<typeof completionDoc>;
export type RewardRedemptionDoc = z.infer<typeof rewardRedemptionDoc>;
export type ProposedEventDoc = z.infer<typeof proposedEventDoc>;
export type FcmTokenDoc = z.infer<typeof fcmTokenDoc>;
export type DeviceDoc = z.infer<typeof deviceDoc>;
export type SettingsEditDoc = z.infer<typeof settingsEditDoc>;
export type StarBalanceDoc = z.infer<typeof starBalanceDoc>;
export type PhotoListDoc = z.infer<typeof photoListDoc>;
export type WeatherCurrentDoc = z.infer<typeof weatherCurrentDoc>;
export type WeatherDailyDoc = z.infer<typeof weatherDailyDoc>;
export type SyncStatusDoc = z.infer<typeof syncStatusDoc>;
export type CalendarSyncDoc = z.infer<typeof calendarSyncDoc>;
