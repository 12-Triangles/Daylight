import { describe, expect, it } from 'vitest';
import { icsKey, idempotencyKey, normalizeStart, normalizeTitle } from './idempotency.js';

// Expected hashes computed independently with `printf … | shasum -a 256`.
describe('idempotency keys', () => {
  it('normalizes title and start', () => {
    expect(normalizeTitle('  Mia –  Swim\tMeet ')).toBe('mia – swim meet');
    expect(normalizeStart('2026-11-21T08:00:00-06:00')).toBe('2026-11-21T14:00:00Z');
    expect(normalizeStart('2026-11-21')).toBe('2026-11-21');
  });

  it('matches the documented formula', async () => {
    const key = await idempotencyKey(
      'gmail:18c2f',
      'Mia – Swim meet',
      normalizeStart('2026-11-21T08:00:00-06:00'),
    );
    expect(key).toBe('c96c197ccae202f1534d738ffb85b4b4e4352e2ad5b2dbb121bf3d9f785e1e1a');
  });

  it('same event written with a different offset or casing dedupes', async () => {
    const a = await idempotencyKey(
      'gmail:1',
      'Swim meet',
      normalizeStart('2026-11-21T08:00:00-06:00'),
    );
    const b = await idempotencyKey(
      'gmail:1',
      ' swim  MEET',
      normalizeStart('2026-11-21T14:00:00Z'),
    );
    expect(a).toBe(b);
  });

  it('ICS keys on the UID', async () => {
    expect(await icsKey('school', 'uid-1@x')).toBe(
      'd2f8cfc476c7abb130e89e4246b3a4da92f712e254c9e794b58c4e88ebb68350',
    );
  });
});
