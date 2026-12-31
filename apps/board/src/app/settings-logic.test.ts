import { describe, expect, it } from 'vitest';
import type { Member } from './home-logic.js';
import {
  PAUSES,
  clockLabel,
  effectiveSettings,
  pauseEnd,
  saverChoice,
  settingsView,
  stepTime,
  timeLabel,
  type Edit,
} from './settings-logic.js';

const members: Member[] = [
  { memberId: 'mem_leo', name: 'Leo', color: 'rose', isKid: true, sort: 4 },
  { memberId: 'mem_alex', name: 'Alex', color: 'sage', isKid: false, sort: 1 },
];
const settings = {
  weekStart: 'sun' as const,
  sleepWindow: { start: '21:30', end: '06:30' },
  weatherLocation: { lat: 41.88, lon: -87.63, label: 'Home' },
};
const at = (iso: string) => ({ toMillis: () => Date.parse(iso) });
const edit = (e: Partial<Edit> & Pick<Edit, 'key' | 'value' | 'at'>): Edit =>
  ({ id: e.at, target: 'settings', by: 'board-pin', writeState: 'pending', ...e }) as Edit;

describe('settingsView', () => {
  it('reads member syncedAt from the localStorage copy (an ISO string, not a Timestamp)', () => {
    const cached = members.map((m) => ({ ...m, syncedAt: '2026-11-15T10:01:00.000Z' }));
    const color = (value: string, at: string): Edit =>
      ({
        id: at,
        target: 'member',
        memberId: 'mem_leo',
        key: 'color',
        value,
        at,
        by: 'board-pin',
        writeState: 'done',
      }) as Edit;
    const later = settingsView(settings, cached as never, [color('mint', '2026-11-15T10:05:00Z')]);
    expect(later.people.find((p) => p.memberId === 'mem_leo')).toMatchObject({
      color: 'mint',
      pending: true,
    });
    const synced = settingsView(settings, cached as never, [color('mint', '2026-11-15T10:00:00Z')]);
    expect(synced.people.find((p) => p.memberId === 'mem_leo')).toMatchObject({
      color: 'rose',
      pending: false,
    });
  });

  it('shows synced values when nothing is pending', () => {
    const v = settingsView(settings, members, []);
    expect(v).toMatchObject({
      weekStart: 'sun',
      sleep: { start: '21:30', end: '06:30' },
      weather: 'Home',
      pending: { weekStart: false, sleep: false, weather: false },
    });
    expect(v.people.map((p) => [p.name, p.color, p.pending])).toEqual([
      ['Alex', 'sage', false],
      ['Leo', 'rose', false],
    ]);
  });

  it('shows the newest pending edit over the synced value; synced done edits are ignored', () => {
    const v = settingsView({ ...settings, syncedAt: at('2026-11-15T10:01:00Z') }, members, [
      edit({ key: 'week_start', value: 'mon', at: '2026-11-15T10:00:00Z' }),
      edit({ key: 'sleep_window', value: '22:00-06:00', at: '2026-11-15T10:00:00Z' }),
      edit({ key: 'sleep_window', value: '22:15-06:00', at: '2026-11-15T10:05:00Z' }),
      edit({
        key: 'weather_location',
        value: 'Evanston',
        at: '2026-11-15T10:00:00Z',
        writeState: 'done',
      }),
      {
        id: 'c',
        target: 'member',
        memberId: 'mem_leo',
        key: 'color',
        value: 'mint',
        by: 'board-pin',
        at: '2026-11-15T10:00:00Z',
        writeState: 'pending',
      },
    ]);
    expect([v.weekStart, v.sleep, v.weather]).toEqual([
      'mon',
      { start: '22:15', end: '06:00' },
      'Home',
    ]);
    expect(v.pending).toMatchObject({ weekStart: true, sleep: true, weather: false });
    expect(v.people.find((p) => p.name === 'Leo')).toMatchObject({ color: 'mint', pending: true });
  });
});

