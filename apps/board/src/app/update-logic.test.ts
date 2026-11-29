import { describe, expect, it } from 'vitest';
import { compareVersions, parseReleases, pendingReleases } from './update-logic';

const r = (version: string) => ({ version, notes: [`v${version} note`] });
const all = [r('1.3.0'), r('1.2.0'), r('1.1.0')];

describe('compareVersions', () => {
  it('compares numerically, not as text', () => {
    expect(compareVersions('1.10.0', '1.9.0')).toBeGreaterThan(0);
    expect(compareVersions('1.2', '1.2.0')).toBe(0);
    expect(compareVersions('0.9', '1.0')).toBeLessThan(0);
  });
});

describe('parseReleases', () => {
  it('sorts newest first', () => {
    expect(parseReleases(JSON.stringify([r('1.1.0'), r('1.3.0')])).map((x) => x.version)).toEqual([
      '1.3.0',
      '1.1.0',
    ]);
  });
  it('returns [] for bad JSON or a bad shape', () => {
    expect(parseReleases('')).toEqual([]);
    expect(parseReleases('{')).toEqual([]);
    expect(parseReleases(JSON.stringify([{ version: 'abc', notes: ['x'] }]))).toEqual([]);
  });
});

describe('pendingReleases', () => {
  it('is empty when the build is current', () => {
    expect(pendingReleases(all, '1.3.0', null)).toEqual([]);
    expect(pendingReleases([], '1.0.0', null)).toEqual([]);
  });
  it('lists every release newer than the build, so skipped notes carry over', () => {
    expect(pendingReleases(all, '1.1.0', null).map((x) => x.version)).toEqual(['1.3.0', '1.2.0']);
  });
  it('hides a skipped version until a newer one ships', () => {
    expect(pendingReleases(all.slice(1), '1.1.0', '1.2.0')).toEqual([]);
    expect(pendingReleases(all, '1.1.0', '1.2.0').map((x) => x.version)).toEqual([
      '1.3.0',
      '1.2.0',
    ]);
  });
});
