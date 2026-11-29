// syncSheets (docs/architecture.md §3.1): every 2 min, one batchGet of the mirrored tabs and
// Settings → Firestore (never Completions: append-only, unmirrored, grows with every tap).
// Only changed docs are written: each collection has a manifest doc `_sheetsSync/{collection}`
// holding {id: hash} from the last run, so a quiet run costs ~13 Firestore reads and no writes.
import type { sheets_v4 } from '@googleapis/sheets';
import { HOME_TIME_ZONE, SHEET_TABS } from '@daylight/shared';
import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import { defineString } from 'firebase-functions/params';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { runSync } from '../writeback/job.ts';
import { google, GOOGLE_SECRETS } from '../google/client.ts';
import { readTabs } from '../google/sheets.ts';
import {
  adultEmails,
  boardSettings,
  diff,
  hashOf,
  MIRRORED_TABS,
  starBalances,
  tabDocs,
  type DocData,
} from './sheets-model.ts';

/** Written by scripts/bootstrap-sheet.ts into functions/.env.<project>. Blank = job is off. */
export const sheetId = defineString('DAYLIGHT_SHEET_ID', { default: '' });

interface Target {
  /** Manifest key and, except for settings, the collection name. */
  key: string;
  ref: (id: string) => FirebaseFirestore.DocumentReference;
  docs: Map<string, DocData>;
  keep: Set<string>;
  /** Also stamp this field with the write time (starBalances' `updatedAt`). */
  stamp?: string;
}

export interface SyncResult {
  written: number;
  deleted: number;
  invalid: string[];
}

/** One full pass. Split from the schedule wrapper so the emulator test can call it. */
export async function syncSheetsOnce(
  api: sheets_v4.Sheets,
  db: Firestore,
  spreadsheetId: string,
  now = new Date(),
): Promise<SyncResult> {
  const tabs = await readTabs(api, spreadsheetId, [...MIRRORED_TABS, 'Settings']);
  const invalid: string[] = [];
  const targets: Target[] = MIRRORED_TABS.map((tab) => {
    const { docs, invalid: bad } = tabDocs(tab, tabs[tab]?.rows ?? [], now);
    invalid.push(...bad.map((b) => `${tab}/${b.id}: ${b.reason}`));
    const collection = SHEET_TABS[tab].collection as string;
    return {
      key: collection,
      ref: (id) => db.collection(collection).doc(id),
      docs,
      keep: new Set(bad.map((b) => b.id)),
    };
  });

  const settingsRows = tabs['Settings']?.rows ?? [];
  const board = boardSettings(settingsRows);
  invalid.push(...board.invalid);
  targets.push(
    {
      key: 'settings',
      ref: (id) => db.collection('settings').doc(id),
      docs: new Map([['board', board.doc]]),
      keep: new Set(),
    },
    {
      key: 'adultEmails',
      ref: (id) => db.collection('adultEmails').doc(id),
      docs: new Map(adultEmails(settingsRows).map((e) => [e, {}])),
      keep: new Set(),
    },
  );
  // Balances follow the Ledger mirror. An invalid Ledger row's old doc is kept, but its
  // delta drops out of the sum until it's fixed (the sync warns about it).
  const ledger = targets.find((t) => t.key === 'ledger')?.docs ?? new Map<string, DocData>();
  const weekStart = board.doc['weekStart'] === 'mon' ? 'mon' : 'sun';
  const tz = (board.doc['timezone'] as string | undefined) ?? HOME_TIME_ZONE;
  targets.push({
    key: 'starBalances',
    ref: (id) => db.collection('starBalances').doc(id),
    docs: starBalances(ledger, now, tz, weekStart),
    keep: new Set(),
    stamp: 'updatedAt',
  });

  const manifests = await db.getAll(...targets.map((t) => db.collection('_sheetsSync').doc(t.key)));
  const writer = db.bulkWriter();
  let written = 0;
  let deleted = 0;
  targets.forEach((t, i) => {
    const old = (manifests[i]?.get('hashes') ?? {}) as Record<string, string>;
    const hashes = new Map([...t.docs].map(([id, d]) => [id, hashOf(d)]));
    const { upsert, remove } = diff(hashes, old, t.keep);
    if (!upsert.length && !remove.length) return;
    for (const id of upsert) {
      // A whole-doc set, so a cell blanked in the Sheet drops its field here too. ImportQueue
      // alone merges: its docs also hold the adult `decision` and the apply state (writeback).
      // shortcut: so a blanked ImportQueue cell keeps its old field; ImportQueue rows are
      // KIDA-written and rarely blanked by hand.
      void writer.set(
        t.ref(id),
        {
          ...t.docs.get(id),
          hash: hashes.get(id),
          syncedAt: FieldValue.serverTimestamp(),
          ...(t.stamp ? { [t.stamp]: FieldValue.serverTimestamp() } : {}),
        },
        { merge: t.key === 'importQueue' },
      );
    }
    for (const id of remove) void writer.delete(t.ref(id));
    // Invalid rows keep their previous hash so they stay "known" until fixed or removed.
    const next = Object.fromEntries([
      ...hashes,
      ...[...t.keep].filter((id) => old[id]).map((id) => [id, old[id] as string] as const),
    ]);
    // shortcut: one manifest doc per collection caps at 1 MiB (~20k ids); shard Ledger by year if it gets near.
    void writer.set(db.collection('_sheetsSync').doc(t.key), { hashes: next });
    written += upsert.length;
    deleted += remove.length;
  });
  await writer.close(); // flushes; throws if any write failed, so the run reports an error

  return { written, deleted, invalid };
}

export const syncSheets = onSchedule(
  {
    schedule: 'every 2 minutes',
    timeZone: 'America/Chicago',
    secrets: GOOGLE_SECRETS,
    retryCount: 0,
  },
  async () => {
    const id = sheetId.value();
    if (!id)
      return console.warn('syncSheets: DAYLIGHT_SHEET_ID not set; run scripts/bootstrap-sheet.ts.');
    // No retry here: the next run is 2 min away (architecture §5, Google down).
    await runSync('sheets', async (db) => {
      const r = await syncSheetsOnce(google().sheets, db, id);
      if (r.invalid.length)
        console.warn(`syncSheets: ${r.invalid.length} invalid row(s) kept as before`, r.invalid);
      console.log(`syncSheets: ${r.written} written, ${r.deleted} deleted`);
    });
  },
);