describe('effectiveSettings', () => {
  const synced = { ...settings, syncedAt: at('2026-11-15T10:00:00Z') };
  const sleep = (writeState: Edit['writeState'], when: string) =>
    edit({ key: 'sleep_window', value: '22:00-06:00', at: when, writeState });

  it('keeps a done edit until the sync that carries it (no flip back)', () => {
    expect(effectiveSettings(synced, [sleep('done', '2026-11-15T10:01:00Z')]).sleepWindow).toEqual({
      start: '22:00',
      end: '06:00',
    });
    expect(effectiveSettings(synced, [sleep('done', '2026-11-15T09:59:00Z')]).sleepWindow).toEqual(
      settings.sleepWindow,
    );
  });

  it('never applies an error edit; parses each edit like the sync parses its cell', () => {
    expect(effectiveSettings(synced, [sleep('error', '2026-11-15T10:01:00Z')]).sleepWindow).toEqual(
      settings.sleepWindow,
    );
    const s = effectiveSettings(synced, [
      edit({ key: 'screensaver_enabled', value: 'FALSE', at: '2026-11-15T10:01:00Z' }),
      edit({ key: 'screensaver_minutes', value: '5', at: '2026-11-15T10:01:00Z' }),
      edit({ key: 'weather_location', value: '68022', at: '2026-11-15T10:01:00Z' }),
    ]);
    expect(s).toMatchObject({
      screensaverEnabled: false,
      screensaverMinutes: 5,
      weatherLocation: settings.weatherLocation, // a zip isn't a place until Functions geocodes it
    });
  });
});

describe('saverChoice', () => {
  it('defaults to on after 2 minutes with the overlay; pending edits win', () => {
    expect(saverChoice(null, [])).toEqual({
      minutes: 2,
      enabled: true,
      overlay: true,
      shuffle: false,
      pausedUntil: 0,
    });
    expect(
      saverChoice({ screensaverMinutes: 5 }, [
        edit({ key: 'screensaver_minutes', value: '0', at: '2026-11-15T10:00:00Z' }),
      ]),
    ).toMatchObject({ minutes: 0 });
  });

  it('shuffles when synced on; a pending edit wins and shows as pending', () => {
    expect(saverChoice({ screensaverShuffle: true }, []).shuffle).toBe(true);
    const v = settingsView({ screensaverShuffle: true }, members, [
      edit({ key: 'screensaver_shuffle', value: 'FALSE', at: '2026-11-15T10:00:00Z' }),
    ]);
    expect([v.saverShuffle, v.pending.saverShuffle]).toEqual([false, true]);
  });
});

describe('T-46 switches and pause', () => {
  const synced = {
    screensaverEnabled: false,
    screensaverOverlay: false,
    screensaverPausedUntil: '2026-11-18T21:00:00.000Z',
  };

  it('reads the synced flags and pause; pending edits win and show as pending', () => {
    expect(saverChoice(synced, [])).toMatchObject({
      enabled: false,
      overlay: false,
      pausedUntil: Date.parse('2026-11-18T21:00:00.000Z'),
    });
    const at = '2026-11-18T20:00:00Z';
    const v = settingsView(synced, members, [
      edit({ key: 'screensaver_enabled', value: 'TRUE', at }),
      edit({ key: 'screensaver_paused_until', value: '2026-11-18T20:00:00.000Z', at }),
    ]);
    expect([v.saverEnabled, v.saverOverlay, v.pausedUntil]).toEqual([
      true,
      false,
      Date.parse('2026-11-18T20:00:00.000Z'),
    ]);
    expect(v.pending).toMatchObject({ saverEnabled: true, saverOverlay: false, pausedUntil: true });
  });

  const now = Date.parse('2026-11-18T20:00:00Z'); // 2:00 PM in Chicago
  it('pauses for minutes, or until the next start of the sleep window', () => {
    const [m15, , h1, tonight] = PAUSES;
    const tz = 'America/Chicago';
    expect(pauseEnd(m15, now, tz, '21:30')).toBe(now + 15 * 60_000);
    expect(pauseEnd(h1, now, tz, '21:30')).toBe(now + 60 * 60_000);
    // 9:30 PM CST today = 03:30Z tomorrow
    expect(new Date(pauseEnd(tonight, now, tz, '21:30')).toISOString()).toBe(
      '2026-11-19T03:30:00.000Z',
    );
    // woken at 11 PM inside the window: tomorrow's 9:30 PM
    const late = Date.parse('2026-11-19T05:00:00Z');
    expect(new Date(pauseEnd(tonight, late, tz, '21:30')).toISOString()).toBe(
      '2026-11-20T03:30:00.000Z',
    );
    expect(clockLabel(Date.parse('2026-11-19T03:30:00Z'), tz)).toBe('9:30 PM');
  });
});

describe('time helpers', () => {
  it('steps and wraps around midnight; labels in 12-hour time', () => {
    expect([stepTime('21:30', 15), stepTime('23:45', 15), stepTime('00:00', -15)]).toEqual([
      '21:45',
      '00:00',
      '23:45',
    ]);
    expect([
      timeLabel('21:30'),
      timeLabel('00:15'),
      timeLabel('12:00'),
      timeLabel('06:30'),
    ]).toEqual(['9:30 PM', '12:15 AM', '12:00 PM', '6:30 AM']);
  });
});
