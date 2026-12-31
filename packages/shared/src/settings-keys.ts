// The editable Settings-tab keys, one row each (architecture review #3). Each row says how an
// adult's edit is validated (`value`, mirrored by hand in firestore.rules), which
// `settings/board` field it lands in, and how a Settings cell parses into that field. The
// sync parses synced cells with `cell`; the board parses a not-yet-synced edit with the same
// `cell`, so both always agree. `ok`/`bad` are sample values the zod and rules tests share.
import { z } from 'zod';
import { datetime } from './cells.js';
import type { BoardSettingsDoc } from './firestore.js';

/** Person-color tokens; styles.css has a class for each. */
export const PERSON_COLORS = ['sky', 'rose', 'sage', 'lilac', 'peach', 'butter', 'mint'] as const;

/** A Settings `TRUE`/`FALSE` cell; blank or anything else = unset. */
const bool = (v = ''): boolean | undefined =>
  ({ TRUE: true, FALSE: false })[v.toUpperCase()] as boolean | undefined;

export interface SettingsKeySpec {
  /** An edit's value, in the Settings-tab cell format. */
  value: z.ZodType<string>;
  field: keyof BoardSettingsDoc;
  /** A trimmed Settings cell (blank = '') → the field's value; validated by boardSettingsDoc. */
  cell: (v: string) => unknown;
  /** false: an edit's value isn't a cell (weather takes a zip that Functions geocodes). */
  edit?: false;
  ok: string[];
  bad: string[];
}

export const SETTINGS_KEYS = {
  sleep_window: {
    value: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d-([01]\d|2[0-3]):[0-5]\d$/),
    field: 'sleepWindow',
    cell: (v) => {
      const [start, end] = v.split('-');
      return { start: start?.trim(), end: end?.trim() };
    },
    ok: ['21:30-06:30'],
    bad: ['9:30pm-6'],
  },
  week_start: {
    value: z.enum(['sun', 'mon']),
    field: 'weekStart',
    cell: (v) => v,
    ok: ['mon', 'sun'],
    bad: ['tue'],
  },
  weather_location: {
    value: z.string().regex(/^\d{5}$/), // a US zip; Functions geocodes it (T-45)
    field: 'weatherLocation',
    cell: (v) => {
      const [lat, lon, ...label] = v.split(',');
      return { lat: Number(lat), lon: Number(lon), label: label.join(',').trim() };
    },
    edit: false,
    ok: ['68022'],
    bad: ['Evanston, IL', '6802'],
  },
  screensaver_minutes: {
    value: z.string().regex(/^\d{1,2}$/), // idle minutes, 0 = off
    field: 'screensaverMinutes',
    // optional: a sheet from before T-28b has no row, and the board then uses its default
    cell: (v) => (v ? Number(v) : undefined),
    ok: ['0', '15'],
    bad: ['100', 'ten'],
  },
  // T-46: blank (a sheet from before T-46) = the board's default, on
  screensaver_enabled: {
    value: z.enum(['TRUE', 'FALSE']),
    field: 'screensaverEnabled',
    cell: bool,
    ok: ['FALSE', 'TRUE'],
    bad: ['yes'],
  },
  screensaver_overlay: {
    value: z.enum(['TRUE', 'FALSE']),
    field: 'screensaverOverlay',
    cell: bool,
    ok: ['TRUE'],
    bad: ['true'],
  },
  // blank = the board's default, off (newest first)
  screensaver_shuffle: {
    value: z.enum(['TRUE', 'FALSE']),
    field: 'screensaverShuffle',
    cell: bool,
    ok: ['TRUE', 'FALSE'],
    bad: ['random'],
  },
  screensaver_paused_until: {
    value: datetime, // a past instant ends the pause ("Resume now")
    field: 'screensaverPausedUntil',
    cell: (v) => v || undefined,
    ok: ['2026-11-18T21:30:00.000Z'],
    bad: ['tonight'],
  },
} satisfies Record<string, SettingsKeySpec>;

export type SettingsKey = keyof typeof SETTINGS_KEYS;
export const settingsKeys = Object.keys(SETTINGS_KEYS) as SettingsKey[];
