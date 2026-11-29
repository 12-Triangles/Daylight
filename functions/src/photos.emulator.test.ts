import { deleteApp, getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { addPhotoOnce, deletePhotoOnce } from './photos.js';
import { MAX_PHOTOS } from './photos-model.js';

// Runs under `firebase emulators:exec "npm test"`; skipped without the Storage emulator.
describe.skipIf(!process.env['FIREBASE_STORAGE_EMULATOR_HOST'])(
  'addPhoto / deletePhoto on the emulators',
  { timeout: 30_000 },
  () => {
    const project = process.env['GCLOUD_PROJECT'] ?? 'demo-daylight';
    // photos.ts uses the default app (writeback/job.ts db()), so the bucket goes on it.
    if (!getApps().some((a) => a.name === '[DEFAULT]'))
      initializeApp({ projectId: project, storageBucket: `${project}.appspot.com` });
    const db = getFirestore();
    const bucket = getStorage().bucket();
    afterAll(() => Promise.all(getApps().map((a) => deleteApp(a))));

    const SHRUNK = Buffer.from('shrunk-jpeg');
    const calls: { url: string; body?: string }[] = [];
    const tiny = (status = 201): typeof fetch =>
      (async (url: string | URL, init?: RequestInit) => {
        calls.push({ url: String(url), body: typeof init?.body === 'string' ? init.body : '' });
        if (status !== 201) return new Response('', { status });
        if (String(url).endsWith('/shrink'))
          return Response.json({
            output: { width: 4032, height: 3024, type: 'image/jpeg', url: 'https://tiny.test/out' },
          });
        return new Response(SHRUNK);
      }) as typeof fetch;

    const upload = async (id: string) => {
      await bucket.file(`uploads/u1/${id}`).save(Buffer.from('original'), {
        contentType: 'image/jpeg',
      });
      return `uploads/u1/${id}`;
    };

    beforeEach(async () => {
      calls.length = 0;
      await db.doc('photos/list').delete();
    });

    it('optimizes into photos/, lists it first and deletes the original', async () => {
      await db.doc('photos/list').set({ photos: [{ id: 'old', url: 'x' }] });
      const entry = await addPhotoOnce('u1', await upload('ph1'), 'key', tiny());
      expect(calls.map((c) => c.url)).toEqual([
        'https://api.tinify.com/shrink',
        'https://tiny.test/out',
      ]);
      expect(JSON.parse(calls[1]?.body ?? '{}')).toEqual({
        resize: { method: 'fit', width: 1440, height: 2560 },
      });
      const [saved] = await bucket.file('photos/ph1.jpg').download();
      expect(saved.equals(SHRUNK)).toBe(true);
      expect((await bucket.file('uploads/u1/ph1').exists())[0]).toBe(false);
      const photos = (await db.doc('photos/list').get()).get('photos');
      expect(photos.map((p: { id: string }) => p.id)).toEqual(['ph1', 'old']);
      expect(entry.url).toContain('token=');

      await deletePhotoOnce('ph1');
      expect((await db.doc('photos/list').get()).get('photos')).toEqual([{ id: 'old', url: 'x' }]);
      expect((await bucket.file('photos/ph1.jpg').exists())[0]).toBe(false);
    });

    it('a used-up TinyPNG quota stores nothing and still deletes the original', async () => {
      await expect(addPhotoOnce('u1', await upload('ph2'), 'key', tiny(429))).rejects.toThrow(
        /monthly limit/,
      );
      expect((await bucket.file('photos/ph2.jpg').exists())[0]).toBe(false);
      expect((await bucket.file('uploads/u1/ph2').exists())[0]).toBe(false);
    });

    it('a full screensaver refuses before calling TinyPNG', async () => {
      const full = Array.from({ length: MAX_PHOTOS }, (_, i) => ({ id: `p${i}`, url: '' }));
      await db.doc('photos/list').set({ photos: full });
      await expect(addPhotoOnce('u1', await upload('ph3'), 'key', tiny())).rejects.toThrow(
        /200 photos/,
      );
      expect(calls).toEqual([]);
    });

    it('refuses another person’s upload path', async () => {
      await expect(addPhotoOnce('u2', 'uploads/u1/ph4', 'key', tiny())).rejects.toThrow(
        /your upload/,
      );
    });
  },
);
