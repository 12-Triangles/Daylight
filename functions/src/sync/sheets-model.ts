// Pure part of syncSheets: Sheets rows → the Firestore docs they should become, and the
// diff against what was written last time. No I/O here, so it's unit-tested directly.
import { createHash } from 'node:crypto';
import {
  boardSettingsDoc,
  parseSheetRow,
  SETTINGS_KEYS,
  settingsKeys,
  SHEET_TABS,
  toSnake,
  type SheetTab,
} from '@daylight/shared';
import type { Row } from '../google/sheets.ts';

/**
 * Tabs mirrored into their own collection. Completions is left out: `completions` docs are
 * device-written (the board creates them, T-14 appends the Sheets row), so mirroring the
 * tab back would delete fresh board taps that aren't in the sheet yet.
 */
export const MIRRORED_TABS = (Object.keys(SHEET_TABS) as SheetTab[]).filter(
  (t) => SHEET_TABS[t].collection && t !== 'Completions',
);
export const KIDA_LOG_DAYS = 90;

export type DocData = Record<string, unknown>;

/** Key-order-independent JSON, so the hash only changes when content does. */
function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (v && typeof v === 'object')
    return `{${Object.keys(v)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stable((v as DocData)[k])}`)
      .join(',')}}`;
  return JSON.stringify(v) ?? 'null';
}
/** 16 hex chars: plenty to spot a change, small enough for the per-collection manifest. */
export const hashOf = (v: unknown) =>
  createHash('sha256').update(stable(v)).digest('hex').slice(0, 16);

/** Drops undefined (Firestore rejects it); parsed cells are otherwise plain JSON values. */
const plain = (v: DocData): DocData => JSON.parse(JSON.stringify(v)) as DocData;

export interface TabDocs {
  docs: Map<string, DocData>;
  /** Rows that failed validation. Their existing docs are kept as they were. */
  invalid: { id: string; reason: string }[];
}

export function tabDocs(tab: SheetTab, rows: Row[], now: Date): TabDocs {
  const idHeader = SHEET_TABS[tab].idField;
  const docs = new Map<string, DocData>();
  const invalid: TabDocs['invalid'] = [];
  for (const row of rows) {
    const id = (row[toSnake(idHeader)] ?? '').trim();
    if (!id) continue; // a half-typed row; ignored until it has an id
    if (id.includes('/')) {
      invalid.push({ id, reason: `"/" can't be in an id` });
      continue;
    }
    try {
      // The id is the doc id and stays a field too (data-model §5: every column, camelCased);
      // the board reads `memberId`, `choreId`, `rewardId` and the rest from the doc (T-40).
      const data = { ...(parseSheetRow(tab, row) as DocData) };
      if (tab === 'ImportQueue') {
        data['extracted'] = data['extractedJson'];
        delete data['extractedJson'];
      }
      if (
        tab === 'KIDA_Log' &&
        Date.parse(String(data['ts'])) < now.getTime() - KIDA_LOG_DAYS * 864e5
      )
        continue; // only the last 90 days live in Firestore; Sheets keeps it all
      docs.set(id, plain(data));
    } catch (e) {
      invalid.push({ id, reason: (e as Error).message.slice(0, 200) });
    }
  }
  return { docs, invalid };
}

/**
 * `settings/board` from the board-visible Settings keys. A blank or malformed value is left
 * out rather than failing the doc (the board reads it as Partial), e.g. `weather_location`
 * before H-5.
 */
