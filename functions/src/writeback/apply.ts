// Proposal apply (T-15, docs/architecture.md §3.2):
//   proposedEvents/{id} create        → Calendar event on Daylight · Family (source=board)
//   importQueue/{itemId} adult decision → apply `extracted_json` by kind, mark the Sheets row
//                                         approved/rejected, and log it to KIDA_Log (actor=adult)
// Idempotent by doc id: Calendar events carry the id as private `proposalId` and are found by
// it before inserting; Tasks inserts remember their id on the doc first (like writeListItem);
// Sheets rows are upserted by their *_id, and the KIDA_Log row id is `adult_{itemId}`.
import type { calendar_v3 } from '@googleapis/calendar';
import type { sheets_v4 } from '@googleapis/sheets';
import type { tasks_v1 } from '@googleapis/tasks';
import {
  eventChange,
  eventPayload,
  importQueueDoc,
  listItemPayload,
  proposedEventDoc,
  SHEET_TABS,
  toSnake,
  type ImportQueueDoc,
} from '@daylight/shared';
import type { Firestore } from 'firebase-admin/firestore';
import { onDocumentCreated, onDocumentWritten } from 'firebase-functions/v2/firestore';
import { google } from '../google/client.ts';
import { appendOnce, appendRows, readTabs, updateRowById, type Row } from '../google/sheets.ts';
import { sheetId } from '../sync/sheets.ts';
import {
  approvedPayload,
  calendarFor,
  checkRow,
  eventBody,
  eventPatch,
  parseTarget,
  permanent,
  rowCells,
  ROW_KINDS,
} from './apply-model.ts';
import { opts, writebackJob } from './job.ts';

type Ids = Record<string, string | undefined>;
const calendarIds = async (store: Firestore): Promise<Ids> =>
  ((await store.doc('settings/board').get()).get('calendarIds') ?? {}) as Ids;

/** Inserts the event unless one with this `proposalId` already exists; returns its id. */
async function insertOnce(
  api: calendar_v3.Calendar,
  calendarId: string,
  body: calendar_v3.Schema$Event,
  proposalId: string,
): Promise<string> {
  const found = await api.events.list({
    calendarId,
    privateExtendedProperty: [`proposalId=${proposalId}`],
    showDeleted: false,
    maxResults: 1,
  });
  const have = found.data.items?.[0]?.id;
  if (have) return have;
  const res = await api.events.insert({ calendarId, requestBody: body });
  return res.data.id ?? '';
}

export async function writeProposedEvent(api: calendar_v3.Calendar, store: Firestore, id: string) {
  const ref = store.doc(`proposedEvents/${id}`);
  const raw = (await ref.get()).data();
  if (!raw || raw['writeState'] !== 'pending') return 'skipped';
  const p = proposedEventDoc.parse(raw);
  if (p.editOf) {
    // Edit (T-22b): patch the event in place. A patch is idempotent, so a retry just writes
    // the same fields again. Only board-added events take every field; on any other event
    // (Google, KIDA, feeds) adults may only set notes and the reminder.
    const target = (await store.doc(`events/${p.editOf}`).get()).data();
    if (!target) throw permanent(`No event: ${p.editOf}`);
    const { calendarId, eventId } = target as { calendarId: string; eventId: string };
    if ((await store.doc(`calendarAccess/${calendarId}`).get()).get('writable') === false)
      throw permanent('This calendar is read only.');
    if (target['source'] !== 'board') {
      await api.events.patch({
        calendarId,
        eventId,
        requestBody: {
          description: p.description ?? '',
          ...eventPatch({ reminderMinutes: p.reminderMinutes }, p.allDay),
        },
      });
      await ref.update({ writeState: 'done', eventId });
      return eventId;
    }
    const change = {
      ...p,
      members: p.memberIds,
      location: p.location ?? '', // '' clears it
      description: p.description ?? '',
    };
    const patch = eventPatch(eventChange.parse(change), p.allDay);
    // Patch replaces `private` whole, so keep proposalId and source.
    const current = await api.events.get({ calendarId, eventId });
    const priv = current.data.extendedProperties?.private;
    patch.extendedProperties = { private: { ...priv, members: p.memberIds.join(',') } };
    await api.events.patch({ calendarId, eventId, requestBody: patch });
    await ref.update({ writeState: 'done', eventId });
    return eventId;
  }
  const settings = (await store.doc('settings/board').get()).data();
  const ids = (settings?.['calendarIds'] ?? {}) as Ids;
  const calendarId = p.targetCalendarId ?? calendarFor('family', ids);
  if ((await store.doc(`calendarAccess/${calendarId}`).get()).get('writable') === false)
    throw permanent('This calendar is read only.');
  if (p.targetCalendarId) {
    const member = await store.collection('members').where('calendarId', '==', calendarId).get();
    const connected =
      ids['family'] === calendarId || member.docs.some((doc) => doc.get('active') !== false);
    if (!connected || ids['meals'] === calendarId)
      throw permanent('This calendar is no longer connected.');
    const { data } = await api.calendarList.get({ calendarId });
    if (data.accessRole !== 'owner' && data.accessRole !== 'writer')
      throw permanent('This calendar is read only.');
  }
  const body = eventBody(eventPayload.parse({ ...p, members: p.memberIds }), id, 'board');
  if (p.repeat) {
    body.recurrence = [`RRULE:FREQ=${p.repeat.toUpperCase()}`];
    if (!p.allDay && typeof settings?.['timezone'] === 'string') {
      if (body.start) body.start.timeZone = settings['timezone'];
      if (body.end) body.end.timeZone = settings['timezone'];
    }
  }
  const eventId = await insertOnce(api, calendarId, body, id);
  await ref.update({ writeState: 'done', eventId });
  return eventId;
}

