import type { sheets_v4 } from '@googleapis/sheets';
import type { tasks_v1 } from '@googleapis/tasks';
import { sheetHeaders, type SheetTab } from '@daylight/shared';
import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { afterAll, describe, expect, it } from 'vitest';
import { writeCompletion, writeListItem, writeRedemption } from './index.js';

// Runs under `firebase emulators:exec "npm test"`; skipped when no emulator is up.
describe.skipIf(!process.env['FIRESTORE_EMULATOR_HOST'])('write-back on the emulator', () => {
  const app = initializeApp({ projectId: 'demo-writeback-test' }, 'writeback-test');
  const db = getFirestore(app);
  afterAll(() => deleteApp(app));

  // Mocked Google Sheets: an in-memory sheet with real header rows, supporting get/batchGet/append.
  const grid: Partial<Record<SheetTab, string[][]>> = {};
  const tab = (range: string) => range.replace(/'/g, '').split('!')[0] as SheetTab;
  const rows = (t: SheetTab) => (grid[t] ??= [sheetHeaders(t)]);
  const sheets = {
    spreadsheets: {
      values: {
        batchGet: async ({ ranges }: { ranges: string[] }) => ({
          data: { valueRanges: ranges.map((r) => ({ values: rows(tab(r)) })) },
        }),
        get: async ({ range }: { range: string }) => ({
          data: { values: rows(tab(range)).slice(0, 1) },
        }),
        append: async ({
          range,
          requestBody,
        }: {
          range: string;
          requestBody: { values: string[][] };
        }) => {
          rows(tab(range)).push(...requestBody.values);
          return { data: {} };
        },
      },
    },
  } as unknown as sheets_v4.Sheets;
  const col = (t: SheetTab, name: string) => {
    const [head = [], ...body] = rows(t);
    return body.map((r) => r[head.indexOf(name)]);
  };

  it('appends a completion and its stars once, even when retried', async () => {
    await db.doc('chores/chr_wb').set({ stars: 3 });
    const c = {
      date: '2026-11-16',
      taskId: 'chr_wb',
      taskType: 'chore',
      memberId: 'mem_mia',
      completedAt: '2026-11-16T07:30:00-06:00',
      by: 'board',
      undone: false,
    };
    await writeCompletion(sheets, db, 'S', 'c1', c);
    await writeCompletion(sheets, db, 'S', 'c1', c); // retry / duplicate event
    await writeCompletion(sheets, db, 'S', 'c1_undo_x', { ...c, undone: true });
    expect(col('Completions', 'completion_id')).toEqual(['c1', 'c1_undo_x']);
    expect(col('Ledger', 'delta')).toEqual(['3', '-3']);
    await expect(writeCompletion(sheets, db, 'S', 'bad', { ...c, date: 'soon' })).rejects.toThrow();
  });

  it('appends a redemption once', async () => {
    const r = {
      memberId: 'mem_mia',
      rewardId: 'rwd_1',
      starCost: 5,
      at: '2026-11-16T19:00:00-06:00',
      by: 'board',
    };
    await writeRedemption(sheets, 'S', 'rdm_1', r);
    await writeRedemption(sheets, 'S', 'rdm_1', r);
    expect(col('Ledger', 'entry_id').filter((id) => id === 'rdm_1')).toHaveLength(1);
  });

  // Mocked Google Tasks: records calls; insert hands out ids.
  const calls: { op: string; body: unknown }[] = [];
  const tasks = {
    tasks: {
      insert: async ({ requestBody }: { requestBody: unknown }) => {
        calls.push({ op: 'insert', body: requestBody });
        return { data: { id: `g${calls.length}` } };
      },
      patch: async ({ task, requestBody }: { task: string; requestBody: unknown }) => {
        calls.push({ op: `patch ${task}`, body: requestBody });
        return { data: {} };
      },
    },
  } as unknown as tasks_v1.Tasks;

  it('patches a toggled item and marks it done', async () => {
    const ref = db.doc('lists/L/items/t1');
    await ref.set({ title: 'Milk', checked: false, writeState: 'pending', updatedAt: 'a' });
    expect(await writeListItem(tasks, db, 'L', 't1')).toBe('patched');
    expect(calls.at(-1)).toEqual({
      op: 'patch t1',
      body: { status: 'needsAction', completed: null },
    });
    expect((await ref.get()).get('writeState')).toBe('done');
    expect(await writeListItem(tasks, db, 'L', 't1')).toBe('skipped'); // nothing pending
  });

  it('inserts a board-added item once and moves it to the Google id', async () => {
    const local = db.doc('lists/L/items/local_abc');
    await local.set({
      title: 'Bread',
      checked: false,
      writeState: 'pending',
      origin: 'board',
      updatedAt: 'a',
    });
    const before = calls.length;
    expect(await writeListItem(tasks, db, 'L', 'local_abc')).toBe('inserted');
    expect(calls.length).toBe(before + 1);
    expect((await local.get()).exists).toBe(false);
    const moved = (await db.doc(`lists/L/items/g${before + 1}`).get()).data();
    expect(moved).toMatchObject({ title: 'Bread', writeState: 'done', origin: 'board' });
    expect(moved).not.toHaveProperty('googleId');

    // A retry after the insert but before the move re-uses the stored id.
    await local.set({
      title: 'Jam',
      checked: true,
      writeState: 'pending',
      googleId: 'g_prev',
      updatedAt: 'a',
    });
    const n = calls.length;
    expect(await writeListItem(tasks, db, 'L', 'local_abc')).toBe('inserted');
    expect(calls.length).toBe(n);
    expect((await db.doc('lists/L/items/g_prev').get()).get('title')).toBe('Jam');
  });

  it('rejects a pending item that fails its schema before calling Google', async () => {
    await db
      .doc('lists/L/items/t_bad')
      .set({ checked: 'yes', writeState: 'pending', updatedAt: 'a' });
    const n = calls.length;
    await expect(writeListItem(tasks, db, 'L', 't_bad')).rejects.toThrow();
    expect(calls.length).toBe(n);
  });

  it("carries an added item's aisle into the task notes", async () => {
    await db.doc('lists/L/items/local_aisle').set({
      title: 'Black beans',
      checked: false,
      aisle: 'pantry',
      writeState: 'pending',
      updatedAt: 'a',
    });
    await writeListItem(tasks, db, 'L', 'local_aisle');
    expect(calls.at(-1)).toEqual({
      op: 'insert',
      body: { title: 'Black beans', status: 'needsAction', notes: 'aisle:pantry' },
    });
  });
});
