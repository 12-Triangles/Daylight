import { describe, expect, it } from 'vitest';
import { toUtcIso, zonedToUtc } from './time.js';

describe('time', () => {
  it('Chicago standard and daylight time', () => {
    expect(zonedToUtc('2026-11-14T09:00').toISOString()).toBe('2026-11-14T15:00:00.000Z');
    expect(zonedToUtc('2026-07-04T09:00:00').toISOString()).toBe('2026-07-04T14:00:00.000Z');
  });

  it('either side of the fall-back change', () => {
    expect(zonedToUtc('2026-10-31T23:00').toISOString()).toBe('2026-11-01T04:00:00.000Z');
    expect(zonedToUtc('2026-11-01T03:00').toISOString()).toBe('2026-11-01T09:00:00.000Z');
  });

  it('toUtcIso keeps explicit offsets and drops milliseconds', () => {
    expect(toUtcIso('2026-11-21T08:00:00-06:00')).toBe('2026-11-21T14:00:00Z');
    expect(toUtcIso('2026-11-21T08:00:00')).toBe('2026-11-21T14:00:00Z');
    expect(toUtcIso('2026-11-21T14:00:00.000Z')).toBe('2026-11-21T14:00:00Z');
  });

  it('rejects garbage', () => {
    expect(() => toUtcIso('soon')).toThrow();
  });
});
