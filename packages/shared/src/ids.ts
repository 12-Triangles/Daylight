// Ids the board computes without pulling in zod (subpath export `@daylight/shared/ids`).

/** Completion-id owner for a shared chore: one doc per chore and day, whoever does it. */
export const SHARED = 'shared';

/**
 * Deterministic completion id: double taps and retries land on the same doc. `owner` is the
 * member id, or `SHARED` for a shared chore; then two boards tapping at once hit the same doc
 * and firestore.rules lets only the first create it. The doc's `memberId` is always the doer.
 */
export function completionId(date: string, taskId: string, owner: string, undoTs?: string): string {
  const base = `${date}_${taskId}_${owner}`;
  return undoTs ? `${base}_undo_${undoTs}` : base;
}

/**
 * A shared chore's completion ids go in rounds (firestore.rules): claim 0 is
 * `completionId(date, taskId, SHARED)`, claim n adds `_{n}`, and a claim's undo adds `_undo`.
 * The next tap after an undo is the next round's claim, open to anyone on the chore.
 */
export function sharedCompletionId(date: string, taskId: string, round: number, undo = false) {
  const claim = completionId(date, taskId, SHARED) + (round ? `_${round}` : '');
  return undo ? `${claim}_undo` : claim;
}

/** A Chores `assignee` of `*` or more than one id is shared (docs/data-model.md). */
export const isShared = (assignee: string): boolean => assignee === '*' || assignee.includes(',');

/** Who a chore is for: `*` is every member in `active`, otherwise the listed ids. */
export const assignees = (assignee: string, active: readonly string[]): string[] =>
  assignee === '*' ? [...active] : assignee.split(',');

/**
 * Where a shared chore stands on a day. `round` is the claim to undo when done, else the next
 * claim to write; `doneBy` is the doer's member id, or null while it's open.
 */
export interface SharedState {
  round: number;
  doneBy: string | null;
}

/**
 * Reads the claim rounds `sharedCompletionId` writes (`…_shared`, `…_shared_{n}`, each with an
 * `_undo`): the highest claimed round decides, and an undo on it opens the next round.
 * Keep in step with `sharedToggle` in firestore.rules (firestore.rules.test.ts checks both).
 */
export function sharedState(
  date: string,
  taskId: string,
  docs: readonly { id: string; memberId: string }[],
): SharedState {
  const base = sharedCompletionId(date, taskId, 0);
  const claims = new Map<number, string>();
  const undone = new Set<number>();
  for (const c of docs) {
    if (!c.id.startsWith(base)) continue;
    const m = /^(?:_([1-9]\d*))?(_undo)?$/.exec(c.id.slice(base.length));
    if (!m) continue;
    const n = Number(m[1] ?? 0);
    if (m[2]) undone.add(n);
    else claims.set(n, c.memberId);
  }
  if (!claims.size) return { round: 0, doneBy: null };
  const top = Math.max(...claims.keys());
  return undone.has(top)
    ? { round: top + 1, doneBy: null }
    : { round: top, doneBy: claims.get(top) ?? null };
}

/** One tap on a chore or routine: `done` is its state before the tap, which the tap flips. */
export interface CompletionTap {
  taskId: string;
  memberId: string;
  done: boolean;
  /** A shared chore, at the round `sharedState` reports. */
  shared?: { round: number };
}

/**
 * The completion id a tap writes at ISO time `at`. A shared chore claims `round` (or undoes it
 * when done). Otherwise the member's first doc that day is the bare id, and each later toggle
 * gets a timestamp suffix. `existing` may span several days; only `date`'s docs count.
 */
export function nextCompletionId(
  date: string,
  t: CompletionTap,
  existing: readonly { date: string; taskId: string; memberId: string }[],
  at: string,
): string {
  if (t.shared) return sharedCompletionId(date, t.taskId, t.shared.round, t.done);
  const prior = existing.some(
    (c) => c.date === date && c.taskId === t.taskId && c.memberId === t.memberId,
  );
  return completionId(date, t.taskId, t.memberId, prior ? at.replace(/[-:.]/g, '') : undefined);
}
