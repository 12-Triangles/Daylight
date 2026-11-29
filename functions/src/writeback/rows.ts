// Pure part of write-back (docs/architecture.md §3.2): Firestore device docs → the Sheets
// rows they append, plus the retry policy shared by every trigger. Unit-tested directly.
import type { CompletionDoc, RewardRedemptionDoc } from '@daylight/shared';
import type { Row } from '../google/sheets.ts';

/**
 * A completion's Completions row, and its Ledger row when the task earns stars. The Ledger
 * `entry_id` is the completion id, so a retry finds it and doesn't pay twice. An undo row
 * (`undone`) takes the stars back.
 */
export function completionRows(
  id: string,
  c: CompletionDoc,
  stars: number,
): { completion: Row; ledger?: Row } {
  const completion: Row = {
    completion_id: id,
    date: c.date,
    task_id: c.taskId,
    task_type: c.taskType,
    member_id: c.memberId,
    completed_at: c.completedAt,
    by: c.by,
    undone: c.undone ? 'TRUE' : 'FALSE',
  };
  if (stars <= 0) return { completion };
  return {
    completion,
    ledger: {
      entry_id: id,
      ts: c.completedAt,
      member_id: c.memberId,
      delta: String(c.undone ? -stars : stars),
      reason: c.taskType,
      ref_id: id,
    },
  };
}

/** A redemption's Ledger row; the redemption id is the entry id (idempotency). */
export function redemptionRow(id: string, r: RewardRedemptionDoc): Row {
  return {
    entry_id: id,
    ts: r.at,
    member_id: r.memberId,
    delta: String(-r.starCost),
    reason: 'redeem',
    ref_id: r.rewardId,
  };
}

/** Give up retrying after this; the doc is marked `error` so an adult sees it (§3.2). */
export const RETRY_WINDOW_MS = 60 * 60_000;

/**
 * A failure that a retry can't fix: a 4xx other than 408/429 (the task was deleted in
 * Google, bad data). Those are marked `error` at once instead of retried for an hour.
 */
export function isPermanent(err: unknown): boolean {
  const e = err as { status?: unknown; code?: unknown; response?: { status?: unknown } } | null;
  const status = Number(e?.response?.status ?? e?.status ?? e?.code);
  return status >= 400 && status < 500 && status !== 408 && status !== 429;
}
