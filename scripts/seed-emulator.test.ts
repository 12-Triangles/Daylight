import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { afterAll, describe, expect, it } from 'vitest';
import { seed } from './seed-emulator.ts';

// Runs under `firebase emulators:exec "npm test"`; skipped when no emulator is up.
describe.skipIf(!process.env['FIRESTORE_EMULATOR_HOST'])(
  'emulator seed',
  { timeout: 30_000 },
  () => {
    const app = initializeApp({ projectId: 'demo-seed-test' }, 'seed-test');
    const db = getFirestore(app);
    afterAll(() => deleteApp(app));

    it('writes the fixture and is idempotent', async () => {
      const first = await seed(db);
      expect(await seed(db)).toBe(first);
      expect((await db.collection('meta').get()).size).toBe(1);
    });
  },
);
