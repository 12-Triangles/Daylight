import { describe, expect, it } from 'vitest';
import { checkDryRun, KIDA_JOBS, type DryRunInput } from './kida-check-plan.ts';

const since = '2026-11-17T12:00:00Z';
const runs = KIDA_JOBS.map((j, n) => ({
  log_id: `log_${n}`,
  ts: '2026-11-17T12:05:00Z',
  action: `run:${j}`,
  outcome: 'dry_run',
  actor: 'kida',
}));
const clean = (): DryRunInput => ({
  since,
  settings: [
    { key: 'kida_enabled', value: 'TRUE' },
    { key: 'kida_dry_run', value: 'true' },
  ],
  log: [
    ...runs,
    {
      log_id: 'log_old',
      ts: '2026-11-01T00:00:00Z',
      action: 'events.upsert',
      outcome: 'written',
      actor: 'kida',
    },
  ],
  importQueue: [{ item_id: 'imq_old', created_at: '2026-11-10T00:00:00Z' }],
  owned: { Recipes: [{ recipe_id: 'rcp_1', origin: 'person' }] },
  kidaEvents: [],
  kidaTasks: [],
  sent: 0,
});

describe('KIDA dry-run check', () => {
  it('passes when every job ran and only dry_run rows were written', () => {
    const r = checkDryRun(clean());
    expect(r.problems).toEqual([]);
    expect(r.rows).toBe(KIDA_JOBS.length); // the old row is before `since`
    expect(r.ran['checks']).toBe(1);
  });

  it('counts what each dry-run item would have done', () => {
    const i = clean();
    i.log.push(
      {
        log_id: 'a',
        ts: '2026-11-17T12:06:00Z',
        action: 'events.insert',
        outcome: 'dry_run',
        actor: 'kida',
      },
      {
        log_id: 'b',
        ts: '2026-11-17T12:06:00Z',
        action: 'events.insert',
        outcome: 'dry_run',
        actor: 'kida',
      },
      {
        log_id: 'c',
        ts: '2026-11-17T12:06:00Z',
        action: 'settings.update',
        outcome: 'written',
        actor: 'adult',
      },
    );
    const r = checkDryRun(i);
    expect(r.actions).toEqual({ 'events.insert': 2 });
    expect(r.problems).toEqual([]); // an adult-asked Settings change isn't KIDA's write
  });

  it('flags missing jobs, real writes and side effects', () => {
    const i = clean();
    i.settings = [
      { key: 'kida_enabled', value: 'TRUE' },
      { key: 'kida_dry_run', value: 'FALSE' },
    ];
    i.log = [
      ...runs.slice(1),
      {
        log_id: 'log_w',
        ts: '2026-11-17T12:06:00Z',
        action: 'lists.add',
        outcome: 'written',
        actor: 'kida',
      },
    ];
    i.importQueue.push({ item_id: 'imq_new', created_at: '2026-11-17T12:07:00Z' });
    i.owned = { MealPlan: [{ meal_id: '2026-11-18_dinner', origin: 'KIDA' }] };
    i.kidaEvents = ['calendar_id_family/ev1'];
    i.kidaTasks = ['Grocery/Milk'];
    i.sent = 2;
    const p = checkDryRun(i).problems.join('\n');
    for (const bit of [
      'kida_dry_run is not TRUE',
      'No run:email_import',
      'log_w (lists.add) has outcome=written',
      'imq_new',
      'MealPlan has 1',
      'ev1',
      'Grocery/Milk',
      '2 email(s)',
    ])
      expect(p).toContain(bit);
  });
});
