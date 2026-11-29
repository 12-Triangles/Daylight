import type { sheets_v4 } from '@googleapis/sheets';
import { sheetHeaders, SHEET_TABS, type SheetTab } from '@daylight/shared';
import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { afterAll, describe, expect, it } from 'vitest';
import { syncSheetsOnce } from './sheets.js';

// Runs under `firebase emulators:exec "npm test"`; skipped when no emulator is up.
describe.skipIf(!process.env['FIRESTORE_EMULATOR_HOST'])(
  'syncSheets on the emulator',
  { timeout: 30_000 },
  () => {
    const app = initializeApp({ projectId: 'demo-sheets-test' }, 'sync-test');
    const db = getFirestore(app);
    afterAll(() => deleteApp(app));

    // Mocked Google client: a batchGet that returns `grid` per tab.
    let grid: Partial<Record<SheetTab, Record<string, string>[]>> = {};
    let lastRanges: string[] = [];
    const api = {
      spreadsheets: {
        values: {
          batchGet: async ({ ranges }: { ranges: string[] }) => {
            lastRanges = ranges;
            return {
              data: {
                valueRanges: ranges.map((r) => {
                  const tab = r.replace(/'/g, '') as SheetTab;
                  const head = sheetHeaders(tab);
                  return {
                    values: [
                      head,
                      ...(grid[tab] ?? []).map((row) => head.map((h) => row[h] ?? '')),
                    ],
                  };
                }),
              },
            };
          },
        },
      },
    } as unknown as sheets_v4.Sheets;

    const member = (id: string, name: string) => ({
      member_id: id,
      name,
      color: 'sky',
      is_kid: 'TRUE',
      sort: '1',
      active: 'TRUE',
    });

    it('writes, skips unchanged, updates, keeps invalid and deletes removed rows', async () => {
      expect(Object.keys(SHEET_TABS)).toContain('Family');
      grid = {
        Family: [member('mem_test_a', 'Mia'), member('mem_test_b', 'Leo')],
        Settings: [
          { key: 'week_start', value: 'mon' },
          { key: 'adult_emails', value: 'Parent@Example.com' },
        ],
        ImportQueue: [],
      };
      const first = await syncSheetsOnce(api, db, 'sheet');
      // Completions is append-only and never mirrored; reading it every run wastes quota.
      expect(lastRanges.some((r) => r.includes('Completions'))).toBe(false);
      expect(first.written).toBeGreaterThanOrEqual(4); // 2 members + settings/board + 1 adult email
      expect((await db.doc('members/mem_test_a').get()).get('name')).toBe('Mia');
      expect((await db.doc('settings/board').get()).get('weekStart')).toBe('mon');
      expect((await db.doc('adultEmails/parent@example.com').get()).exists).toBe(true);

      expect(await syncSheetsOnce(api, db, 'sheet')).toMatchObject({ written: 0, deleted: 0 });

      grid.Family = [member('mem_test_a', 'Mia K'), { ...member('mem_test_b', 'Leo'), sort: 'x' }];
      const third = await syncSheetsOnce(api, db, 'sheet');
      expect(third).toMatchObject({ written: 1, deleted: 0 });
      expect(third.invalid.some((i) => i.startsWith('Family/mem_test_b'))).toBe(true);
      expect((await db.doc('members/mem_test_a').get()).get('name')).toBe('Mia K');
      expect((await db.doc('members/mem_test_b').get()).exists).toBe(true); // bad row keeps its doc

      grid.Family = [member('mem_test_a', 'Mia K')];
      grid.Settings = [{ key: 'week_start', value: 'mon' }];
      expect(await syncSheetsOnce(api, db, 'sheet')).toMatchObject({ deleted: 2 }); // Leo + the adult email
      expect((await db.doc('members/mem_test_b').get()).exists).toBe(false);
      expect((await db.doc('adultEmails/parent@example.com').get()).exists).toBe(false);
    });

    it('drops a field when its cell is blanked in the Sheet', async () => {
      grid = {
        Family: [{ ...member('mem_test_c', 'Ava'), avatar: 'fox' }],
        Settings: [
          { key: 'calendar_id_family', value: 'fam@group.calendar.google.com' },
          { key: 'calendar_id_countdowns', value: 'cd@group.calendar.google.com' },
        ],
      };
      await syncSheetsOnce(api, db, 'sheet');
      expect((await db.doc('members/mem_test_c').get()).get('avatar')).toBe('fox');
      expect((await db.doc('settings/board').get()).get('calendarIds.countdowns')).toBeTruthy();

      grid = {
        Family: [member('mem_test_c', 'Ava')],
        Settings: [{ key: 'calendar_id_family', value: 'fam@group.calendar.google.com' }],
      };
      await syncSheetsOnce(api, db, 'sheet');
      expect((await db.doc('members/mem_test_c').get()).get('avatar')).toBeUndefined();
      const board = await db.doc('settings/board').get();
      expect(board.get('calendarIds.countdowns')).toBeUndefined();
      expect(board.get('calendarIds.family')).toBe('fam@group.calendar.google.com');
    });

    it('leaves an adult decision on an ImportQueue doc alone', async () => {
      const row = {
        item_id: 'imq_test',
        created_at: '2026-11-16T08:00:00-06:00',
        kind: 'event',
        source: 'gmail:abc',
        extracted_json: '{}',
        confidence: '0.5',
        reason: 'low_confidence',
      };
      grid = { ImportQueue: [row] };
      await syncSheetsOnce(api, db, 'sheet');
      await db
        .doc('importQueue/imq_test')
        .set({ decision: { action: 'reject', by: 'a', at: 'x' } }, { merge: true });
      grid = { ImportQueue: [{ ...row, confidence: '0.55' }] };
      await syncSheetsOnce(api, db, 'sheet');
      const doc = await db.doc('importQueue/imq_test').get();
      expect(doc.get('confidence')).toBe(0.55);
      expect(doc.get('decision.action')).toBe('reject');
    });

    it('computes star balances from the Ledger, stamping updatedAt only on change', async () => {
      const led = (entry_id: string, delta: string, reason = 'chore') => ({
        entry_id,
        ts: '2026-11-16T08:00:00-06:00',
        member_id: 'mem_test_star',
        delta,
        reason,
      });
      grid = { Ledger: [led('led_t1', '5'), led('led_t2', '3')] };
      const now = new Date('2026-11-17T15:00:00Z');
      await syncSheetsOnce(api, db, 'sheet', now);
      const ref = db.doc('starBalances/mem_test_star');
      const first = await ref.get();
      expect(first.get('balance')).toBe(8);
      expect(first.get('weekEarned')).toBe(8);
      expect(first.get('updatedAt')).toBeTruthy();

      expect(await syncSheetsOnce(api, db, 'sheet', now)).toMatchObject({ written: 0 });

      grid.Ledger = [...(grid.Ledger ?? []), led('rdm_t1', '-6', 'redeem')];
      await syncSheetsOnce(api, db, 'sheet', now);
      const after = await ref.get();
      expect(after.get('balance')).toBe(2);
      expect(after.get('updatedAt').toMillis()).toBeGreaterThan(first.get('updatedAt').toMillis());
    });
  },
);
