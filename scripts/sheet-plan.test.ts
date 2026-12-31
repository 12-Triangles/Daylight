import { sheetHeaders } from '@daylight/shared';
import { describe, expect, it } from 'vitest';
import {
  columnRules,
  DRIVE_FOLDERS,
  folderQuery,
  missingSettings,
  planTabs,
  savedSheetId,
  senderQuery,
  TABS,
} from './sheet-plan.js';

describe('sheet plan', () => {
  it('reads enum, bool and id rules off the schemas', () => {
    const rules = columnRules('Chores');
    expect(rules).toContainEqual({ col: 'chore_id', kind: 'unique' });
    expect(rules).toContainEqual({
      col: 'part_of_day',
      kind: 'enum',
      values: ['morning', 'afternoon', 'evening', 'any'],
    });
    expect(rules).toContainEqual({ col: 'origin', kind: 'enum', values: ['person', 'kida'] });
    expect(rules).toContainEqual({ col: 'active', kind: 'bool' });
    expect(rules).toContainEqual({ col: 'start_date', kind: 'text' });
    expect(columnRules('Family')).toContainEqual({ col: 'birth_date', kind: 'text' });
    expect(rules.find((r) => r.col === 'title')).toBeUndefined();
    const assignee = rules.find((r) => r.col === 'assignee');
    const shape = new RegExp(assignee?.kind === 'pattern' ? assignee.regex : '$^');
    for (const ok of ['mem_leo', '*', 'mem_leo, mem_mia']) expect(shape.test(ok)).toBe(true);
    for (const bad of ['', '*,mem_leo', 'mem leo']) expect(shape.test(bad)).toBe(false);
    expect(columnRules('Settings')).toEqual([{ col: 'key', kind: 'unique' }]);
  });

  it('every rule names a real column', () => {
    for (const t of TABS) for (const r of columnRules(t)) expect(sheetHeaders(t)).toContain(r.col);
  });

  it('creates missing tabs and only appends missing columns', () => {
    const all = Object.fromEntries(TABS.map((t) => [t, sheetHeaders(t)]));
    expect(planTabs(all, sheetHeaders)).toEqual({ addTabs: [], appendCols: {} });

    const rest: Partial<typeof all> = { ...all };
    delete rest['Family'];
    const reordered = { ...rest, Chores: ['title', 'chore_id', 'my_own_column'] };
    const plan = planTabs(reordered, sheetHeaders);
    expect(plan.addTabs).toEqual(['Family']);
    expect(plan.appendCols).toEqual({
      Chores: sheetHeaders('Chores').filter((h) => !['title', 'chore_id'].includes(h)),
    });
  });

  it('seeds only missing Settings keys, with defaults', () => {
    const all = missingSettings([]);
    expect(all.find((r) => r.key === 'timezone')?.value).toBe('America/Chicago');
    expect(all.find((r) => r.key === 'kida_dry_run')?.value).toBe('TRUE');
    expect(all.every((r) => r.note)).toBe(true);
    expect(missingSettings(all.map((r) => r.key))).toEqual([]);
    expect(missingSettings(['timezone']).some((r) => r.key === 'timezone')).toBe(false);
  });

  it('builds the Gmail import query', () => {
    expect(senderQuery('')).toBeUndefined();
    expect(senderQuery(' school.example , coach@example.com ,')).toBe(
      'from:(school.example OR coach@example.com)',
    );
  });
});

describe('Drive folders', () => {
  it('lists parents before children, one per drive_folder_* Setting', () => {
    const keys = DRIVE_FOLDERS.map((f) => f.key);
    for (const f of DRIVE_FOLDERS)
      if (f.parent) expect(keys.indexOf(f.parent)).toBeLessThan(keys.indexOf(f.key));
    expect(keys.filter((k) => k.startsWith('drive_folder_')).sort()).toEqual(
      missingSettings([])
        .map((r) => r.key)
        .filter((k) => k.startsWith('drive_folder_'))
        .sort(),
    );
  });

  it('reads the saved sheet id, treating a blank one as none', () => {
    expect(savedSheetId('A=1\nDAYLIGHT_SHEET_ID= abc \n')).toBe('abc');
    expect(savedSheetId('DAYLIGHT_SHEET_ID=\nA=1')).toBeUndefined();
    expect(savedSheetId('')).toBeUndefined();
  });

  it('escapes quotes in folder searches', () => {
    expect(folderQuery("Mia's", 'root')).toContain("name = 'Mia\\'s'");
    expect(folderQuery('Inbox', 'abc')).toContain("'abc' in parents");
  });
});
