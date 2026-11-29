// Rules tests (T-55) for storage.rules, on the Storage + Firestore emulators. The emulator
// loads storage.rules from firebase.json; its `firestore.exists` reads this project's
// Firestore emulator, so the adult allow-list is seeded there. Skipped without the emulators.
import { deleteApp as deleteAdminApp, initializeApp as initAdmin } from 'firebase-admin/app';
import { getFirestore as adminFirestore } from 'firebase-admin/firestore';
import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  connectStorageEmulator,
  getBytes,
  getStorage,
  ref,
  uploadBytes,
  type FirebaseStorage,
} from 'firebase/storage';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const host = process.env['FIREBASE_STORAGE_EMULATOR_HOST'];
const projectId = process.env['GCLOUD_PROJECT'] ?? 'demo-daylight';
const bucket = `${projectId}.appspot.com`;

describe.skipIf(!host || !process.env['FIRESTORE_EMULATOR_HOST'])('storage.rules', () => {
  const [hostname = '127.0.0.1', port = '9199'] = (host ?? '').split(':');
  const adminApp = initAdmin({ projectId }, 'storage-rules-admin');
  const apps: FirebaseApp[] = [];

  function as(token?: Record<string, unknown>): FirebaseStorage {
    const app = initializeApp(
      { projectId, apiKey: 'fake', storageBucket: bucket },
      `storage-rules-${apps.length}`,
    );
    const storage = getStorage(app);
    connectStorageEmulator(
      storage,
      hostname,
      Number(port),
      token ? { mockUserToken: token as never } : {},
    );
    apps.push(app);
    return storage;
  }
  const adult = as({ sub: 'alex', email: 'Alex@example.com', email_verified: true });
  const unverified = as({ sub: 'alex', email: 'alex@example.com', email_verified: false });
  const outsider = as({ sub: 'eve', email: 'eve@example.com', email_verified: true });
  const board = as({ sub: 'board1', firebase: { sign_in_provider: 'anonymous' } });

  const jpeg = { contentType: 'image/jpeg' };
  const bytes = new Uint8Array([1, 2, 3]);
  const put = (s: FirebaseStorage, path: string, meta = jpeg, data = bytes) =>
    uploadBytes(ref(s, path), data, meta);
  const ok = (p: Promise<unknown>) => expect(p).resolves.toBeTruthy();
  const denied = (p: Promise<unknown>) =>
    expect(p).rejects.toMatchObject({ code: 'storage/unauthorized' });

  beforeAll(async () => {
    await adminFirestore(adminApp).doc('adultEmails/alex@example.com').set({});
  });
  afterAll(() => Promise.all([...apps.map((a) => deleteApp(a)), deleteAdminApp(adminApp)]));

  it('an adult uploads an image into their own folder only', async () => {
    await ok(put(adult, 'uploads/alex/ph_1'));
    await ok(put(adult, 'uploads/alex/ph_2', { contentType: 'image/png' }));
    await denied(put(adult, 'uploads/eve/ph_1'));
    await denied(put(adult, 'uploads/alex/ph_1', { contentType: 'image/heic' }));
    await denied(put(adult, 'uploads/alex/ph_1', { contentType: 'text/html' }));
    await denied(put(adult, 'uploads/alex/x.y'));
    await denied(put(adult, 'photos/ph_1.jpg'));
  });

  it('nobody else uploads, and no client reads', async () => {
    await denied(put(unverified, 'uploads/alex/ph_3'));
    await denied(put(outsider, 'uploads/eve/ph_3'));
    await denied(put(board, 'uploads/board1/ph_3'));
    await denied(put(as(), 'uploads/alex/ph_3'));
    await denied(getBytes(ref(adult, 'uploads/alex/ph_1')));
    await denied(getBytes(ref(board, 'photos/ph_1.jpg')));
  });

  it('refuses 20 MB and over', async () => {
    await denied(put(adult, 'uploads/alex/big', jpeg, new Uint8Array(20 * 1024 * 1024)));
  });
});
