import { describe, expect, it } from 'vitest';
import { alertFor, rawEmail, reminderBody } from './notify-model.js';

describe('notify model', () => {
  it('alerts only on a change into auth_failed, or write-back giving up', () => {
    expect(alertFor('calendars', 'ok', 'auth_failed')).toMatchObject({
      kind: 'google_auth',
      email: false,
    });
    expect(alertFor('calendars', 'auth_failed', 'auth_failed')).toBeUndefined();
    expect(alertFor('writeback', 'ok', 'lagging')).toMatchObject({
      kind: 'writeback_stuck',
      email: true,
    });
    expect(alertFor('sheets', 'ok', 'lagging')).toBeUndefined(); // heals on the next run
    expect(alertFor('writeback', 'lagging', 'ok')).toBeUndefined();
    expect(alertFor('weather', undefined, 'ok')).toBeUndefined();
  });

  it('builds a UTF-8 email Gmail accepts as raw', () => {
    const raw = rawEmail(['a@example.com', 'b@example.com'], 'didn’t', 'Body');
    const text = Buffer.from(raw, 'base64url').toString();
    expect(raw).not.toMatch(/[+/=]/);
    expect(text).toContain('To: a@example.com, b@example.com\r\n');
    expect(text).toContain(`Subject: =?UTF-8?B?${Buffer.from('didn’t').toString('base64')}?=`);
    expect(text.endsWith('\r\n\r\nBody')).toBe(true);
  });

  it('says when and where the reminded event is', () => {
    const now = new Date('2026-11-20T22:00:00Z'); // 4:00 PM Chicago
    const at = (min: number) => now.getTime() + min * 60e3;
    expect(reminderBody({ startMs: at(30), location: ' Y pool ' }, now, 'America/Chicago')).toBe(
      '4:30 PM · in 30 min · Y pool',
    );
    expect(reminderBody({ startMs: at(120) }, now, 'America/Chicago')).toBe('6:00 PM · in 2 hr');
    expect(reminderBody({ startMs: at(2 * 1440) }, now, 'America/Chicago')).toBe(
      'Sun 4:00 PM · in 2 days',
    );
  });
});
