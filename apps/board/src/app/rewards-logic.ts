// Pure logic for Rewards (T-26) inside Chores: a kid's catalog and the stars they can spend.
import type { RewardDoc, RewardRedemptionDoc } from '@daylight/shared';
import type { Completion } from './home-logic';

export type Reward = Pick<
  RewardDoc,
  'rewardId' | 'title' | 'starCost' | 'eligibleMembers' | 'icon'
>;
export type Redemption = Pick<RewardRedemptionDoc, 'memberId' | 'starCost' | 'at'> & { id: string };

/** Rewards this kid can see (no eligible members = every kid), cheapest first. */
export const kidRewards = (rewards: Reward[], memberId: string): Reward[] =>
  rewards
    .filter((r) => !r.eligibleMembers.length || r.eligibleMembers.includes(memberId))
    .sort((a, b) => a.starCost - b.starCost || a.title.localeCompare(b.title));

/** A `starBalances` doc as the board reads it; seed docs may lack `recentIds`. */
export type Balance = { balance: number; recentIds?: string[] };

/**
 * The stars to show a member: Functions' balance plus this board's completions and
 * redemptions it doesn't count yet. A Ledger entry's id is the completion or redemption id
 * (functions writeback/rows.ts), and the balance lists the recent ids it counts, so nothing
 * is counted twice whatever the clocks say. A local write shows in the listener at once and
 * leaves it if the rules refuse it, so a failed tap or redeem rolls itself back.
 */
export function starsShown(
  balance: Balance | undefined,
  memberId: string,
  completions: Pick<Completion, 'id' | 'taskId' | 'memberId' | 'undone'>[],
  starsOf: (taskId: string) => number,
  redemptions: Redemption[],
): number {
  const counted = new Set(balance?.recentIds ?? []);
  let stars = balance?.balance ?? 0;
  for (const c of completions)
    if (c.memberId === memberId && !counted.has(c.id))
      stars += c.undone ? -starsOf(c.taskId) : starsOf(c.taskId);
  for (const r of redemptions)
    if (r.memberId === memberId && !counted.has(r.id)) stars -= r.starCost;
  return stars;
}

/** taskId → stars, for `starsShown`, from the chores and routines a screen already loads. */
export const starsByTask = (items: { choreId?: string; routineId?: string; stars?: number }[]) => {
  const m = new Map(items.map((i) => [(i.choreId ?? i.routineId) as string, i.stars ?? 0]));
  return (taskId: string) => m.get(taskId) ?? 0;
};
