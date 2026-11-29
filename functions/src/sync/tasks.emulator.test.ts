import type { tasks_v1 } from '@googleapis/tasks';
import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { syncTasksOnce } from './tasks.js';

// Runs under `firebase emulators:exec "npm test"`; skipped when no emulator is up.
describe.skipIf(!process.env['FIRESTORE_EMULATOR_HOST'])(
  'syncTasks on the emulator',
  { timeout: 30_000 },
  () => {
    const app = initializeApp({ projectId: 'demo-tasks-test' }, 'tasks-test');
    const db = getFirestore(app);
    afterAll(() => deleteApp(app));

    // Mocked Google client: lists and their tasks.
    let lists: tasks_v1.Schema$TaskList[] = [];
    let tasks: Record<string, tasks_v1.Schema$Task[]> = {};
    const api = {
      tasklists: { list: async () => ({ data: { items: lists } }) },
      tasks: {
        list: async ({ tasklist }: { tasklist: string }) => ({
          data: { items: tasks[tasklist] ?? [] },
        }),
      },
    } as unknown as tasks_v1.Tasks;
    const task = (id: string, title: string, extra: tasks_v1.Schema$Task = {}) => ({
      id,
      title,
      status: 'needsAction',
      position: id,
      updated: new Date().toISOString(),
      ...extra,
    });

    it('mirrors lists and items, skips pending board edits, and cleans up deletions', async () => {
      // A name no seed uses: lists match owners by name, and other tests seed "Alex".
      await db.doc('members/mem_t_alex').set({ name: 'Quill', isKid: false });
      lists = [
        { id: 'tl_g', title: 'Grocery' },
        { id: 'tl_a', title: 'To-Do · Quill' },
        { id: 'tl_x', title: 'My Tasks' },
      ];
      tasks = { tl_g: [task('t_milk', 'Milk', { notes: 'aisle:dairy' }), task('t_eggs', 'Eggs')] };

      expect(await syncTasksOnce(api, db)).toMatchObject({ lists: 2, written: 2 });
      expect((await db.doc('lists/tl_a').get()).data()).toEqual({
        title: 'Quill',
        kind: 'adult',
        memberId: 'mem_t_alex',
      });
      expect((await db.doc('lists/tl_x').get()).exists).toBe(false);
      expect((await db.doc('lists/tl_g/items/t_milk').get()).get('aisle')).toBe('dairy');
      expect(await syncTasksOnce(api, db)).toMatchObject({ written: 0, deleted: 0 });

      // The board checks Milk (not yet written back) while Google renames it: the board wins until T-14.
      await db
        .doc('lists/tl_g/items/t_milk')
        .update({ checked: true, writeState: 'pending', origin: 'board' });
      await db
        .doc('lists/tl_g/items/local_abc')
        .set({ title: 'Bread', checked: false, writeState: 'pending' });
      tasks['tl_g'] = [task('t_milk', 'Whole milk', { notes: 'aisle:dairy' })];
      expect(await syncTasksOnce(api, db)).toMatchObject({ written: 0, deleted: 1, pending: 1 });
      const milk = (await db.doc('lists/tl_g/items/t_milk').get()).data();
      expect(milk).toMatchObject({ title: 'Milk', checked: true, writeState: 'pending' });
      expect((await db.doc('lists/tl_g/items/local_abc').get()).exists).toBe(true); // never in Google yet
      expect((await db.doc('lists/tl_g/items/t_eggs').get()).exists).toBe(false);

      // Write-back done: Google now shows it checked, and the sync takes over again.
      await db.doc('lists/tl_g/items/t_milk').update({ writeState: 'done' });
      tasks['tl_g'] = [
        task('t_milk', 'Whole milk', { status: 'completed', completed: new Date().toISOString() }),
      ];
      expect(await syncTasksOnce(api, db)).toMatchObject({ written: 1, pending: 0 });
      expect((await db.doc('lists/tl_g/items/t_milk').get()).data()).toMatchObject({
        title: 'Whole milk',
        checked: true,
        writeState: 'done',
        origin: 'board',
      });

      // A list removed from Google goes, items and all.
      lists = [{ id: 'tl_a', title: 'To-Do · Quill' }];
      await syncTasksOnce(api, db);
      expect((await db.doc('lists/tl_g').get()).exists).toBe(false);
      expect((await db.collection('lists/tl_g/items').get()).size).toBe(0);
    });

    it('keeps a tap that lands between the read and the write', async () => {
      lists = [{ id: 'tl_r', title: 'Family To-Do' }];
      tasks = { tl_r: [task('t_trash', 'Trash')] };
      await syncTasksOnce(api, db);
      const ref = db.doc('lists/tl_r/items/t_trash');
      const oldHash = (await db.doc('_tasksSync/tl_r').get()).get('hashes.t_trash');

      // Google renames it; the kid taps right after the sync reads the item.
      tasks['tl_r'] = [task('t_trash', 'Take out trash')];
      const realGetAll = db.getAll.bind(db);
      let tapped = false;
      const spy = vi.spyOn(db, 'getAll').mockImplementation(async (...refs) => {
        const snaps = await realGetAll(...refs);
        // doc.get() also goes through getAll; tap only after the items read.
        const first = refs[0];
        if (!tapped && first && 'path' in first && first.path === ref.path) {
          tapped = true;
          await ref.update({ checked: true, writeState: 'pending' });
        }
        return snaps;
      });
      expect(await syncTasksOnce(api, db)).toMatchObject({ written: 0, pending: 1 });
      spy.mockRestore();
      expect((await ref.get()).data()).toMatchObject({
        title: 'Trash',
        checked: true,
        writeState: 'pending',
      });
      expect((await db.doc('_tasksSync/tl_r').get()).get('hashes.t_trash')).toBe(oldHash);

      // Once write-back is done, the next run picks up Google's change.
      await ref.update({ writeState: 'done' });
      tasks['tl_r'] = [
        task('t_trash', 'Take out trash', {
          status: 'completed',
          completed: new Date().toISOString(),
        }),
      ];
      expect(await syncTasksOnce(api, db)).toMatchObject({ written: 1, pending: 0 });
      expect((await ref.get()).data()).toMatchObject({ title: 'Take out trash', checked: true });
    });
  },
);