export function boardSettings(rows: Row[]): { doc: DocData; invalid: string[] } {
  const v = Object.fromEntries(rows.map((r) => [r['key'] ?? '', (r['value'] ?? '').trim()]));
  const candidate: DocData = {
    showRewardsInChores: v['show_rewards_in_chores']
      ? v['show_rewards_in_chores'].toUpperCase() !== 'FALSE'
      : undefined,
    timezone: v['timezone'],
    idleReturnSeconds: Number(v['idle_return_seconds']),
    theme: v['theme'],
    calendarIds: {
      family: v['calendar_id_family'] || undefined,
      meals: v['calendar_id_meals'] || undefined,
      countdowns: v['calendar_id_countdowns'] || undefined,
      icsMirror: v['calendar_id_ics_mirror'] || undefined,
    },
    pinSet: (v['pin_set'] ?? '').toUpperCase() === 'TRUE',
  };
  for (const k of settingsKeys)
    candidate[SETTINGS_KEYS[k].field] = SETTINGS_KEYS[k].cell(v[k] ?? '');
  const shape = boardSettingsDoc.shape;
  const doc: DocData = {};
  const invalid: string[] = [];
  for (const [field, value] of Object.entries(candidate)) {
    const ok = shape[field as keyof typeof shape].safeParse(value);
    if (ok.success) doc[field] = ok.data;
    // A blank weather_location is normal until H-5; only a typo is worth a warning.
    else if (field !== 'weatherLocation' || v['weather_location'])
      invalid.push(`settings.${field}`);
  }
  return { doc: plain(doc), invalid };
}

/** `adultEmails/{email}` ids from the comma-separated `adult_emails` Setting, lowercased. */
export function adultEmails(rows: Row[]): string[] {
  const raw = rows.find((r) => r['key'] === 'adult_emails')?.['value'] ?? '';
  return [
    ...new Set(
      raw
        .split(',')
        .map((e) => e.trim().toLowerCase())
        .filter((e) => /^[^@\s/]+@[^@\s/]+\.[^@\s/]+$/.test(e)),
    ),
  ];
}

/**
 * What to write: docs whose hash differs from the manifest. What to delete: manifest ids
 * no longer in the sheet, except ids whose row is present but invalid (keep the last good doc).
 */
export function diff(
  wanted: Map<string, string>,
  manifest: Record<string, string>,
  keep: Set<string>,
) {
  const upsert = [...wanted].filter(([id, h]) => manifest[id] !== h).map(([id]) => id);
  const remove = Object.keys(manifest).filter((id) => !wanted.has(id) && !keep.has(id));
  return { upsert, remove };
}

/** A date's YYYY-MM-DD in `tz`. */
const dayIn = (ms: number, tz: string): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(ms);

/**
 * `starBalances/{memberId}` docs from the mirrored Ledger docs (data-model §Ledger): balance is
 * the sum of every delta, weekEarned the positive non-adjust deltas since this week's first day
 * in the home time zone. A member with no ledger rows gets no doc (the redeem rule then denies).
 * `recentIds` lists the entry ids (completion / redemption ids) from the last 8 days the balance
 * already counts, so the board adds only its docs that aren't in yet: no clock comparison. The
 * board looks back at most 7 days, so 8 keeps the list short and still covers it.
 */
export function starBalances(
  ledger: Map<string, DocData>,
  now: Date,
  tz: string,
  weekStart: 'sun' | 'mon',
): Map<string, DocData> {
  const today = dayIn(now.getTime(), tz);
  const dow = new Date(`${today}T12:00:00Z`).getUTCDay();
  const back = (dow - (weekStart === 'mon' ? 1 : 0) + 7) % 7;
  const first = new Date(Date.parse(`${today}T12:00:00Z`) - back * 86_400_000)
    .toISOString()
    .slice(0, 10);
  const recentFrom = now.getTime() - 8 * 86_400_000;
  const out = new Map<string, { balance: number; weekEarned: number; recentIds: string[] }>();
  for (const [id, e] of ledger) {
    const memberId = e['memberId'] as string;
    const delta = e['delta'] as number;
    const b = out.get(memberId) ?? { balance: 0, weekEarned: 0, recentIds: [] };
    b.balance += delta;
    const ts = Date.parse(e['ts'] as string);
    if (ts >= recentFrom) b.recentIds.push(id);
    const day = dayIn(ts, tz);
    if (delta > 0 && e['reason'] !== 'adjust' && day >= first && day <= today)
      b.weekEarned += delta;
    out.set(memberId, b);
  }
  return out as Map<string, DocData>;
}
