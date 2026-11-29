// Write-back triggers (docs/architecture.md §3.2): device writes in Firestore → Google.
//   completions/{id} create        → Sheets Completions row (+ Ledger star row)
//   rewardRedemptions/{id} create  → Sheets Ledger −cost row
//   lists/{listId}/items/{itemId}  → Google Tasks patch (toggle) or insert (board-added item)
//   settingsEdits/{id} create      → Settings row by `key`, or Family row by `member_id`
// Every trigger runs with `retry: true` and is idempotent by doc id, so a retry or a
// duplicate event never writes twice. After RETRY_WINDOW_MS it stops and records the error.
import type { tasks_v1 } from '@googleapis/tasks';
import { completionDoc, listItemDoc, rewardRedemptionDoc, settingsEditDoc } from '@daylight/shared';
import type { Firestore } from 'firebase-admin/firestore';
import { onDocumentCreated, onDocumentWritten } from 'firebase-functions/v2/firestore';
import { google } from '../google/client.ts';
import { appendOnce, appendRows, updateRowById } from '../google/sheets.ts';
import type { sheets_v4 } from '@googleapis/sheets';
import { sheetId } from '../sync/sheets.ts';
import { geocodeZip, type Fetch } from '../sync/weather.ts';
import { opts, writebackJob } from './job.ts';
import { completionRows, redemptionRow } from './rows.ts';

/** Stars a completion earns: from the synced chore or routine doc; habits earn none. */
async function starsFor(store: Firestore, taskType: string, taskId: string): Promise<number> {
  const coll = taskType === 'chore' ? 'chores' : taskType === 'routine' ? 'routines' : '';
  if (!coll) return 0;
  const stars = Number((await store.doc(`${coll}/${taskId}`).get()).get('stars') ?? 0);
  return Number.isFinite(stars) ? stars : 0;
}

export async function writeCompletion(
  api: sheets_v4.Sheets,
  store: Firestore,
  spreadsheetId: string,
  id: string,
  data: unknown,
) {
  const c = completionDoc.parse(data);
  const { completion, ledger } = completionRows(id, c, await starsFor(store, c.taskType, c.taskId));
  await appendOnce(api, spreadsheetId, 'Completions', [completion]);
  if (ledger) await appendOnce(api, spreadsheetId, 'Ledger', [ledger]);
}

export async function writeRedemption(
  api: sheets_v4.Sheets,
  spreadsheetId: string,
  id: string,
  data: unknown,
) {
  await appendOnce(api, spreadsheetId, 'Ledger', [
    redemptionRow(id, rewardRedemptionDoc.parse(data)),
  ]);
}

/**
 * Writes one adult Settings edit to the sheet; the next syncSheets carries it to Firestore.
 * `weather_location` arrives as a zip and is stored as `lat,lon,label` (T-45); a zip Open-Meteo
 * doesn't know marks the edit `zip_not_found` and leaves the sheet, so the old place stays.
 * shortcut: no "latest `at` wins" check, so a retried older edit can land after a newer one;
 * add one if two adults ever edit the same key within the retry window.
 */
export async function writeSettingsEdit(
  api: sheets_v4.Sheets,
  fetchFn: Fetch,
  spreadsheetId: string,
  data: unknown,
): Promise<{ writeState: 'done' } | { writeState: 'error'; error: string }> {
  const e = settingsEditDoc.parse(data);
  if (e.target === 'member') {
    if (
      !(await updateRowById(api, spreadsheetId, 'Family', 'member_id', e.memberId, {
        color: e.value,
      }))
    )
      return { writeState: 'error', error: 'member_not_found' };
    return { writeState: 'done' };
  }
  let value = e.value;
  if (e.key === 'weather_location') {
    const p = await geocodeZip(fetchFn, value);
    if (!p) return { writeState: 'error', error: 'zip_not_found' };
    value = `${p.lat},${p.lon},${p.label}`;
  }
  if (!(await updateRowById(api, spreadsheetId, 'Settings', 'key', e.key, { value })))
    await appendRows(api, spreadsheetId, 'Settings', [{ key: e.key, value }]);
  return { writeState: 'done' };
}

