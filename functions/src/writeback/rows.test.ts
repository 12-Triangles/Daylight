import { describe, expect, it } from 'vitest';
import { completionRows, isPermanent, redemptionRow } from './rows.js';

const done = {
  date: '2026-11-16',
  taskId: 'chr_1',
  taskType: 'chore' as const,
  memberId: 'mem_mia',
  completedAt: '2026-11-16T07:30:00-06:00',
  by: 'board' as const,
  undone: false,
};

describe('write-back rows', () => {
  it('pays stars for a completion and takes them back on undo', () => {
    const first = completionRows('2026-11-16_chr_1_mem_mia', done, 2);
    expect(first.completion).toMatchObject({
      completion_id: '2026-11-16_chr_1_mem_mia',
      undone: 'FALSE',
    });
    expect(first.ledger).toMatchObject({
      entry_id: '2026-11-16_chr_1_mem_mia',
      delta: '2',
      reason: 'chore',
    });

    const undo = completionRows('2026-11-16_chr_1_mem_mia_undo_x', { ...done, undone: true }, 2);
    expect(undo.completion.undone).toBe('TRUE');
    expect(undo.ledger?.delta).toBe('-2');
  });

  it('credits a shared chore’s stars to whoever did it', () => {
    const shared = completionRows('2026-11-16_chr_1_shared', { ...done, memberId: 'mem_leo' }, 2);
    expect(shared.ledger).toMatchObject({
      entry_id: '2026-11-16_chr_1_shared',
      member_id: 'mem_leo',
      delta: '2',
    });
  });

  it('skips the Ledger for tasks without stars', () => {
    expect(completionRows('id', done, 0).ledger).toBeUndefined();
  });

  it('turns a redemption into a negative Ledger row keyed by its id', () => {
    expect(
      redemptionRow('rdm_1', {
        memberId: 'mem_mia',
        rewardId: 'rwd_movie',
        starCost: 10,
        at: '2026-11-16T19:00:00-06:00',
        by: 'board',
      }),
    ).toEqual({
      entry_id: 'rdm_1',
      ts: '2026-11-16T19:00:00-06:00',
      member_id: 'mem_mia',
      delta: '-10',
      reason: 'redeem',
      ref_id: 'rwd_movie',
    });
  });

  it('retries throttling and server errors, not client errors', () => {
    expect(isPermanent({ response: { status: 404 } })).toBe(true);
    expect(isPermanent({ code: 400 })).toBe(true);
    expect(isPermanent({ response: { status: 429 } })).toBe(false);
    expect(isPermanent({ response: { status: 503 } })).toBe(false);
    expect(isPermanent(new Error('socket hang up'))).toBe(false);
  });
});
