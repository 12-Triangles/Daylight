// Board device writes (architecture §3.2): completions (Home, Chores) and list items
// (Home, Lists). Functions writes them back to Google; the board never calls Google.
//
// Completions (Home and Chores). Completions are append-only: the first tap
// writes `{date}_{taskId}_{memberId}`, each later toggle a new doc with a timestamp
// suffix; the latest doc per task+member wins (home-logic doneMap). Functions writes
// them back to the Sheets Completions/Ledger tabs (architecture §3.2).
import {
  addDoc,
  collection,
  deleteField,
  doc,
  setDoc,
  updateDoc,
  type DocumentReference,
} from 'firebase/firestore';
import type { ProposedEventDoc, SettingsKey } from '@daylight/shared';
import { nextCompletionId } from '@daylight/shared/ids';
import { auth, db } from './firebase';
import type { Completion } from './home-logic';
import { WriteStatus } from './write-status';

/**
 * Per kind of write: which keys failed, for every screen that shows them (write-status.ts).
 * Completions are tracked by the Chore Day module (chore-day.svelte.ts), which owns the tap.
 */
export const listItemWrites = new WriteStatus(); // keyed by item id
export const settingsEditWrites = new WriteStatus(); // keyed by settings key or `member:{id}`
export const decisionWrites = new WriteStatus(); // keyed by importQueue item id

export interface Toggle {
  taskId: string;
  taskType: 'chore' | 'routine';
  memberId: string;
  /** Done before this tap; the tap flips it. */
  done: boolean;
  /** A shared chore (`sharedState` in @daylight/shared/ids); only its doer may tap it while done. */
  shared?: { round: number };
}

/**
 * Resolves when the server accepts; rejects when it refuses (rules). Offline writes queue.
 * A shared chore claims `round` (or undoes it when done); a lost race is refused by rules.
 */
export function writeCompletion(
  date: string,
  t: Toggle,
  completions: readonly Completion[],
): Promise<void> {
  const at = new Date().toISOString();
  const id = nextCompletionId(date, t, completions, at);
  return setDoc(doc(db, 'completions', id), {
    date,
    taskId: t.taskId,
    taskType: t.taskType,
    memberId: t.memberId,
    completedAt: at,
    by: device(),
    undone: t.done,
  });
}

/** Check or uncheck a list item; Functions patches the Google task (writeState → done/error). */
export function toggleItem(listId: string, itemId: string, checked: boolean): Promise<boolean> {
  const write = updateDoc(doc(db, `lists/${listId}/items/${itemId}`), {
    checked,
    updatedAt: new Date().toISOString(),
    writeState: 'pending',
    origin: device(),
  });
  return listItemWrites.track(
    itemId,
    write.then(() => true),
  );
}

/**
 * Add an item from the board. It gets a `local_…` id (time-sortable, plus randomness) until
 * the write-back replaces it with the Google Tasks id (docs/data-model.md §5).
 * Position "0…" sorts it to the top of its group until Tasks assigns a real one.
 */
export function addItem(listId: string, title: string, aisle?: string): Promise<void> {
  const id = `local_${Date.now().toString(36)}${crypto.randomUUID().slice(0, 8)}`;
  return setDoc(doc(db, `lists/${listId}/items/${id}`), {
    title,
    ...(aisle ? { aisle } : {}), // groups it on the board now; the write-back tags the task
    checked: false,
    position: '00000000000000000000',
    updatedAt: new Date().toISOString(),
    kidaOwned: false,
    writeState: 'pending',
    origin: device(),
  });
}

/** A board-added item whose Google Tasks insert hasn't landed yet (`addItem`'s id). */
export const isLocal = (itemId: string): boolean => itemId.startsWith('local_');

/** Which kind of device made a write: the board signs in anonymously, a phone with Google. */
const device = (): 'board' | 'phone' =>
  auth.currentUser?.isAnonymous === false ? 'phone' : 'board';

/**
 * Who an adult write says made it, as firestore.rules `adultBy` checks: the board's shared
 * PIN mode (anonymous auth), or a signed-in phone's own email (T-40 found phones sent
 * 'board-pin' and were refused).
 */
export function adultBy(): string {
  const user = auth.currentUser;
  return user && !user.isAnonymous && user.email ? user.email.toLowerCase() : 'board-pin';
}

/** An adult's Settings/Family change (T-29); a Functions trigger patches the sheet. */
export function writeSettingsEdit(
  edit:
    | {
        target: 'settings';
        key: SettingsKey;
        value: string;
      }
    | { target: 'member'; memberId: string; key: 'color'; value: string },
): Promise<DocumentReference | false> {
  const write = addDoc(collection(db, 'settingsEdits'), {
    ...edit,
    by: adultBy(),
    at: new Date().toISOString(),
    writeState: 'pending',
  });
  return settingsEditWrites.track(
    edit.target === 'member' ? `member:${edit.memberId}` : edit.key,
    write,
  );
}

/** An adult's calendar add or edit (T-22b); Functions writes it to Google (T-15). */
export function writeProposal(doc: Omit<ProposedEventDoc, 'eventId'>): Promise<unknown> {
  return addDoc(collection(db, 'proposedEvents'), { ...doc, createdBy: adultBy() });
}

/**
 * Redeem a reward behind the PIN (T-26). Append-only; Functions appends the Ledger −cost row
 * keyed by this doc's id, and the next Sheets sync lowers the balance.
 */
export function writeRedemption(memberId: string, rewardId: string, starCost: number) {
  const id = `rdm_${Date.now().toString(36)}${crypto.randomUUID().slice(0, 8)}`;
  return setDoc(doc(db, 'rewardRedemptions', id), {
    memberId,
    rewardId,
    starCost,
    at: new Date().toISOString(),
    by: device(),
  });
}

/**
 * An adult's Review decision (T-27); Functions applies it (T-15). Clearing the apply fields
 * is what lets a decision after a failed apply retry (firestore.rules `importQueue`).
 */
export function writeDecision(
  itemId: string,
  action: 'approve' | 'reject',
  edited?: Record<string, unknown>,
): Promise<boolean> {
  const write = updateDoc(doc(db, 'importQueue', itemId), {
    decision: {
      action,
      ...(edited ? { edited } : {}),
      by: adultBy(),
      at: new Date().toISOString(),
    },
    writeState: deleteField(),
    applyError: deleteField(),
    applyClaim: deleteField(),
  });
  return decisionWrites.track(
    itemId,
    write.then(() => true),
  );
}
