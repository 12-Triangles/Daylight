// Pure logic for the Settings screen (T-29). Settings and Family live in the Google Sheet;
// the board writes `settingsEdits` and shows the newest edit over the synced value until the
// sync catches up.
import {
  SETTINGS_KEYS,
  settingsKeys,
  zonedToUtc,
  type BoardSettingsDoc,
  type MemberDoc,
  type SettingsEditDoc,
  type SettingsKeySpec,
} from '@daylight/shared';
import type { Member } from './home-logic';
import { dtf } from './format';

export type Edit = SettingsEditDoc & { id: string };

/** Where the board's `settingsEdits` listeners start. shortcut: a fixed 1-day lookback from
 *  mount, so a board up for weeks keeps that session's done edits in memory; switch to a
 *  rolling cutoff if the edit count ever matters. */
export const editsSince = (now = Date.now()): string => new Date(now - 86_400_000).toISOString();

/** A live Firestore Timestamp, or the ISO string `watch()`'s localStorage copy saves it as. */
type Synced = { toMillis(): number } | string | undefined;
const ms = (t: Synced): number => (typeof t === 'string' ? Date.parse(t) : t?.toMillis()) || 0;

/**
 * Settings-tab key or `member:{id}:color` → the newest edit the synced doc doesn't show yet:
 * pending, or done after that doc's `syncedAt`. Write-back marks an edit done before the next
 * syncSheets carries it, so dropping it at done would flip the value back for a sync cycle.
 */
export function liveEdits(edits: Edit[], syncedAt: (e: Edit) => number): Map<string, Edit> {
  const out = new Map<string, Edit>();
  for (const e of edits) {
    const live =
      e.writeState === 'pending' || (e.writeState === 'done' && Date.parse(e.at) > syncedAt(e));
    if (!live) continue;
    const k = e.target === 'member' ? `member:${e.memberId}:color` : e.key;
    const prev = out.get(k);
    if (!prev || e.at > prev.at) out.set(k, e);
  }
  return out;
}

/** `settings/board` as it will be once the sync catches up: each unsynced edit parsed with the
 *  same `cell` the sync uses. The one meaning of "current settings" on the board. */
export function effectiveSettings(
  synced: Partial<BoardSettingsDoc> | null,
  edits: Edit[],
): Partial<BoardSettingsDoc> {
  const p = liveEdits(edits, () => ms(synced?.syncedAt));
  const out: Record<string, unknown> = { ...synced };
  for (const k of settingsKeys) {
    const spec: SettingsKeySpec = SETTINGS_KEYS[k];
    const e = p.get(k);
    if (e && spec.edit !== false) out[spec.field] = spec.cell(e.value.trim());
  }
  return out as Partial<BoardSettingsDoc>;
}

export interface SettingsView {
  weekStart: 'sun' | 'mon';
  sleep: { start: string; end: string };
  weather: string;
  saverMinutes: number;
  saverEnabled: boolean;
  saverOverlay: boolean;
  saverShuffle: boolean;
  /** Epoch ms the pause ends; at or before now = not paused. */
  pausedUntil: number;
  people: (Pick<Member, 'memberId' | 'name' | 'color'> & { pending: boolean })[];
  pending: {
    weekStart: boolean;
    sleep: boolean;
    weather: boolean;
    saverMinutes: boolean;
    saverEnabled: boolean;
    saverOverlay: boolean;
    saverShuffle: boolean;
    pausedUntil: boolean;
  };
}

export const DEFAULT_SLEEP = { start: '21:30', end: '06:30' };

export const DEFAULT_SAVER_MINUTES = 2;

export interface SaverChoice {
  minutes: number;
  enabled: boolean;
  /** Clock, date and weather over the screensaver. */
  overlay: boolean;
  /** Photos in random order instead of newest first. */
  shuffle: boolean;
  /** Epoch ms; 0 = not paused. */
  pausedUntil: number;
}

/** The screensaver settings, an unsynced edit winning over the synced value. The board shell
 *  uses this too, so a change on Settings shows on the next idle spell. */
export function saverChoice(
  settings: Partial<BoardSettingsDoc> | null,
  edits: Edit[],
): SaverChoice {
  const s = effectiveSettings(settings, edits);
  return {
    enabled: s.screensaverEnabled ?? true,
    overlay: s.screensaverOverlay ?? true,
    shuffle: s.screensaverShuffle ?? false,
    pausedUntil: (s.screensaverPausedUntil && Date.parse(s.screensaverPausedUntil)) || 0,
    minutes: s.screensaverMinutes ?? DEFAULT_SAVER_MINUTES,
  };
}

