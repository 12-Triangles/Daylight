import { describe, expect, it } from 'vitest';
import {
  clockText,
  inSleepWindow,
  lagText,
  pairingCode,
  shortDate,
  weatherIcon,
} from './format.js';

describe('clockText', () => {
  it('shows home time as h:mm without AM/PM', () => {
    expect(clockText(new Date('2026-11-13T21:42:00Z'), 'America/Chicago')).toBe('3:42');
    expect(clockText(new Date('2026-11-13T18:05:00Z'), 'America/Chicago')).toBe('12:05');
  });
});

describe('shortDate', () => {
  it('shows the home-time date, which can differ from UTC', () => {
    expect(shortDate(new Date('2026-11-18T15:00:00Z'), 'America/Chicago')).toBe('Wed, Nov 18');
    // 03:30 UTC Thursday is still Wednesday evening in Chicago.
    expect(shortDate(new Date('2026-11-19T03:30:00Z'), 'America/Chicago')).toBe('Wed, Nov 18');
  });
});

describe('weatherIcon', () => {
  it('maps WMO codes to Lucide names', () => {
    expect([0, 2, 3, 45, 53, 63, 81, 75, 86, 95].map(weatherIcon)).toEqual([
      'sun',
      'cloud-sun',
      'cloud',
      'cloud-fog',
      'cloud-drizzle',
      'cloud-rain',
      'cloud-rain',
      'cloud-snow',
      'cloud-snow',
      'cloud-lightning',
    ]);
  });
});

describe('lagText', () => {
  const now = Date.parse('2026-11-13T21:42:00Z');
  it('stays hidden up to 15 min, then counts minutes and hours', () => {
    expect(lagText(null, now)).toBeNull();
    expect(lagText(now - 15 * 60_000, now)).toBeNull();
    expect(lagText(now - 18 * 60_000, now)).toBe('18 min');
    expect(lagText(now - 130 * 60_000, now)).toBe('2 h');
  });
});

describe('pairingCode', () => {
  it('is the first 6 uid characters, upper-cased', () => {
    expect(pairingCode('abc12xYZ789')).toBe('ABC12X');
  });
});

describe('inSleepWindow', () => {
  const at = (hm: string) => Date.parse(`2026-11-13T${hm}:00-06:00`); // Chicago CST
  const tz = 'America/Chicago';
  it('handles a window that wraps midnight', () => {
    const w = { start: '21:30', end: '06:30' };
    expect(
      ['21:29', '21:30', '23:59', '00:00', '06:29', '06:30', '12:00'].map((t) =>
        inSleepWindow(at(t), tz, w),
      ),
    ).toEqual([false, true, true, true, true, false, false]);
  });
  it('handles a same-day window and an empty one', () => {
    expect(inSleepWindow(at('13:00'), tz, { start: '12:30', end: '14:00' })).toBe(true);
    expect(inSleepWindow(at('14:00'), tz, { start: '12:30', end: '14:00' })).toBe(false);
    expect(inSleepWindow(at('13:00'), tz, { start: '13:00', end: '13:00' })).toBe(false);
  });
});
