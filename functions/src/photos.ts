// Photo screensaver (T-55, docs/architecture.md): an adult's phone uploads a photo to Storage
// `uploads/{uid}/{id}` (storage.rules), then calls:
//   addPhoto({path}):  TinyPNG shrinks it (fit 1440×2560, JPEG) into `photos/{id}.jpg`, its
//                      download URL goes first in `photos/list`, and the upload is deleted.
//   deletePhoto({id}): takes it off the list and deletes the file.
// The board only reads `photos/list`; the token URLs in it work until the photo is deleted.
import { randomUUID } from 'node:crypto';
import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { defineSecret } from 'firebase-functions/params';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import {
  addToList,
  removeFromList,
  tinyError,
  tinyOptions,
  uploadId,
  type PhotoEntry,
} from './photos-model.ts';
import { requireAdult } from './require-adult.ts';
import { db } from './writeback/job.ts';

const tinyKey = defineSecret('TINYPNG_API_KEY');
const DENY = 'Only an adult can change the screensaver photos.';
const FULL = 'The screensaver has 200 photos. Delete some first.';

async function readList(store: Firestore): Promise<PhotoEntry[]> {
  return ((await store.doc('photos/list').get()).get('photos') as PhotoEntry[] | undefined) ?? [];
}

/**
 * TinyPNG's two-step API (tinypng.com/developers/reference): POST the bytes to /shrink, which
 * answers with the compressed output's size and URL; then fetch that URL, POSTing resize or
 * convert options when the photo needs them. Each step that changes the image costs a
 * compression from the monthly quota.
 */
async function optimize(bytes: Buffer, key: string, fetcher: typeof fetch): Promise<Buffer> {
  const auth = { Authorization: `Basic ${Buffer.from(`api:${key}`).toString('base64')}` };
  const shrink = await fetcher('https://api.tinify.com/shrink', {
    method: 'POST',
    headers: auth,
    body: new Uint8Array(bytes),
  });
  if (!shrink.ok) throw tinyFail(shrink.status);
  const { output } = (await shrink.json()) as {
    output: { width: number; height: number; type: string; url: string };
  };
  const opts = tinyOptions(output);
  const res = await fetcher(
    output.url,
    opts
      ? {
          method: 'POST',
          headers: { ...auth, 'Content-Type': 'application/json' },
          body: JSON.stringify(opts),
        }
      : { headers: auth },
  );
  if (!res.ok) throw tinyFail(res.status);
  return Buffer.from(await res.arrayBuffer());
}

function tinyFail(status: number): HttpsError {
  console.warn(`addPhoto: TinyPNG answered ${status}`);
  const { code, message } = tinyError(status);
  return new HttpsError(code, message);
}

/** A Firebase download-token URL. Built here: admin getDownloadURL re-reads the metadata
 *  through the client endpoint, which the Storage emulator's rules refuse. */
function downloadUrl(bucket: string, path: string, token: string): string {
  const host = process.env['FIREBASE_STORAGE_EMULATOR_HOST'];
  const base = host ? `http://${host}` : 'https://firebasestorage.googleapis.com';
  return `${base}/v0/b/${bucket}/o/${encodeURIComponent(path)}?alt=media&token=${token}`;
}

/** One add, split out for the emulator test (which passes a fake fetch). */
export async function addPhotoOnce(
  uid: string,
  path: unknown,
  key: string,
  fetcher: typeof fetch = fetch,
): Promise<PhotoEntry> {
  const id = uploadId(path, uid);
  if (!id) throw new HttpsError('invalid-argument', 'That isn’t your upload.');
  const store = db();
  const bucket = getStorage().bucket();
  const upload = bucket.file(`uploads/${uid}/${id}`);
  try {
    // Checked before spending a TinyPNG compression, and again in the transaction below.
    if (!addToList(await readList(store), { id, url: '' }))
      throw new HttpsError('resource-exhausted', FULL);
    const [bytes] = await upload.download();
    // shortcut: the emulator has no TinyPNG key, so it stores the upload as it is; real
    // deploys always optimize (an empty key there fails the call rather than skip TinyPNG).
    const out =
      !key && process.env['FUNCTIONS_EMULATOR'] === 'true'
        ? bytes
        : await optimize(bytes, key, fetcher);
    const file = bucket.file(`photos/${id}.jpg`);
    const token = randomUUID();
    await file.save(out, {
      contentType: 'image/jpeg',
      // The path never changes, so the board may cache it for good.
      metadata: {
        cacheControl: 'public, max-age=31536000',
        // Admin SDK saves get no download token; this one makes the URL below work.
        metadata: { firebaseStorageDownloadTokens: token },
      },
    });
    const entry = { id, url: downloadUrl(bucket.name, file.name, token) };
    const added = await store.runTransaction(async (tx) => {
      const ref = store.doc('photos/list');
      const list = addToList(((await tx.get(ref)).get('photos') as PhotoEntry[]) ?? [], entry);
      if (list) tx.set(ref, { photos: list, updatedAt: FieldValue.serverTimestamp() });
      return !!list;
    });
    if (!added) {
      await file.delete({ ignoreNotFound: true });
      throw new HttpsError('resource-exhausted', FULL);
    }
    return entry;
  } finally {
    // Only the optimized copy is kept.
    await upload.delete({ ignoreNotFound: true }).catch(() => undefined);
  }
}

export async function deletePhotoOnce(id: unknown): Promise<void> {
  if (typeof id !== 'string' || !/^[\w-]{1,64}$/.test(id))
    throw new HttpsError('invalid-argument', 'No such photo.');
  const store = db();
  await store.runTransaction(async (tx) => {
    const ref = store.doc('photos/list');
    const list = ((await tx.get(ref)).get('photos') as PhotoEntry[] | undefined) ?? [];
    tx.set(ref, { photos: removeFromList(list, id), updatedAt: FieldValue.serverTimestamp() });
  });
  await getStorage().bucket().file(`photos/${id}.jpg`).delete({ ignoreNotFound: true });
}

export const addPhoto = onCall({ secrets: [tinyKey], timeoutSeconds: 120 }, async (req) => {
  await requireAdult(req, DENY);
  const path = (req.data as { path?: unknown } | null)?.path;
  const key = process.env['FUNCTIONS_EMULATOR'] === 'true' ? '' : tinyKey.value();
  return addPhotoOnce(req.auth?.uid ?? '', path, key);
});

export const deletePhoto = onCall(async (req) => {
  await requireAdult(req, DENY);
  await deletePhotoOnce((req.data as { id?: unknown } | null)?.id);
  return {};
});