/** Settings' Pause choices; `tonight` runs to the start of the sleep window. */
export const PAUSES = [
  { id: '15', label: '15 min', minutes: 15 },
  { id: '30', label: '30 min', minutes: 30 },
  { id: '60', label: '1 hr', minutes: 60 },
  { id: 'tonight', label: 'Until tonight', minutes: 0 },
] as const;

/** When a pause picked at `now` ends: now + minutes, or the next `sleepStart` ("HH:MM" in
 *  `tz`) after now. Woken inside the window, that's tomorrow's start. */
export function pauseEnd(
  pause: (typeof PAUSES)[number],
  now: number,
  tz: string,
  sleepStart: string,
): number {
  if (pause.minutes) return now + pause.minutes * 60_000;
  // en-CA formats as YYYY-MM-DD: today's date in `tz`
  const today = dtf({ timeZone: tz }, 'en-CA').format(now);
  const at = (day: string) => zonedToUtc(`${day}T${sleepStart}:00`, tz).getTime();
  const t = at(today);
  if (t > now) return t;
  const tomorrow = new Date(Date.parse(`${today}T12:00:00Z`) + 86_400_000);
  return at(tomorrow.toISOString().slice(0, 10));
}

/** Epoch ms → "9:30 PM" in `tz`. */
export function clockLabel(ms: number, tz: string): string {
  const hm = dtf({
    timeZone: tz,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(ms);
  return timeLabel(hm);
}

export function settingsView(
  settings: Partial<BoardSettingsDoc> | null,
  members: (Member & Partial<Pick<MemberDoc, 'syncedAt'>>)[],
  edits: Edit[],
): SettingsView {
  const s = effectiveSettings(settings, edits);
  const memberSynced = new Map(members.map((m) => [m.memberId, ms(m.syncedAt)]));
  const p = liveEdits(edits, (e) =>
    e.target === 'member' ? (memberSynced.get(e.memberId) ?? 0) : ms(settings?.syncedAt),
  );
  // weather's edit is a zip, not the synced label, so it's shown as typed until the sync
  const weather = p.get('weather_location')?.value;
  const saver = saverChoice(settings, edits);
  return {
    weekStart: s.weekStart ?? 'sun',
    sleep: s.sleepWindow ?? DEFAULT_SLEEP,
    weather: weather ?? settings?.weatherLocation?.label ?? '',
    saverMinutes: saver.minutes,
    saverEnabled: saver.enabled,
    saverOverlay: saver.overlay,
    saverShuffle: saver.shuffle,
    pausedUntil: saver.pausedUntil,
    people: [...members]
      .sort((a, b) => a.sort - b.sort)
      .map((m) => {
        const e = p.get(`member:${m.memberId}:color`);
        return { memberId: m.memberId, name: m.name, color: e?.value ?? m.color, pending: !!e };
      }),
    pending: {
      weekStart: p.has('week_start'),
      sleep: p.has('sleep_window'),
      weather: p.has('weather_location'),
      saverMinutes: p.has('screensaver_minutes'),
      saverEnabled: p.has('screensaver_enabled'),
      saverOverlay: p.has('screensaver_overlay'),
      saverShuffle: p.has('screensaver_shuffle'),
      pausedUntil: p.has('screensaver_paused_until'),
    },
  };
}

/** "21:30-06:30" (the Settings tab's sleep_window format) ⇄ {start, end}. */
export function parseWindow(v: string): { start: string; end: string } {
  const [start = DEFAULT_SLEEP.start, end = DEFAULT_SLEEP.end] = v.split('-');
  return { start, end };
}
export const formatWindow = (w: { start: string; end: string }): string => `${w.start}-${w.end}`;

/** Move an "HH:MM" time by `minutes`, wrapping around midnight. */
export function stepTime(hm: string, minutes: number): string {
  const [h = 0, m = 0] = hm.split(':').map(Number);
  const t = (((h * 60 + m + minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}

/** "21:30" → "9:30 PM" for display. */
export function timeLabel(hm: string): string {
  const [h = 0, m = 0] = hm.split(':').map(Number);
  const hour = h % 12 || 12;
  return `${hour}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}
