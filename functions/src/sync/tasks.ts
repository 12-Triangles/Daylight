// syncTasks (docs/architecture.md §3.1): every 2 min, the Daylight Google Tasks lists →
// `lists/{listId}` and `lists/{listId}/items/{taskId}`. Same change tracking as syncSheets:
// a manifest `_tasksSync/{lists|listId}` of {id: hash} means only changed docs are written.
//
// Full list reads, not `updatedMin`: deletes show up as missing ids, and the lists are small
// (shortcut: switch to updatedMin + showDeleted if a list ever passes a few hundred tasks).
import type { tasks_v1 } from '@googleapis/tasks';
import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { runSync } from '../writeback/job.ts';
import { google, GOOGLE_SECRETS } from '../google/client.ts';
import { diff, hashOf, type DocData } from './sheets-model.ts';
import { itemDoc, listDoc, type Member } from './tasks-model.ts';

async function all<T>(
  page: (token?: string) => Promise<{ items?: T[]; nextPageToken?: string | null }>,
) {
  const out: T[] = [];
  let token: string | undefined;
  do {
    const r = await page(token);
    out.push(...(r.items ?? []));
    token = r.nextPageToken ?? undefined;
  } while (token);
  return out;
}

export interface TasksResult {
  lists: number;
  written: number;
  deleted: number;
  /** Items left alone because the board has an unsent change on them (T-14 will send it),
   *  including ones the board changed while this run was writing. */
  pending: number;
}

export async function syncTasksOnce(
  api: tasks_v1.Tasks,
  db: Firestore,
  now = new Date(),
): Promise<TasksResult> {
  const members: Member[] = (await db.collection('members').get()).docs.map((d) => ({
    id: d.id,
    name: String(d.get('name') ?? ''),
    isKid: d.get('isKid') === true,
  }));
  const googleLists = await all((pageToken) =>
    api.tasklists.list({ maxResults: 100, pageToken }).then((r) => r.data),
  );
  const lists = new Map<string, DocData>();
  for (const l of googleLists) {
    const doc = l.id ? listDoc(l, members) : undefined;
    if (doc && l.id) lists.set(l.id, doc);
  }

  const result: TasksResult = { lists: lists.size, written: 0, deleted: 0, pending: 0 };
  const manifestRef = (key: string) => db.collection('_tasksSync').doc(key);

  // Lists. A list renamed or deleted in Google takes its items (and their manifest) with it.
  const listHashes = new Map([...lists].map(([id, d]) => [id, hashOf(d)]));
  const oldLists = ((await manifestRef('lists').get()).get('hashes') ?? {}) as Record<
    string,
    string
  >;
  const listDiff = diff(listHashes, oldLists, new Set());
  for (const id of listDiff.upsert) await db.doc(`lists/${id}`).set(lists.get(id) ?? {});
  for (const id of listDiff.remove) {
    await db.recursiveDelete(db.doc(`lists/${id}`));
    await manifestRef(id).delete();
  }
  if (listDiff.upsert.length || listDiff.remove.length)
    await manifestRef('lists').set({ hashes: Object.fromEntries(listHashes) });

  // Items, list by list.
  for (const listId of lists.keys()) {
    const tasks = await all((pageToken) =>
      api.tasks
        .list({
          tasklist: listId,
          showCompleted: true,
          showHidden: true,
          maxResults: 100,
          pageToken,
        })
        .then((r) => r.data),
    );
    const docs = new Map<string, DocData>();
    for (const t of tasks) {
      const doc = t.id ? itemDoc(t, now) : undefined;
      if (doc && t.id) docs.set(t.id, doc);
    }
    const hashes = new Map([...docs].map(([id, d]) => [id, hashOf(d)]));
    const old = ((await manifestRef(listId).get()).get('hashes') ?? {}) as Record<string, string>;
    const { upsert, remove } = diff(hashes, old, new Set());
    if (!upsert.length && !remove.length) continue;

    const items = db.collection(`lists/${listId}/items`);
    const touched = [...upsert, ...remove];
    const current = await db.getAll(...touched.map((id) => items.doc(id)));
    const snaps = new Map(touched.map((id, i) => [id, current[i]]));
    const skipped = new Set(touched.filter((id) => snaps.get(id)?.get('writeState') === 'pending'));
    // A board tap can land between the read above and these writes. Each write is
    // conditioned on the doc being unchanged since the read (lastUpdateTime, or create for a
    // new doc); if it lost that race it fails, the item is skipped and the next run retries it.
    const settle = (id: string, write: Promise<unknown>, onWritten: () => void) =>
      write.then(onWritten, (e: { code?: number }) => {
        // NOT_FOUND, ALREADY_EXISTS, FAILED_PRECONDITION: the doc changed under us.
        if (e.code === 5 || e.code === 6 || e.code === 9) skipped.add(id);
        else throw e;
      });
    const batch = db.bulkWriter();
    const writes: Promise<void>[] = [];
    for (const id of upsert) {
      if (skipped.has(id)) continue;
      const at = snaps.get(id)?.updateTime; // undefined when the doc doesn't exist yet
      const data = {
        ...docs.get(id),
        hash: hashes.get(id),
        syncedAt: FieldValue.serverTimestamp(),
      };
      // update (not set) keeps the board's writeState/origin on items it created or toggled.
      const write = at
        ? batch.update(items.doc(id), data, { lastUpdateTime: at })
        : batch.create(items.doc(id), data);
      writes.push(settle(id, write, () => result.written++));
    }
    for (const id of remove) {
      if (skipped.has(id)) continue;
      const at = snaps.get(id)?.updateTime;
      const write = batch.delete(items.doc(id), at ? { lastUpdateTime: at } : undefined);
      writes.push(settle(id, write, () => result.deleted++));
    }
    await batch.close();
    await Promise.all(writes);
    // A skipped item keeps its old hash, so the next run looks at it again.
    const next: Record<string, string> = {};
    for (const [id, h] of hashes) if (!skipped.has(id)) next[id] = h;
    for (const id of skipped) if (old[id]) next[id] = old[id];
    await manifestRef(listId).set({ hashes: next });
    result.pending += skipped.size;
  }
  return result;
}

export const syncTasks = onSchedule(
  {
    schedule: 'every 2 minutes',
    timeZone: 'America/Chicago',
    secrets: GOOGLE_SECRETS,
    retryCount: 0,
  },
  () =>
    runSync('tasks', async (db) => {
      const r = await syncTasksOnce(google().tasks, db);
      console.log(
        `syncTasks: ${r.lists} lists, ${r.written} written, ${r.deleted} deleted, ${r.pending} pending`,
      );
    }),
);
