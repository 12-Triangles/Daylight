import { describe, expect, it } from 'vitest';
import {
  addTimer,
  isRinging,
  isRunning,
  loadTimers,
  MAX_TIMERS,
  saveTimers,
  type ClockTimer,
} from './clock-timers.js';
import { pauseTimer } from './timer-logic.js';

const now = Date.parse('2026-11-18T20:00:00Z');

describe('clock timers', () => {
  it('starts running, caps at three and clamps minutes', () => {
    let list = addTimer([], 5, '  Pasta ', now);
    const [pasta] = list as [ClockTimer];
    expect(pasta).toMatchObject({ label: 'Pasta', totalMs: 300_000, endsAt: now + 300_000 });
    expect(isRunning(pasta, now + 299_999)).toBe(true);
    expect(isRinging(pasta, now + 300_000)).toBe(true);
    list = addTimer(addTimer(list, 0, '', now), 500, '', now);
    expect(list.map((t) => t.totalMs / 60_000)).toEqual([5, 1, 99]);
    expect(addTimer(list, 3, '', now)).toHaveLength(MAX_TIMERS);
    expect(new Set(list.map((t) => t.id)).size).toBe(3);
  });

  it('survives a reload: save then load gives the same timers, paused ones included', () => {
    const [eggs, other] = addTimer(addTimer([], 3, 'Eggs', now), 10, '', now) as [
      ClockTimer,
      ClockTimer,
    ];
    const list = [eggs, { ...other, ...pauseTimer(other, now + 60_000) }];
    expect(loadTimers(saveTimers(list))).toEqual(list);
  });

  it('drops bad storage instead of breaking the board', () => {
    expect(loadTimers(null)).toEqual([]);
    expect(loadTimers('not json')).toEqual([]);
    expect(loadTimers('{"a":1}')).toEqual([]);
    const [good] = addTimer([], 1, '', now) as [ClockTimer];
    const raw = JSON.stringify([good, { ...good, endsAt: 'soon' }, null, { id: 'x' }]);
    expect(loadTimers(raw)).toEqual([good]);
  });
});
