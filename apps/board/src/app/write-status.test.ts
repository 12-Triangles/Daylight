import { describe, expect, it } from 'vitest';
import { WriteStatus } from './write-status.js';

describe('WriteStatus', () => {
  it('passes an accepted write through', async () => {
    const s = new WriteStatus();
    expect(await s.track('a', Promise.resolve('ref'))).toBe('ref');
    expect(s.failed('a')).toBe(false);
  });

  it('records a refused write until the next write for that key', async () => {
    const s = new WriteStatus();
    expect(await s.track('a', Promise.reject(new Error('denied')))).toBe(false);
    expect(s.failed('a')).toBe(true);
    expect(s.failed('b')).toBe(false);
    const retry = s.track('a', Promise.resolve());
    expect(s.failed('a')).toBe(false);
    await retry;
  });

  it('folds in a write-back error and clears', () => {
    const s = new WriteStatus();
    expect(s.failed('a', 'error')).toBe(true);
    expect(s.failed('a', 'done')).toBe(false);
    s.fail('a');
    s.fail('b');
    s.forget('b');
    expect([s.failed('a'), s.failed('b')]).toEqual([true, false]);
    s.clear();
    expect(s.failed('a')).toBe(false);
  });
});