export interface ApplyApis {
  calendar: calendar_v3.Calendar;
  tasks: tasks_v1.Tasks;
  sheets: sheets_v4.Sheets;
}

/** Writes one row-shaped payload to its tab: update by id if the row exists, else append. */
async function upsertRow(
  api: sheets_v4.Sheets,
  spreadsheetId: string,
  kind: keyof typeof ROW_KINDS,
  payload: Record<string, unknown>,
): Promise<string> {
  const { tab, mustExist } = ROW_KINDS[kind];
  const idCol = toSnake(SHEET_TABS[tab].idField);
  const patch = rowCells(payload);
  const id = patch[idCol];
  if (!id) throw permanent(`${kind} needs ${idCol}`);
  const current = (await readTabs(api, spreadsheetId, [tab]))[tab]?.rows.find(
    (r) => r[idCol] === id,
  );
  if (!current && mustExist) throw permanent(`${tab} has no row ${id}`);
  // Approved by an adult, so a new row is person-owned unless the payload says otherwise.
  const row: Row = { ...(current ?? { origin: 'person' }), ...patch };
  checkRow(tab, row);
  if (current) await updateRowById(api, spreadsheetId, tab, idCol, id, patch);
  else await appendRows(api, spreadsheetId, tab, [row]);
  return `${tab}:${id}`;
}

/** Applies an approved payload by kind; returns `result_ref`. */
async function applyKind(
  apis: ApplyApis,
  store: Firestore,
  spreadsheetId: string,
  itemId: string,
  doc: ImportQueueDoc,
): Promise<string> {
  const payload = approvedPayload(doc);
  switch (doc.kind) {
    case 'event': {
      const p = eventPayload.parse(payload);
      const calendarId = calendarFor(p.calendar, await calendarIds(store));
      const eventId = await insertOnce(
        apis.calendar,
        calendarId,
        eventBody(p, itemId, doc.source),
        itemId,
      );
      return `event:${calendarId}/${eventId}`;
    }
    case 'event_change': {
      const { calendarId, eventId } = parseTarget(doc.targetRef);
      const change = eventChange.parse(payload);
      const current = await apis.calendar.events.get({ calendarId, eventId });
      const patch = eventPatch(change, Boolean(current.data.start?.date));
      const priv = current.data.extendedProperties?.private;
      // Patch replaces `private` whole, so keep the event's other properties.
      if (patch.extendedProperties)
        patch.extendedProperties = { private: { ...priv, ...patch.extendedProperties.private } };
      await apis.calendar.events.patch({ calendarId, eventId, requestBody: patch });
      return doc.targetRef ?? '';
    }
    case 'list_item': {
      const p = listItemPayload.parse(payload);
      const ref = store.doc(`importQueue/${itemId}`);
      // Tasks has no idempotency key: a retry reuses the id remembered before marking the row.
      const remembered = (await ref.get()).get('resultRef') as string | undefined;
      if (remembered) return remembered;
      const lists = (await apis.tasks.tasklists.list({ maxResults: 100 })).data.items ?? [];
      const list = lists.find((l) => l.title === p.list);
      if (!list?.id) throw permanent(`No Tasks list "${p.list}"`);
      const res = await apis.tasks.tasks.insert({
        tasklist: list.id,
        requestBody: { title: p.title, ...(p.aisle ? { notes: `aisle:${p.aisle}` } : {}) },
      });
      const result = `task:${list.id}/${res.data.id ?? ''}`;
      await ref.set({ resultRef: result }, { merge: true });
      return result;
    }
    case 'recipe':
    case 'meal':
    case 'chore':
    case 'chore_reassign':
      return upsertRow(apis.sheets, spreadsheetId, doc.kind, payload);
    case 'other':
      return '';
  }
}

