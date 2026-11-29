import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { permanent } from './apply-model.js';
import { recordFailure, writebackJob } from './job.js';
import { RETRY_WINDOW_MS } from './rows.js';

// Runs under `firebase emulators:exec "npm test"`; skipped when no emulator is up.
describe.skipIf(!process.env['FIRESTORE_EMULATOR_HOST'])('write-back job lifecycle', () => {
  const app = initializeApp({ projectId: 'demo-job-test' }, 'job-test');
  const db = getFirestore(app);
  const now = () => new Date().toISOString();
  let sheet: string | undefined;
  beforeAll(() => {
    sheet = process.env['DAYLIGHT_SHEET_ID'];
    process.env['DAYLIGHT_SHEET_ID'] = 'S'; // googleReady()
  });
  afterAll(async () => {
    if (sheet === undefined) delete process.env['DAYLIGHT_SHEET_ID'];
    else process.env['DAYLIGHT_SHEET_ID'] = sheet;
    await deleteApp(app);
  });

  const errorDoc = (id: string) => ({ doc: `jobTest/${id}`, fields: (msg: string) => ({ msg }) });
  const state = async (id: string) => (await db.doc(`jobTest/${id}`).get()).data();

  it('rethrows a retryable error inside the window and leaves the doc alone', async () => {
    await db.doc('jobTest/retry').set({ writeState: 'pending' });
    const work = () => Promise.reject(Object.assign(new Error('busy'), { status: 503 }));
    await expect(writebackJob(now(), work, errorDoc('retry'), db)).rejects.toThrow('busy');
    expect(await state('retry')).toEqual({ writeState: 'pending' });
  });

  it('gives up on a permanent error and marks the doc and sync status', async () => {
    await db.doc('jobTest/perm').set({ writeState: 'pending' });
    await writebackJob(now(), () => Promise.reject(permanent('bad')), errorDoc('perm'), db);
    expect(await state('perm')).toEqual({ writeState: 'error', msg: 'bad' });
    expect((await db.doc('syncStatus/writeback').get()).get('state')).toBe('lagging');
  });

  it('gives up once the retry window has passed', async () => {
    const old = new Date(Date.now() - RETRY_WINDOW_MS - 1000).toISOString();
    const work = () => Promise.reject(Object.assign(new Error('busy'), { status: 503 }));
    await writebackJob(old, work, errorDoc('old'), db);
    expect(await state('old')).toMatchObject({ writeState: 'error' });
  });

  it('gives up at once on a doc that fails its schema', async () => {
    await writebackJob(
      now(),
      async () => z.object({ a: z.string() }).parse({}),
      errorDoc('zod'),
      db,
    );
    expect(await state('zod')).toMatchObject({ writeState: 'error' });
  });

  it('marks sync ok on success', async () => {
    await writebackJob(now(), async () => undefined, undefined, db);
    expect((await db.doc('syncStatus/writeback').get()).get('state')).toBe('ok');
  });

  it('records a revoked grant as auth_failed, unless the job is not auth-aware', async () => {
    const revoked = new Error('invalid_grant');
    const state = async () => (await db.doc('syncStatus/jobTestSync').get()).get('state');
    await recordFailure(db, 'jobTestSync', revoked);
    expect(await state()).toBe('auth_failed');
    await recordFailure(db, 'jobTestSync', revoked, false);
    expect(await state()).toBe('lagging');
  });
});
