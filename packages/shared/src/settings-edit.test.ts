import { describe, expect, it } from 'vitest';
import { boardSettingsDoc, settingsEditDoc } from './firestore.js';
import { PERSON_COLORS, SETTINGS_KEYS, settingsKeys } from './settings-keys.js';

const base = { by: 'board-pin', at: '2026-11-15T10:00:00Z', writeState: 'pending' as const };

describe('settingsEditDoc', () => {
  it.each(settingsKeys)('%s: accepts its ok samples and rejects its bad ones', (key) => {
    for (const value of SETTINGS_KEYS[key].ok)
      expect(settingsEditDoc.safeParse({ ...base, target: 'settings', key, value }).success).toBe(
        true,
      );
    for (const value of SETTINGS_KEYS[key].bad)
      expect(settingsEditDoc.safeParse({ ...base, target: 'settings', key, value }).success).toBe(
        false,
      );
  });

  it.each(settingsKeys.filter((k) => !('edit' in SETTINGS_KEYS[k])))(
    '%s: an ok edit value parses into a valid settings/board field',
    (key) => {
      const spec = SETTINGS_KEYS[key];
      const field = boardSettingsDoc.shape[spec.field];
      for (const value of spec.ok)
        expect(field.safeParse(spec.cell(value.trim())).success).toBe(true);
    },
  );

  it('accepts person colors only, and no unknown keys', () => {
    for (const value of PERSON_COLORS)
      expect(
        settingsEditDoc.safeParse({
          ...base,
          target: 'member',
          memberId: 'mem_leo',
          key: 'color',
          value,
        }).success,
      ).toBe(true);
    for (const e of [
      { target: 'member', memberId: 'mem_leo', key: 'color', value: '#ff0000' },
      { target: 'settings', key: 'theme', value: 'dark' },
    ])
      expect(settingsEditDoc.safeParse({ ...base, ...e }).success).toBe(false);
  });
});
