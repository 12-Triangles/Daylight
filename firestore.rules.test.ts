// Rules tests (T-19) for firestore.rules, on the Firestore emulator. Each actor is a client
// SDK instance with a mock auth token; the rules are loaded into this test's own project,
// so a shared emulator's other projects keep theirs. Skipped when no emulator is up.
import { readFileSync } from 'node:fs';
import { deleteApp as deleteAdminApp, initializeApp as initAdmin } from 'firebase-admin/app';
import { getFirestore as adminFirestore } from 'firebase-admin/firestore';
import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  addDoc,
  collection,
  connectFirestoreEmulator,
  deleteDoc,
  doc,
  getDoc,
  getFirestore,
  setDoc,
  terminate,
  updateDoc,
  type Firestore,
} from 'firebase/firestore';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PERSON_COLORS, SETTINGS_KEYS, settingsKeys } from '@daylight/shared';
import { completionId, nextCompletionId, sharedCompletionId } from './packages/shared/src/ids.ts';

const host = process.env['FIRESTORE_EMULATOR_HOST'];
const projectId = 'demo-rules-test';

describe.skipIf(!host)('firestore.rules', () => {
  const [hostname = '127.0.0.1', port = '8080'] = (host ?? '').split(':');
  const adminApp = initAdmin({ projectId }, 'rules-admin');
  const admin = adminFirestore(adminApp);
  const apps: FirebaseApp[] = [];
  const dbs: Firestore[] = [];

  /** A client signed in as `token` (undefined = signed out). */
  function as(token?: Record<string, unknown>): Firestore {
    const app = initializeApp({ projectId, apiKey: 'fake' }, `rules-${apps.length}`);
    const db = getFirestore(app);
    connectFirestoreEmulator(
      db,
      hostname,
      Number(port),
      token ? { mockUserToken: token as never } : {},
    );
    apps.push(app);
    dbs.push(db);
    return db;
  }
  const soon = () => Date.now() + 10 * 60_000;
  const board = as({ sub: 'board1', firebase: { sign_in_provider: 'anonymous' } });
  const unlocked = as({
    sub: 'board1',
    adultUntil: soon(),
    firebase: { sign_in_provider: 'anonymous' },
  });
  const expired = as({
    sub: 'board1',
    adultUntil: Date.now() - 1000,
    firebase: { sign_in_provider: 'anonymous' },
  });
  const stranger = as({ sub: 'board2', firebase: { sign_in_provider: 'anonymous' } }); // not paired
  const adult = as({ sub: 'alex', email: 'Alex@example.com', email_verified: true });
  const unverified = as({ sub: 'alex2', email: 'alex@example.com', email_verified: false });
  const outsider = as({ sub: 'eve', email: 'eve@example.com', email_verified: true });
  const anon = as();

  const ok = (p: Promise<unknown>) => expect(p).resolves.not.toThrow();
  const denied = (p: Promise<unknown>) =>
    expect(p).rejects.toMatchObject({ code: 'permission-denied' });

  beforeAll(async () => {
    const res = await fetch(`http://${host}/emulator/v1/projects/${projectId}:securityRules`, {
      method: 'PUT',
      body: JSON.stringify({
        rules: {
          files: [{ name: 'firestore.rules', content: readFileSync('firestore.rules', 'utf8') }],
        },
      }),
    });
    expect(res.ok, await res.text()).toBe(true);
    await fetch(`http://${host}/emulator/v1/projects/${projectId}/databases/(default)/documents`, {
      method: 'DELETE',
    });
    const seed: Record<string, object> = {
      'devices/board1': { label: 'Kitchen', pairedBy: 'alex@example.com', pairedAt: '2026-11-16' },
      'adultEmails/alex@example.com': {},
      'members/mem_mia': { name: 'Mia' },
      'members/mem_leo': { name: 'Leo' },
      'chores/chr_dishes': { title: 'Dishes', assignee: 'mem_mia,mem_leo' },
      'chores/chr_trash': { title: 'Trash', assignee: '*' },
      'chores/chr_1': { title: 'Bed', assignee: 'mem_mia' },
      'events/fam_e1': { title: 'Swim' },
      'settings/board': { timezone: 'America/Chicago' },
      'lists/tl_g': { title: 'Grocery', kind: 'grocery' },
      'lists/tl_g/items/t1': { title: 'Milk', checked: false, updatedAt: 'x', writeState: 'done' },
      'rewards/rw_1': { title: 'Movie night', starCost: 10 },
      'starBalances/mem_mia': { balance: 12 },
      'starBalances/mem_leo': { balance: 3 },
      'importQueue/imq_1': { status: 'pending', kind: 'event', extracted: {} },
      'importQueue/imq_busy': { status: 'pending', kind: 'event', writeState: 'pending' },
      'importQueue/imq_err': {
        status: 'pending',
        kind: 'event',
        writeState: 'error',
        applyError: 'x',
      },
      'importQueue/imq_done': { status: 'approved', kind: 'event' },
      'kidaLog/l1': { action: 'create_event' },
      '_sync/fam': { syncToken: 't' },
      'pinAttempts/board1': { count: 1 },
      'photos/list': { photos: [] },
      'fcmTokens/tokA': { email: 'alex@example.com', platform: 'ios', createdAt: 'x' },
    };
    for (const [path, data] of Object.entries(seed)) await admin.doc(path).set(data);
  });
  afterAll(async () => {
    await Promise.all(dbs.map((d) => terminate(d)));
    await Promise.all(apps.map((a) => deleteApp(a)));
    await deleteAdminApp(adminApp);
  });

  it('lets paired boards and adults read UI data, and nobody else', async () => {
    for (const db of [board, adult]) {
      await ok(getDoc(doc(db, 'members/mem_mia')));
      await ok(getDoc(doc(db, 'events/fam_e1')));
      await ok(getDoc(doc(db, 'settings/board')));
      await ok(getDoc(doc(db, 'lists/tl_g/items/t1')));
      await ok(getDoc(doc(db, 'photos/list'))); // the screensaver's photo URLs (T-55)
    }
    await denied(getDoc(doc(stranger, 'photos/list')));
    for (const db of [stranger, unverified, outsider, anon])
      await denied(getDoc(doc(db, 'members/mem_mia')));
    await ok(getDoc(doc(stranger, 'devices/board2'))); // its own pairing doc, before pairing
    await denied(getDoc(doc(stranger, 'devices/board1')));
  });

  it('keeps internal collections and KIDA data away from devices', async () => {
    for (const db of [board, unlocked, adult]) {
      await denied(getDoc(doc(db, '_sync/fam')));
      await denied(getDoc(doc(db, 'pinAttempts/board1')));
      await denied(setDoc(doc(db, 'photos/list'), { photos: [] }));
    }
    await denied(getDoc(doc(board, 'importQueue/imq_1'))); // KIDA badges: adult views only
    await denied(getDoc(doc(board, 'kidaLog/l1')));
    await ok(getDoc(doc(unlocked, 'importQueue/imq_1')));
    await ok(getDoc(doc(adult, 'kidaLog/l1')));
    await denied(getDoc(doc(expired, 'importQueue/imq_1')));
  });

  it('never lets a device write a synced collection', async () => {
    for (const db of [board, unlocked, adult]) {
      await denied(setDoc(doc(db, 'members/mem_x'), { name: 'X' }));
      await denied(updateDoc(doc(db, 'events/fam_e1'), { title: 'Hacked' }));
      await denied(setDoc(doc(db, 'starBalances/mem_mia'), { balance: 999 }));
      await denied(setDoc(doc(db, 'ledger/x'), { delta: 5 }));
      await denied(setDoc(doc(db, 'weather/current'), { tempF: 1 }));
      await denied(setDoc(doc(db, 'settings/board'), { timezone: 'UTC' }));
    }
  });

  it('allows the board’s completions, append-only', async () => {
    const c = {
      date: '2026-11-16',
      taskId: 'chr_1',
      taskType: 'chore',
      memberId: 'mem_mia',
      completedAt: '2026-11-16T07:00:00Z',
      by: 'board',
      undone: false,
    };
    // Ids come from the board's own writer, so a grammar the rules don't accept fails here.
    const tap = { taskId: 'chr_1', memberId: 'mem_mia' };
    const first = `completions/${nextCompletionId(c.date, { ...tap, done: false }, [], c.completedAt)}`;
    await ok(setDoc(doc(board, first), c));
    await denied(setDoc(doc(board, first), { ...c, undone: true })); // no edits
    const wrong = completionId(c.date, 'chr_2', 'mem_mia');
    await denied(setDoc(doc(board, `completions/${wrong}`), c)); // id must match
    const undo = nextCompletionId(c.date, { ...tap, done: true }, [c], '2026-11-16T07:01:00.123Z');
    await ok(setDoc(doc(board, `completions/${undo}`), { ...c, undone: true }));
    await denied(
      setDoc(doc(stranger, `completions/${completionId(c.date, 'chr_1', 'mem_leo')}`), {
        ...c,
        memberId: 'mem_leo',
      }),
    );
  });

  it('lets the first tap on a shared chore win, only the doer undo it, and anyone reclaim it', async () => {
    const c = {
      date: '2026-11-16',
      taskId: 'chr_dishes',
      taskType: 'chore',
      memberId: 'mem_mia',
      completedAt: '2026-11-16T07:00:00Z',
      by: 'board',
      undone: false,
    };
    // Each round's claim/undo id from the shared writer (`at` is unused for shared taps).
    const id = (round: number, done = false) =>
      `completions/${nextCompletionId(c.date, { taskId: c.taskId, memberId: c.memberId, done, shared: { round } }, [], c.completedAt)}`;
    const base = id(0);
    // Race: Mia's tap lands first; Leo's tap at the same moment hits the same doc and loses.
    await ok(setDoc(doc(board, base), c));
    await denied(setDoc(doc(adult, base), { ...c, memberId: 'mem_leo', by: 'phone' }));
    expect((await admin.doc(base).get()).get('memberId')).toBe('mem_mia');

    // Nobody can claim round 1 while Mia's claim stands.
    await denied(setDoc(doc(board, id(1)), { ...c, memberId: 'mem_leo' }));

    // Undo: Leo can't undo Mia's chore; Mia can, once.
    await denied(setDoc(doc(board, id(0, true)), { ...c, memberId: 'mem_leo', undone: true }));
    await ok(setDoc(doc(board, id(0, true)), { ...c, undone: true }));
    await denied(setDoc(doc(board, id(0, true)), { ...c, undone: true }));

    // After the undo anyone on it can claim round 1, first tap wins again, and the new doer
    // (not Mia) is the one who can undo it.
    await ok(setDoc(doc(board, id(1)), { ...c, memberId: 'mem_leo' }));
    await denied(setDoc(doc(adult, id(1)), { ...c, by: 'phone' }));
    await denied(setDoc(doc(board, id(1, true)), { ...c, undone: true }));
    await ok(setDoc(doc(board, id(1, true)), { ...c, memberId: 'mem_leo', undone: true }));
    await denied(setDoc(doc(board, id(3)), c)); // rounds can't be skipped
    await ok(setDoc(doc(board, id(2)), c)); // Mia takes it back
    // A claim must be done, an undo undone.
    await denied(setDoc(doc(board, id(2, true)), c));

    // `*` is every member; someone not assigned can't claim a shared chore, nor a solo one.
    const trash = { ...c, taskId: 'chr_trash', memberId: 'mem_leo' };
    await ok(
      setDoc(doc(board, `completions/${sharedCompletionId(c.date, 'chr_trash', 0)}`), trash),
    );
    await denied(
      setDoc(doc(board, `completions/${sharedCompletionId(c.date, 'chr_trash', 0, true)}`), {
        ...trash,
        memberId: 'mem_alex',
        undone: true,
      }),
    );
    await denied(
      setDoc(doc(board, `completions/${sharedCompletionId(c.date, 'chr_1', 0)}`), {
        ...c,
        taskId: 'chr_1',
      }),
    );
    // Nobody may pose as the shared slot itself.
    await denied(
      setDoc(doc(board, `completions/${sharedCompletionId(c.date, 'chr_1', 0)}`), {
        ...c,
        taskId: 'chr_1',
        memberId: 'shared',
      }),
    );
  });

  it('allows list toggles and local adds only', async () => {
    const t = doc(board, 'lists/tl_g/items/t1');
    await ok(
      updateDoc(t, { checked: true, updatedAt: 'y', writeState: 'pending', origin: 'board' }),
    );
    await denied(updateDoc(t, { title: 'Beer', writeState: 'pending', origin: 'board' }));
    await denied(updateDoc(t, { checked: false, writeState: 'done', origin: 'board' }));
    const item = {
      title: 'Eggs',
      checked: false,
      position: '0',
      updatedAt: 'y',
      kidaOwned: false,
      writeState: 'pending',
      origin: 'board',
    };
    await ok(setDoc(doc(board, 'lists/tl_g/items/local_abc123'), item));
    await ok(setDoc(doc(board, 'lists/tl_g/items/local_abc126'), { ...item, aisle: 'produce' }));
    await denied(setDoc(doc(board, 'lists/tl_g/items/local_abc127'), { ...item, aisle: 'No!' }));
    await denied(setDoc(doc(board, 'lists/tl_g/items/t99'), item)); // must be a local id
    await denied(setDoc(doc(board, 'lists/tl_nope/items/local_abc124'), item)); // unknown list
    await denied(setDoc(doc(board, 'lists/tl_g/items/local_abc125'), { ...item, kidaOwned: true }));
    // A local item can't be toggled until the write-back gives it its Tasks id.
    await denied(
      updateDoc(doc(board, 'lists/tl_g/items/local_abc123'), {
        checked: true,
        updatedAt: 'z',
        writeState: 'pending',
        origin: 'board',
      }),
    );
    await denied(deleteDoc(t));
  });

  it('puts adult writes behind the PIN or a phone adult', async () => {
    const pe = {
      title: 'Dentist',
      start: '2026-11-20T09:00:00-06:00',
      end: '2026-11-20T10:00:00-06:00',
      allDay: false,
      memberIds: ['mem_mia'],
      createdBy: 'board-pin',
      writeState: 'pending',
    };
    await denied(addDoc(collection(board, 'proposedEvents'), pe));
    await denied(addDoc(collection(expired, 'proposedEvents'), pe));
    await ok(addDoc(collection(unlocked, 'proposedEvents'), pe));
    await denied(
      addDoc(collection(unlocked, 'proposedEvents'), { ...pe, createdBy: 'alex@example.com' }),
    ); // board can't claim a person
    await ok(addDoc(collection(adult, 'proposedEvents'), { ...pe, createdBy: 'alex@example.com' }));
    await denied(
      addDoc(collection(adult, 'proposedEvents'), {
        ...pe,
        createdBy: 'alex@example.com',
        writeState: 'done',
      }),
    );

    // Edits (T-22b) target any synced event; Functions writes only notes to non-board ones.
    await admin.doc('events/fam_evB').set({ source: 'board' });
    await admin.doc('events/fam_evG').set({ source: 'google' });
    await ok(addDoc(collection(unlocked, 'proposedEvents'), { ...pe, editOf: 'fam_evB' }));
    const note = { ...pe, editOf: 'fam_evG', description: 'Bring shin guards' };
    await ok(addDoc(collection(unlocked, 'proposedEvents'), note));
    await denied(
      addDoc(collection(unlocked, 'proposedEvents'), { ...note, description: 'x'.repeat(2001) }),
    );
    await denied(addDoc(collection(unlocked, 'proposedEvents'), { ...pe, editOf: 'fam_none' }));
    await ok(addDoc(collection(unlocked, 'proposedEvents'), { ...note, reminderMinutes: 30 }));
    await ok(addDoc(collection(unlocked, 'proposedEvents'), { ...note, reminderMinutes: null }));
    for (const bad of [-1, 40321, 1.5, '30'])
      await denied(addDoc(collection(unlocked, 'proposedEvents'), { ...pe, reminderMinutes: bad }));

    const edit = {
      target: 'settings',
      key: 'week_start',
      value: 'mon',
      by: 'board-pin',
      at: '2026-11-16T09:00:00Z',
      writeState: 'pending',
    };
    await denied(addDoc(collection(board, 'settingsEdits'), edit));
    await ok(addDoc(collection(unlocked, 'settingsEdits'), edit));
    await denied(addDoc(collection(unlocked, 'settingsEdits'), { ...edit, value: 'wed' }));
    const zip = { ...edit, key: 'weather_location', value: '68022' }; // T-45: US zips only
    await ok(addDoc(collection(unlocked, 'settingsEdits'), zip));
    await denied(addDoc(collection(unlocked, 'settingsEdits'), { ...zip, value: 'Evanston, IL' }));
    await ok(
      addDoc(collection(unlocked, 'settingsEdits'), {
        target: 'member',
        memberId: 'mem_mia',
        key: 'color',
        value: 'rose',
        by: 'board-pin',
        at: 'x',
        writeState: 'pending',
      }),
    );
  });

  // Parity with packages/shared SETTINGS_KEYS: the rules' hand-written checks must take every
  // sample the zod schema takes and refuse every one it refuses.
  it('takes the same Settings edit values as the shared table', async () => {
    const meta = { by: 'board-pin', at: '2026-11-16T09:00:00Z', writeState: 'pending' };
    for (const key of settingsKeys) {
      for (const value of SETTINGS_KEYS[key].ok)
        await ok(
          addDoc(collection(unlocked, 'settingsEdits'), {
            ...meta,
            target: 'settings',
            key,
            value,
          }),
        );
      for (const value of SETTINGS_KEYS[key].bad)
        await denied(
          addDoc(collection(unlocked, 'settingsEdits'), {
            ...meta,
            target: 'settings',
            key,
            value,
          }),
        );
    }
    for (const value of PERSON_COLORS)
      await ok(
        addDoc(collection(unlocked, 'settingsEdits'), {
          ...meta,
          target: 'member',
          memberId: 'mem_mia',
          key: 'color',
          value,
        }),
      );
  });

  it('redeems only what a reward costs and a kid can afford', async () => {
    const r = {
      memberId: 'mem_mia',
      rewardId: 'rw_1',
      starCost: 10,
      at: '2026-11-16T09:00:00Z',
      by: 'board',
    };
    await denied(addDoc(collection(board, 'rewardRedemptions'), r)); // behind the PIN (T-26)
    await ok(addDoc(collection(unlocked, 'rewardRedemptions'), r));
    await denied(addDoc(collection(unlocked, 'rewardRedemptions'), { ...r, starCost: 1 }));
    await denied(addDoc(collection(unlocked, 'rewardRedemptions'), { ...r, memberId: 'mem_leo' })); // 3 stars
  });

  it('takes one Review decision per pending item, from an adult', async () => {
    const d = (by: string, action = 'approve') => ({
      decision: { action, by, at: '2026-11-16T09:00:00Z' },
    });
    await denied(updateDoc(doc(board, 'importQueue/imq_1'), d('board-pin')));
    await denied(updateDoc(doc(unlocked, 'importQueue/imq_1'), d('alex@example.com')));
    await denied(
      updateDoc(doc(unlocked, 'importQueue/imq_1'), { ...d('board-pin'), status: 'approved' }),
    );
    await denied(updateDoc(doc(unlocked, 'importQueue/imq_1'), d('board-pin', 'apply-everything')));
    await ok(
      updateDoc(doc(unlocked, 'importQueue/imq_1'), {
        decision: { ...d('board-pin').decision, edited: { title: 'X' } },
      }),
    );
    await ok(updateDoc(doc(adult, 'importQueue/imq_1'), d('alex@example.com', 'reject')));
    await denied(updateDoc(doc(adult, 'importQueue/imq_busy'), d('alex@example.com'))); // being applied
    await denied(updateDoc(doc(adult, 'importQueue/imq_done'), d('alex@example.com')));
    // Retry after a failed apply: the decision again, with the apply state cleared.
    const { deleteField } = await import('firebase/firestore');
    await denied(updateDoc(doc(adult, 'importQueue/imq_err'), d('alex@example.com')));
    await ok(
      updateDoc(doc(adult, 'importQueue/imq_err'), {
        ...d('alex@example.com'),
        writeState: deleteField(),
        applyError: deleteField(),
      }),
    );
  });

  it('lets adults register their own push tokens and pair boards', async () => {
    const t = { email: 'alex@example.com', platform: 'android', createdAt: '2026-11-16T09:00:00Z' };
    await ok(setDoc(doc(adult, 'fcmTokens/tokB'), t));
    await denied(setDoc(doc(adult, 'fcmTokens/tokC'), { ...t, email: 'jordan@example.com' }));
    await denied(setDoc(doc(board, 'fcmTokens/tokD'), t)); // the board never uses FCM
    await denied(setDoc(doc(outsider, 'fcmTokens/tokE'), { ...t, email: 'eve@example.com' }));
    await ok(getDoc(doc(adult, 'fcmTokens/tokA')));
    await ok(deleteDoc(doc(adult, 'fcmTokens/tokA')));

    const pair = { label: 'Hall', pairedBy: 'alex@example.com', pairedAt: '2026-11-16T09:00:00Z' };
    await denied(setDoc(doc(unlocked, 'devices/board3'), pair));
    await denied(setDoc(doc(adult, 'devices/board3'), { ...pair, pairedBy: 'eve@example.com' }));
    await ok(setDoc(doc(adult, 'devices/board3'), pair));
    await ok(deleteDoc(doc(adult, 'devices/board3')));
  });
});
