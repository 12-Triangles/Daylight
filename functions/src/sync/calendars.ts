// syncCalendars (docs/architecture.md §3.1): every 5 min, each Daylight calendar →
// `events/{calendarId}_{eventId}`, with recurring events expanded to instances.
//
// Incremental by Google's syncToken, kept in `_sync/{calendarId}`:
// - No token, a token older than FULL_SYNC_MS, or HTTP 410 (token expired) → full sync of
//   the window; docs of that calendar not seen are deleted. The daily full sync is what rolls
//   the window forward, since an incremental pass only reports changes.
// - Otherwise only changed events come back. Cancelled ones (and ones that moved out of the
//   window) are deleted; the rest are rewritten.
// syncToken can't be combined with timeMin/timeMax, so incremental results are windowed here.
import type { calendar_v3 } from '@googleapis/calendar';
import { FieldValue, Timestamp, type Firestore } from 'firebase-admin/firestore';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { runSync } from '../writeback/job.ts';
import { google, GOOGLE_SECRETS, isAuthRevoked } from '../google/client.ts';
import { hashOf, type DocData } from './sheets-model.ts';
import {
  calendarsToSync,
  eventDoc,
  FULL_SYNC_MS,
  windowOf,
  type Cal,
  type Member,
} from './calendars-model.ts';

export interface CalendarsResult {
  calendars: number;
  full: number;
  written: number;
  deleted: number;
}

const docId = (calId: string, eventId: string) => `${calId}_${eventId}`;
// GaxiosError carries the HTTP status as `status`.
const isGone = (e: unknown) => (e as { status?: unknown } | null)?.status === 410;

/** All pages of one events.list; the sync token comes on the last page only. */
async function listAll(api: calendar_v3.Calendar, params: calendar_v3.Params$Resource$Events$List) {
  const items: calendar_v3.Schema$Event[] = [];
  let pageToken: string | undefined;
  let syncToken: string | undefined;
  do {
    const { data } = await api.events.list({
      ...params,
      singleEvents: true,
      maxResults: 2500,
      pageToken,
    });
    items.push(...(data.items ?? []));
    pageToken = data.nextPageToken ?? undefined;
    syncToken = data.nextSyncToken ?? undefined;
  } while (pageToken);
  return { items, syncToken };
}

async function syncOne(
  api: calendar_v3.Calendar,
  db: Firestore,
  cal: Cal,
  memberIds: Set<string>,
  now: Date,
  result: CalendarsResult,
) {
  const stateRef = db.collection('_sync').doc(cal.id);
  const state = (await stateRef.get()).data() ?? {};
  const fresh =
    state['lastFullSyncAt'] instanceof Timestamp &&
    now.getTime() - state['lastFullSyncAt'].toMillis() < FULL_SYNC_MS;

  let page: Awaited<ReturnType<typeof listAll>> | undefined;
  if (state['syncToken'] && fresh) {
    try {
      page = await listAll(api, { calendarId: cal.id, syncToken: String(state['syncToken']) });
    } catch (e) {
      if (!isGone(e)) throw e; // 410: token expired; fall through to a full sync
    }
  }
  const full = !page;
  if (!page) page = await listAll(api, { calendarId: cal.id, ...windowOf(now) });

  const docs = new Map<string, DocData | undefined>();
  for (const ev of page.items)
    if (ev.id) docs.set(docId(cal.id, ev.id), eventDoc(ev, cal, memberIds, now));

  // Existing docs' hashes, so unchanged events aren't rewritten.
  const existing = new Map<string, unknown>();
  const snap = await db.collection('events').where('calendarId', '==', cal.id).select('hash').get();
  for (const d of snap.docs) existing.set(d.id, d.get('hash'));

  const w = db.bulkWriter();
  for (const [id, doc] of docs) {
    if (!doc) {
      if (existing.has(id)) {
        void w.delete(db.doc(`events/${id}`));
        result.deleted++;
      }
      continue;
    }
    const hash = hashOf(doc);
    if (existing.get(id) === hash) continue;
    // A plain set drops `weather`; syncWeather (T-17) fills it again within the hour.
    void w.set(db.doc(`events/${id}`), { ...doc, hash, syncedAt: FieldValue.serverTimestamp() });
    result.written++;
  }
  if (full)
    for (const id of existing.keys())
      if (!docs.has(id)) {
        void w.delete(db.doc(`events/${id}`));
        result.deleted++;
      }
  // No token back (Google omits it for some calendars) → the next run is a full sync again.
  void w.set(stateRef, {
    ...(page.syncToken ? { syncToken: page.syncToken } : {}),
    ...(full
      ? { lastFullSyncAt: Timestamp.fromDate(now) }
      : { lastFullSyncAt: state['lastFullSyncAt'] }),
  });
  const writable = (await db.doc(`calendarAccess/${cal.id}`).get()).get('writable');
  void w.set(db.doc(`calendars/${cal.id}`), {
    ...(typeof writable === 'boolean' ? { writable } : {}),
    name: cal.name,
    kind: cal.kind,
    ...(cal.memberId ? { memberId: cal.memberId } : {}),
  });
  await w.close();
  if (full) result.full++;
}

export async function syncCalendarsOnce(
  api: calendar_v3.Calendar,
  db: Firestore,
  now = new Date(),
): Promise<CalendarsResult> {
  const settings = (await db.doc('settings/board').get()).get('calendarIds') ?? {};
  const members: Member[] = (await db.collection('members').get()).docs.map((d) => ({
    id: d.id,
    name: String(d.get('name') ?? ''),
    calendarId: (d.get('active') !== false && d.get('calendarId')) || undefined,
  }));
  const cals = calendarsToSync(settings as Record<string, string>, members);
  const memberIds = new Set(members.map((m) => m.id));
  const result: CalendarsResult = { calendars: cals.length, full: 0, written: 0, deleted: 0 };

  // A calendar dropped from Settings takes its events and sync state with it.
  const wanted = new Set(cals.map((c) => c.id));
  for (const old of (await db.collection('calendars').get()).docs) {
    if (wanted.has(old.id)) continue;
    const gone = await db.collection('events').where('calendarId', '==', old.id).get();
    const w = db.bulkWriter();
    for (const d of gone.docs) void w.delete(d.ref);
    void w.delete(old.ref);
    void w.delete(db.collection('_sync').doc(old.id));
    await w.close();
    result.deleted += gone.size;
  }

  // One failing calendar (unshared, deleted) doesn't stop the others; auth failure does.
  const errors: unknown[] = [];
  for (const cal of cals) {
    try {
      await syncOne(api, db, cal, memberIds, now, result);
    } catch (e) {
      if (isAuthRevoked(e)) throw e;
      console.error(`syncCalendars: ${cal.name} (${cal.id}) failed`, e);
      errors.push(e);
    }
  }
  if (errors.length) throw errors[0];
  return result;
}

export const syncCalendars = onSchedule(
  {
    schedule: 'every 5 minutes',
    timeZone: 'America/Chicago',
    secrets: GOOGLE_SECRETS,
    retryCount: 0,
  },
  () =>
    runSync('calendars', async (db) => {
      const r = await syncCalendarsOnce(google().calendar, db);
      console.log(
        `syncCalendars: ${r.calendars} calendars (${r.full} full), ${r.written} written, ${r.deleted} deleted`,
      );
    }),
);
