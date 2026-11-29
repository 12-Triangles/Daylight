import { describe, expect, it } from 'vitest';
import { idleReturn, screensaverRuns, updateAllowed, type Claim } from './screen-logic.js';
import { saverChoice } from './settings-logic.js';
import { newTimer, pauseTimer, startTimer, type Timer } from './timer-logic.js';

const none = new Set<Claim>();
const only = (c: Claim): Set<Claim> => new Set([c]);

describe('screensaverRuns', () => {
  const now = Date.parse('2026-11-18T20:00:00Z');
  const base = {
    choice: saverChoice(null, []),
    now,
    touchedAt: now - 3 * 60_000,
    nightDim: false,
    claims: new Set<Claim>(),
    timers: [] as Timer[],
    photoCount: 2,
  };

  it('runs after the idle minutes unless off, paused, dimmed, held or photo-less', () => {
    expect(screensaverRuns(base)).toBe(true);
    expect(screensaverRuns({ ...base, touchedAt: now - 60_000 })).toBe(false);
    expect(screensaverRuns({ ...base, choice: { ...base.choice, enabled: false } })).toBe(false);
    expect(screensaverRuns({ ...base, choice: { ...base.choice, minutes: 0 } })).toBe(false);
    expect(screensaverRuns({ ...base, choice: { ...base.choice, pausedUntil: now + 1 } })).toBe(
      false,
    );
    expect(screensaverRuns({ ...base, choice: { ...base.choice, pausedUntil: now } })).toBe(true);
    expect(screensaverRuns({ ...base, nightDim: true })).toBe(false);
    expect(screensaverRuns({ ...base, claims: new Set<Claim>(['kid-timer']) })).toBe(false);
    expect(screensaverRuns({ ...base, photoCount: 0 })).toBe(false);
  });

  it('holds off while the Cooking view keeps the screen on, however long it has been', () => {
    const long = { ...base, touchedAt: now - 3 * 60 * 60_000 };
    expect(screensaverRuns({ ...long, claims: new Set<Claim>(['cooking']) })).toBe(false);
    expect(screensaverRuns({ ...long, claims: new Set<Claim>(['sheet']) })).toBe(true); // closed or switched off
  });

  it('waits while a kitchen timer runs, comes down when one rings, ignores paused ones', () => {
    const running = startTimer(newTimer(5), now - 60_000);
    const ringing = startTimer(newTimer(1), now - 2 * 60_000);
    const paused = pauseTimer(running, now);
    expect(screensaverRuns({ ...base, timers: [running] })).toBe(false);
    expect(screensaverRuns({ ...base, timers: [ringing] })).toBe(false);
    expect(screensaverRuns({ ...base, timers: [paused] })).toBe(true);
  });
});

describe('idleReturn', () => {
  it('locks and goes Home on a normal screen', () => {
    expect(idleReturn({ claims: none, path: '/chores', cookingOpen: false })).toEqual({
      home: true,
    });
    expect(idleReturn({ claims: only('sheet'), path: '/calendar', cookingOpen: false })).toEqual({
      home: true,
    });
  });

  it('locks but stays in kid mode, where only the PIN leaves', () => {
    expect(
      idleReturn({ claims: only('kid-timer'), path: '/kid/mem_leo', cookingOpen: false }),
    ).toEqual({ home: false });
  });

  it('does nothing while Cooking keeps the screen on; locks but stays once switched off', () => {
    expect(idleReturn({ claims: only('cooking'), path: '/meals', cookingOpen: true })).toBeNull();
    expect(idleReturn({ claims: none, path: '/meals', cookingOpen: true })).toEqual({
      home: false,
    });
  });
});

describe('updateAllowed', () => {
  const free = { claims: none, kid: false, cookingOpen: false, covered: false };

  it('shows only when nothing uses or covers the screen', () => {
    expect(updateAllowed(free)).toBe(true);
    expect(updateAllowed({ ...free, kid: true })).toBe(false);
    expect(updateAllowed({ ...free, cookingOpen: true })).toBe(false);
    expect(updateAllowed({ ...free, claims: only('sheet') })).toBe(false);
    expect(updateAllowed({ ...free, covered: true })).toBe(false);
  });
});
