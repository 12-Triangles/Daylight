import { describe, expect, it } from 'vitest';
import { clockOf, leftShare, newTimer, pauseTimer, startTimer, timeLeft } from './timer-logic.js';

describe('kid timer', () => {
  it('counts down, pauses and resumes', () => {
    const t0 = newTimer(5);
    expect(clockOf(timeLeft(t0, 0))).toBe('5:00');
    const run = startTimer(t0, 1000);
    expect(clockOf(timeLeft(run, 61_000))).toBe('4:00');
    const paused = pauseTimer(run, 61_000);
    expect(timeLeft(paused, 999_999)).toBe(240_000); // paused: time stands still
    const again = startTimer(paused, 100_000);
    expect(leftShare(again, 220_000)).toBeCloseTo(0.4);
    expect(timeLeft(again, 1e9)).toBe(0);
    expect(clockOf(1)).toBe('0:01');
    expect(clockOf(0)).toBe('0:00');
  });
});
