import { describe, expect, it } from 'vitest';
import { SHARED, assignees, completionId, isShared, sharedCompletionId } from './firestore.js';
import { parseSheetRow, SHEET_TABS, sheetHeaders, type SheetTab } from './sheets.js';

// Headers exactly as docs/data-model.md §1 lists them, in order.
const DOC_HEADERS: Record<SheetTab, string> = {
  Family: 'member_id name color avatar calendar_id is_kid birth_date sort active email',
  Chores: 'chore_id title assignee recurrence start_date part_of_day stars icon active origin',
  Routines: 'routine_id title assignee part_of_day order days stars icon active origin',
  Completions: 'completion_id date task_id task_type member_id completed_at by undone',
  Inventory: 'inventory_id title quantity unit replacement_level staple active',
  Rewards: 'reward_id title star_cost eligible_members icon active origin',
  Ledger: 'entry_id ts member_id delta reason ref_id note',
  Recipes: 'recipe_id name source_url ingredients steps tags prep_minutes drive_file_id origin',
  MealPlan: 'meal_id date slot recipe_id title cook calendar_event_id origin',
  Habits: 'habit_id member_id title target_per_week icon active origin',
  ImportQueue:
    'item_id created_at kind source source_snippet extracted_json target_ref confidence reason status decided_by decided_at result_ref',
  Settings: 'key value note',
  KIDA_Log: 'log_id ts action target before after source idempotency_key outcome actor',
};

describe('sheet tabs', () => {
  it.each(Object.keys(SHEET_TABS) as SheetTab[])('%s headers match the data model', (tab) => {
    expect(sheetHeaders(tab).join(' ')).toBe(DOC_HEADERS[tab]);
  });

  it('parses the data-model example chore from raw cells', () => {
    const row = parseSheetRow('Chores', {
      chore_id: 'chr_01JD3Q',
      title: 'Set the table',
      assignee: 'mem_leo',
      recurrence: 'FREQ=DAILY;BYDAY=MO,TU,WE,TH,FR',
      start_date: '2026-11-01',
      part_of_day: 'evening',
      stars: '2',
      icon: 'utensils',
      active: 'TRUE',
      origin: '',
    });
    expect(row).toMatchObject({ stars: 2, active: true, origin: 'person', partOfDay: 'evening' });
  });

  it('parses UNFORMATTED_VALUE cells (numbers, booleans) the same way', () => {
    const row = parseSheetRow('Rewards', {
      reward_id: 'rwd_1',
      title: 'Pick Friday movie',
      star_cost: 10,
      eligible_members: 'mem_mia, mem_leo',
      icon: '',
      active: true,
      origin: 'kida',
    });
    expect(row).toMatchObject({
      starCost: 10,
      eligibleMembers: ['mem_mia', 'mem_leo'],
      icon: undefined,
    });
  });

  it('parses JSON cells and defaults', () => {
    const recipe = parseSheetRow('Recipes', {
      recipe_id: 'rcp_1',
      name: 'Tacos',
      ingredients: '[{"item":"black beans","qty":"2 cans","aisle":"canned"}]',
      steps: 'Cook.',
      tags: '',
    });
    expect(recipe.ingredients[0]?.aisle).toBe('canned');
    expect(recipe.tags).toEqual([]);
    const routine = parseSheetRow('Routines', {
      routine_id: 'rtn_1',
      title: 'Brush teeth',
      assignee: 'mem_mia',
      part_of_day: 'morning',
      order: 1,
      active: true,
    });
    expect(routine).toMatchObject({ days: 'FREQ=DAILY', stars: 0 });
  });

  it('rejects bad rows', () => {
    const base = {
      chore_id: 'chr_1',
      title: 'x',
      assignee: 'mem_1',
      start_date: '2026-11-01',
      stars: 1,
      active: true,
    };
    expect(() => parseSheetRow('Chores', { ...base, recurrence: 'every day' })).toThrow();
    expect(() => parseSheetRow('Chores', { ...base, chore_id: '' })).toThrow();
    expect(() => parseSheetRow('Chores', { ...base, stars: 'two' })).toThrow();
    expect(parseSheetRow('Chores', { ...base, stars: '' })).toMatchObject({ stars: 0 }); // blank = none
    expect(() => parseSheetRow('Chores', { ...base, active: 'yes' })).toThrow();
    expect(() =>
      parseSheetRow('Recipes', { recipe_id: 'r', name: 'n', ingredients: '[oops', steps: '' }),
    ).toThrow();
    expect(() =>
      parseSheetRow('MealPlan', {
        meal_id: '2026-11-16_dinner',
        date: '2026-11-16',
        slot: 'dinner',
      }),
    ).toThrow(/recipe_id or a title/);
  });

  it('completion ids are deterministic', () => {
    expect(completionId('2026-11-13', 'chr_01JD3Q', 'mem_leo')).toBe(
      '2026-11-13_chr_01JD3Q_mem_leo',
    );
    expect(completionId('2026-11-13', 'chr_1', 'mem_leo', '1731540130')).toBe(
      '2026-11-13_chr_1_mem_leo_undo_1731540130',
    );
    expect(completionId('2026-11-13', 'chr_1', SHARED)).toBe('2026-11-13_chr_1_shared');
    expect(sharedCompletionId('2026-11-13', 'chr_1', 0)).toBe('2026-11-13_chr_1_shared');
    expect(sharedCompletionId('2026-11-13', 'chr_1', 0, true)).toBe('2026-11-13_chr_1_shared_undo');
    expect(sharedCompletionId('2026-11-13', 'chr_1', 2)).toBe('2026-11-13_chr_1_shared_2');
  });

  it('parses shared chore assignees', () => {
    const chore = (assignee: string) =>
      parseSheetRow('Chores', {
        chore_id: 'chr_1',
        title: 'Dishes',
        assignee,
        start_date: '2026-11-01',
        active: 'TRUE',
      }).assignee;
    expect(chore(' mem_leo ')).toBe('mem_leo');
    expect(chore('mem_leo, mem_mia,')).toBe('mem_leo,mem_mia');
    expect(chore('*')).toBe('*');
    for (const bad of ['', '*,mem_leo', 'mem leo']) expect(() => chore(bad)).toThrow();
    expect(isShared('mem_leo')).toBe(false);
    expect(isShared('mem_leo,mem_mia')).toBe(true);
    expect(isShared('*')).toBe(true);
    expect(assignees('*', ['mem_leo', 'mem_alex'])).toEqual(['mem_leo', 'mem_alex']);
    expect(assignees('mem_leo,mem_mia', [])).toEqual(['mem_leo', 'mem_mia']);
  });
});