/**
 * Sends one list item's pending change to Google Tasks. A `local_*` item (added on the board)
 * is inserted, then its doc moves to the Google task id. Anything else is a check/uncheck.
 * Returns what it did, for logs and tests.
 */
export async function writeListItem(
  api: tasks_v1.Tasks,
  store: Firestore,
  listId: string,
  itemId: string,
) {
  const ref = store.doc(`lists/${listId}/items/${itemId}`);
  const snap = await ref.get(); // fresh read: a later tap may have changed it since the event
  const item = snap.data();
  if (!item || item['writeState'] !== 'pending') return 'skipped';
  // Only the fields this sends: rules let a device create an item without position/kidaOwned.
  const { title, checked, aisle } = listItemDoc
    .pick({ title: true, checked: true, aisle: true })
    .parse(item);
  const status = checked ? 'completed' : 'needsAction';

  if (itemId.startsWith('local_')) {
    // Tasks has no idempotency key: remember the inserted id on the doc before moving it, so a
    // retry after a crash here re-uses it instead of inserting a second task.
    let googleId = item['googleId'] as string | undefined;
    if (!googleId) {
      const res = await api.tasks.insert({
        tasklist: listId,
        requestBody: {
          title,
          status,
          // Meals' "add ingredients" (T-25) tags the aisle the same way KIDA does.
          ...(aisle ? { notes: `aisle:${aisle}` } : {}),
        },
      });
      googleId = res.data.id ?? '';
      await ref.update({ googleId });
    }
    const rest = Object.fromEntries(Object.entries(item).filter(([k]) => k !== 'googleId'));
    await store.runTransaction(async (tx) => {
      tx.set(
        store.doc(`lists/${listId}/items/${googleId}`),
        { ...rest, writeState: 'done' },
        { merge: true },
      );
      tx.delete(ref);
    });
    return 'inserted';
  }

  await api.tasks.patch({
    tasklist: listId,
    task: itemId,
    // Unchecking must clear `completed` too, or Google keeps the old completion time.
    requestBody: checked ? { status } : { status, completed: null },
  });
  // Mark done only if nobody tapped again meanwhile; otherwise that newer write triggers its own send.
  await store.runTransaction(async (tx) => {
    const now = await tx.get(ref);
    if (
      now.get('writeState') === 'pending' &&
      now.get('checked') === checked &&
      now.get('updatedAt') === item['updatedAt']
    )
      tx.update(ref, { writeState: 'done' });
  });
  return 'patched';
}

export const writebackCompletion = onDocumentCreated(
  { ...opts, document: 'completions/{id}' },
  (event) =>
    writebackJob(event.time, (store) =>
      writeCompletion(google().sheets, store, sheetId.value(), event.params.id, event.data?.data()),
    ),
);

export const writebackRedemption = onDocumentCreated(
  { ...opts, document: 'rewardRedemptions/{id}' },
  (event) =>
    writebackJob(event.time, () =>
      writeRedemption(google().sheets, sheetId.value(), event.params.id, event.data?.data()),
    ),
);

export const writebackListItem = onDocumentWritten(
  { ...opts, document: 'lists/{listId}/items/{itemId}' },
  async (event) => {
    if (event.data?.after.get('writeState') !== 'pending') return; // our own `done`, a sync, or a delete
    const { listId, itemId } = event.params;
    await writebackJob(
      event.time,
      (store) => writeListItem(google().tasks, store, listId, itemId),
      { doc: `lists/${listId}/items/${itemId}` },
    );
  },
);

export const writebackSettingsEdit = onDocumentCreated(
  { ...opts, document: 'settingsEdits/{id}' },
  (event) => {
    const doc = `settingsEdits/${event.params.id}`;
    return writebackJob(
      event.time,
      async (store) =>
        store
          .doc(doc)
          .update(
            await writeSettingsEdit(google().sheets, fetch, sheetId.value(), event.data?.data()),
          ),
      { doc },
    );
  },
);