/**
 * Applies an adult's decision on one ImportQueue item. Skips items already decided in the
 * sheet (status not pending) or already applied (writeState done/error).
 */
export async function applyDecision(
  apis: ApplyApis,
  store: Firestore,
  spreadsheetId: string,
  itemId: string,
  claim: string,
) {
  const ref = store.doc(`importQueue/${itemId}`);
  // A sync rewriting the doc mid-apply fires this trigger again. Only the first event (and
  // the platform's retries of it, which keep its id) may apply; the others stop here.
  const raw = await store.runTransaction(async (tx) => {
    const d = (await tx.get(ref)).data();
    if (!d?.['decision'] || d['status'] !== 'pending') return undefined;
    if (d['writeState'] === 'done' || d['writeState'] === 'error') return undefined;
    if (d['applyClaim'] && d['applyClaim'] !== claim) return undefined;
    tx.set(ref, { applyClaim: claim, writeState: 'pending' }, { merge: true });
    return d;
  });
  if (!raw) return 'skipped';
  const doc = importQueueDoc.parse({ ...raw, itemId }); // synced docs don't repeat their id
  const decision = doc.decision;
  if (!decision) return 'skipped';
  const approve = decision.action === 'approve';

  const resultRef = approve ? await applyKind(apis, store, spreadsheetId, itemId, doc) : '';
  const decided = {
    status: approve ? 'approved' : 'rejected',
    decided_by: decision.by,
    decided_at: decision.at,
    result_ref: resultRef,
  };
  if (!(await updateRowById(apis.sheets, spreadsheetId, 'ImportQueue', 'item_id', itemId, decided)))
    throw permanent(`ImportQueue has no row ${itemId}`);
  await appendOnce(apis.sheets, spreadsheetId, 'KIDA_Log', [
    {
      log_id: `adult_${itemId}`,
      ts: decision.at,
      action: approve ? `approve_${doc.kind}` : 'reject',
      target: resultRef || (doc.targetRef ?? ''),
      before: '',
      after: approve ? JSON.stringify(approvedPayload(doc)) : '',
      source: doc.source,
      idempotency_key: itemId,
      outcome: 'written',
      actor: 'adult',
    },
  ]);
  // The next syncSheets brings status/decided_* back; resultRef shows the Review card at once.
  await ref.set({ writeState: 'done', resultRef }, { merge: true });
  return resultRef || decided.status;
}

export const writebackProposedEvent = onDocumentCreated(
  { ...opts, document: 'proposedEvents/{id}' },
  (event) => {
    const { id } = event.params;
    return writebackJob(event.time, (store) => writeProposedEvent(google().calendar, store, id), {
      doc: `proposedEvents/${id}`,
    });
  },
);

export const writebackImportDecision = onDocumentWritten(
  { ...opts, document: 'importQueue/{itemId}' },
  async (event) => {
    const after = event.data?.after;
    // Only a fresh adult decision; our own writeState writes and syncs land here too.
    if (!after?.get('decision') || after.get('status') !== 'pending') return;
    if (['done', 'error'].includes(String(after.get('writeState')))) return;
    const { itemId } = event.params;
    await writebackJob(
      event.time,
      (store) => applyDecision(google(), store, sheetId.value(), itemId, event.id),
      { doc: `importQueue/${itemId}`, fields: (msg) => ({ applyError: msg }) },
    );
  },
);
