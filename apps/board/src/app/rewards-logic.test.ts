import { describe, expect, it } from 'vitest';
import { kidRewards, starsByTask, starsShown, type Reward } from './rewards-logic.js';

const reward = (rewardId: string, starCost: number, eligibleMembers: string[] = []): Reward => ({
  rewardId,
  title: rewardId,
  starCost,
  eligibleMembers,
});

describe('rewards', () => {
  it('shows a kid their rewards, cheapest first', () => {
    const all = [reward('b', 20), reward('a', 5, ['mem_leo']), reward('c', 10, ['mem_mia'])];
    expect(kidRewards(all, 'mem_mia').map((r) => r.rewardId)).toEqual(['c', 'b']);
  });

  it('adds only completions and redemptions the balance does not count yet', () => {
    const balance = { balance: 10, recentIds: ['cmp_synced', 'rdm_synced'] };
    const done = (id: string, taskId: string, memberId = 'mem_mia', undone = false) => ({
      id,
      taskId,
      memberId,
      undone,
    });
    const completions = [
      done('cmp_synced', 'chr_a'), // already in the balance
      done('cmp_new', 'chr_a'), // +2
      done('cmp_undo', 'chr_b', 'mem_mia', true), // −3
      done('cmp_leo', 'chr_a', 'mem_leo'),
      done('cmp_nostars', 'chr_none'),
    ];
    const reds = [
      { id: 'rdm_synced', memberId: 'mem_mia', starCost: 5, at: '2026-11-17T11:59:00Z' },
      { id: 'rdm_new', memberId: 'mem_mia', starCost: 4, at: '2026-11-17T12:01:00Z' },
      { id: 'rdm_leo', memberId: 'mem_leo', starCost: 3, at: '2026-11-17T12:01:00Z' },
    ];
    const starsOf = starsByTask([
      { choreId: 'chr_a', stars: 2 },
      { routineId: 'chr_b', stars: 3 },
      { choreId: 'chr_none' },
    ]);
    expect(starsShown(balance, 'mem_mia', completions, starsOf, reds)).toBe(10 + 2 - 3 - 4);
  });

  it('counts everything local when there is no balance doc or no recentIds yet', () => {
    const starsOf = () => 2;
    const c = [{ id: 'cmp_1', taskId: 't', memberId: 'mem_mia', undone: false }];
    expect(starsShown(undefined, 'mem_mia', c, starsOf, [])).toBe(2);
    expect(starsShown({ balance: 5 }, 'mem_mia', c, starsOf, [])).toBe(7);
  });
});
