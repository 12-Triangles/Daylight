import type { gmail_v1 } from '@googleapis/gmail';
import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { alertFor, type Alert } from './notify-model.js';
import { registerToken, sendAlert, sendReminders } from './notify.js';

// Runs under `firebase emulators:exec "npm test"`; skipped when no emulator is up.
describe.skipIf(!process.env['FIRESTORE_EMULATOR_HOST'])('notify on the emulator', () => {
  const app = initializeApp({ projectId: 'demo-notify-test' }, 'notify-test');
  const db = getFirestore(app);
  afterAll(() => deleteApp(app));

  // Mocked FCM and Gmail.
  let sent: unknown[] = [];
  let multicast: { tokens: string[] }[] = [];
  let subscribed: string[] = [];
  let pushFails = false;
  let badToken = false;
  const fcm = {
    send: async (m: unknown) => {
      if (pushFails) throw new Error('fcm down');
      sent.push(m);
      return 'id';
    },
    sendEachForMulticast: async (m: { tokens: string[] }) => {
      multicast.push(m);
      const responses = m.tokens.map((t) =>
        t === 'dead'
          ? { success: false, error: { code: 'messaging/registration-token-not-registered' } }
          : { success: true },
      );
      const successCount = responses.filter((r) => r.success).length;
      return { responses, successCount, failureCount: responses.length - successCount };
    },
    subscribeToTopic: async (t: string | string[]) => {
      if (badToken)
        return {
          successCount: 0,
          failureCount: 1,
          errors: [{ index: 0, error: { code: 'messaging/invalid-registration-token' } }],
        };
      subscribed.push(String(t));
      return { successCount: 1, failureCount: 0, errors: [] };
    },
    unsubscribeFromTopic: async () => ({ successCount: 1, failureCount: 0, errors: [] }),
  } as never;
  let mails: string[] = [];
  const gmail = () =>
    ({
      users: {
        messages: {
          send: async ({ requestBody }: { requestBody: { raw: string } }) => (
            mails.push(requestBody.raw),
            { data: {} }
          ),
        },
      },
    }) as unknown as gmail_v1.Gmail;

  beforeEach(async () => {
    for (const c of ['fcmTokens', 'adultEmails', '_alerts', 'events', 'members', '_reminders'])
      await db.recursiveDelete(db.collection(c));
    await db.doc('adultEmails/alex@example.com').set({});
    sent = [];
    multicast = [];
    subscribed = [];
    mails = [];
    pushFails = false;
    badToken = false;
  });
  const must = (a: Alert | undefined): Alert => {
    if (!a) throw new Error('expected an alert');
    return a;
  };
  const token = (t: string, email: string) => {
    const data = { email, platform: 'ios', createdAt: '2026-11-16T09:00:00-06:00' };
    return db
      .doc(`fcmTokens/${t}`)
      .set(data)
      .then(() => data);
  };

  it('subscribes adults only and drops dead tokens', async () => {
    expect(await registerToken(fcm, db, 'tok1', await token('tok1', 'Alex@example.com'))).toBe(
      'subscribed',
    );
    expect(subscribed).toEqual(['tok1']);
    expect(await registerToken(fcm, db, 'tok2', await token('tok2', 'kid@example.com'))).toBe(
      'refused',
    );
    expect((await db.doc('fcmTokens/tok2').get()).exists).toBe(false);
    badToken = true;
    expect(await registerToken(fcm, db, 'tok3', await token('tok3', 'alex@example.com'))).toBe(
      'invalid',
    );
    expect((await db.doc('fcmTokens/tok3').get()).exists).toBe(false);
  });

  it('pushes once per window, and emails when no phone is registered', async () => {
    const stuck = must(alertFor('writeback', 'ok', 'lagging'));
    const now = new Date('2026-11-16T18:00:00Z');
    expect(await sendAlert(fcm, gmail, db, stuck, now)).toBe('email'); // no tokens yet
    expect(Buffer.from(mails[0] ?? '', 'base64url').toString()).toContain('To: alex@example.com');

    await token('tok1', 'alex@example.com');
    expect(await sendAlert(fcm, gmail, db, stuck, new Date(now.getTime() + 3600e3))).toBe(
      'throttled',
    );
    expect(await sendAlert(fcm, gmail, db, stuck, new Date(now.getTime() + 7 * 3600e3))).toBe(
      'push',
    );
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ topic: 'family-adults', notification: { title: stuck.title } });
  });

  it('falls back to email when FCM fails, but never emails about lost Google access', async () => {
    await token('tok1', 'alex@example.com');
    pushFails = true;
    expect(await sendAlert(fcm, gmail, db, must(alertFor('writeback', 'ok', 'lagging')))).toBe(
      'email',
    );
    expect(await sendAlert(fcm, gmail, db, must(alertFor('tasks', 'ok', 'auth_failed')))).toBe(
      'none',
    );
    expect(mails).toHaveLength(1);
  });

  it('reminds the event’s people once, prunes dead tokens, and falls back to every adult', async () => {
    const now = new Date('2026-11-20T22:00:00Z');
    const start = now.getTime() + 30 * 60e3;
    const ev = (memberIds: string[]) => ({
      title: 'Swim',
      startMs: start,
      remindAtMs: now.getTime() - 60e3,
      reminderMinutes: 31,
      memberIds,
    });
    await db.doc('members/mem_alex').set({ name: 'Alex', email: 'Alex@example.com' });
    await db.doc('members/mem_mia').set({ name: 'Mia' }); // a kid: no phone
    await token('tok1', 'alex@example.com');
    await token('dead', 'alex@example.com');
    await db.doc('events/fam_ev1').set(ev(['mem_alex', 'mem_mia']));
    await db.doc('events/fam_ev2').set(ev(['mem_mia']));
    await db.doc('events/fam_later').set({ ...ev([]), remindAtMs: now.getTime() + 60e3 });
    await db.doc('events/fam_old').set({ ...ev([]), remindAtMs: now.getTime() - 3600e3 });

    expect(await sendReminders(fcm, db, now)).toBe(2);
    expect(multicast).toHaveLength(1);
    expect(multicast[0]?.tokens.sort()).toEqual(['dead', 'tok1']);
    expect((await db.doc('fcmTokens/dead').get()).exists).toBe(false);
    expect(sent).toHaveLength(1); // ev2: only a kid on it → the adults' topic
    expect(sent[0]).toMatchObject({
      topic: 'family-adults',
      notification: { title: 'Swim', body: '4:30 PM · in 30 min' },
    });
    expect(await sendReminders(fcm, db, new Date(now.getTime() + 60e3))).toBe(1); // only `later`
    expect(multicast).toHaveLength(1);

    pushFails = true; // a failed send keeps no claim, so the next run retries it
    await db.doc('events/fam_ev3').set(ev([]));
    expect(await sendReminders(fcm, db, now)).toBe(0);
    pushFails = false;
    expect(await sendReminders(fcm, db, now)).toBe(1);
  });
});
