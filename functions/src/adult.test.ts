import { describe, expect, it } from 'vitest';
import { hashPin, LOCKOUT_MS, nextAttempts, verifyPin } from './adult.js';

describe('PIN hash', () => {
  it('verifies the right PIN and rejects others', () => {
    const stored = hashPin('2468');
    expect(verifyPin('2468', stored)).toBe(true);
    expect(verifyPin('2469', stored)).toBe(false);
    expect(verifyPin('2468', 'garbage')).toBe(false);
  });
});

describe('attempt limit', () => {
  it('locks for 15 min on the 5th wrong PIN and resets on success', () => {
    let s = { count: 0, lockedUntil: 0 };
    for (let i = 0; i < 4; i++) s = nextAttempts(s, false, 1000);
    expect(s).toEqual({ count: 4, lockedUntil: 0 });
    expect(nextAttempts(s, false, 1000)).toEqual({ count: 0, lockedUntil: 1000 + LOCKOUT_MS });
    expect(nextAttempts({ count: 3, lockedUntil: 0 }, true, 1000)).toEqual({
      count: 0,
      lockedUntil: 0,
    });
  });
});
