// Pure part of syncTasks: Google Tasks lists and tasks → `lists/{listId}` and
// `lists/{listId}/items/{taskId}` docs (docs/data-model.md §3, §5). Unit-tested directly.
import type { tasks_v1 } from '@googleapis/tasks';
import type { DocData } from './sheets-model.ts';

export const GROCERY = 'Grocery';
export const FAMILY_TODO = 'Family To-Do';
const ADULT_PREFIX = 'To-Do · ';
/** Completed items older than this drop out of Firestore (they stay in Google Tasks). */
export const CHECKED_DAYS = 7;

export interface Member {
  id: string;
  name: string;
  isKid: boolean;
}

/**
 * `lists/{id}` for the Daylight lists only, matched by exact name; a person's other Google
 * lists are ignored. Adult lists show the person's name, as the board's switcher expects.
 */
export function listDoc(list: tasks_v1.Schema$TaskList, members: Member[]): DocData | undefined {
  const title = list.title ?? '';
  if (title === GROCERY) return { title, kind: 'grocery' };
  if (title === FAMILY_TODO) return { title, kind: 'family' };
  if (!title.startsWith(ADULT_PREFIX)) return undefined;
  const name = title.slice(ADULT_PREFIX.length).trim();
  if (!name) return undefined;
  const member = members.find((m) => !m.isKid && m.name.toLowerCase() === name.toLowerCase());
  return member
    ? { title: name, kind: 'adult', memberId: member.id }
    : { title: name, kind: 'adult' };
}

// `aisle:produce` and `kida:1a2b3c4d` are tags KIDA keeps in notes (docs/data-model.md §3).
const AISLE_TAG = /(^|\s)aisle:([a-z][a-z-]*)(?=\s|$)/i;
const KIDA_TAG = /(^|\s)kida:[0-9a-f]{8}(?=\s|$)/i;

/** One item doc, or undefined for tasks the board shouldn't show (deleted, untitled, long done). */
export function itemDoc(task: tasks_v1.Schema$Task, now: Date): DocData | undefined {
  const title = (task.title ?? '').trim();
  if (task.deleted || !title || !task.updated) return undefined;
  const checked = task.status === 'completed';
  const doneAt = Date.parse(task.completed ?? task.updated);
  if (checked && doneAt < now.getTime() - CHECKED_DAYS * 864e5) return undefined;
  const raw = task.notes ?? '';
  const aisle = AISLE_TAG.exec(raw)?.[2]?.toLowerCase();
  const notes = raw.replace(AISLE_TAG, ' ').replace(KIDA_TAG, ' ').replace(/\s+/g, ' ').trim();
  return {
    title,
    checked,
    ...(aisle ? { aisle } : {}),
    ...(notes ? { notes } : {}),
    position: task.position ?? '',
    // The real last change, never the sync time: Home keeps today's checked items by this.
    updatedAt: task.updated,
    kidaOwned: KIDA_TAG.test(raw),
  };
}
