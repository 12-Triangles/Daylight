import { describe, expect, it } from 'vitest';
import { alertsCard, installMode, isIos, isStandalone, type PushEnv } from './push-logic';

const base: PushEnv = {
  hasKey: true,
  supported: true,
  ios: false,
  standalone: false,
  permission: 'default',
  dismissed: false,
};

describe('alertsCard', () => {
  it('asks once push can work, and hides once on, dismissed or unconfigured', () => {
    expect(alertsCard(base)).toBe('ask');
    expect(alertsCard({ ...base, permission: 'granted' })).toBe('none');
    expect(alertsCard({ ...base, permission: 'denied' })).toBe('blocked');
    expect(alertsCard({ ...base, dismissed: true })).toBe('none');
    expect(alertsCard({ ...base, hasKey: false })).toBe('none');
    expect(alertsCard({ ...base, supported: false })).toBe('none');
  });

  it('leaves iOS Safari to the install banner, then asks from the Home Screen', () => {
    const ios = { ...base, ios: true, supported: false };
    expect(alertsCard(ios)).toBe('none');
    expect(alertsCard({ ...ios, standalone: true, supported: true })).toBe('ask');
  });
});

describe('isIos', () => {
  it('spots iPhones and iPadOS posing as a Mac', () => {
    expect(isIos('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', 'iPhone', 5)).toBe(true);
    expect(isIos('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'MacIntel', 5)).toBe(true);
    expect(isIos('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'MacIntel', 0)).toBe(false);
    expect(isIos('Mozilla/5.0 (Linux; Android 14; Pixel 8)', 'Linux armv8l', 5)).toBe(false);
  });
});

describe('installMode', () => {
  const tab = { standalone: false, ios: false, canPrompt: false };
  it('offers Install once Chrome hands over its prompt', () => {
    expect(installMode({ ...tab, canPrompt: true })).toBe('prompt');
    expect(installMode(tab)).toBe('none'); // no prompt yet, or a browser without one
  });
  it('shows the Share steps on iOS', () => {
    expect(installMode({ ...tab, ios: true })).toBe('ios');
  });
  it('hides once installed', () => {
    expect(installMode({ standalone: true, ios: true, canPrompt: false })).toBe('none');
    expect(installMode({ standalone: true, ios: false, canPrompt: true })).toBe('none');
  });
});

describe('isStandalone', () => {
  it('trusts either signal', () => {
    expect(isStandalone(true, false)).toBe(true); // iOS Home Screen
    expect(isStandalone(undefined, true)).toBe(true); // installed Chrome app
    expect(isStandalone(false, false)).toBe(false);
    expect(isStandalone(undefined, false)).toBe(false);
  });
});
