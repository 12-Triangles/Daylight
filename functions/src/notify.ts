// Notify (T-18): push to the adults' phones over FCM; never the board (architecture §2).
//   fcmTokens/{token} written → subscribe it to the `family-adults` topic (adults only);
//                     deleted → unsubscribe
//   syncStatus/{job} into a bad state → one push to the topic, at most every ALERT_EVERY_MS
//                     per kind, with a Gmail fallback when no phone is registered or FCM fails.
//   sendReminders (every minute) → each event whose reminder came due: one push to the phones
//                     of the event's people (Family `email`), or to the topic when none has one.
// KIDA's rundowns and alerts are KIDA's own email, not this.
import type { gmail_v1 } from '@googleapis/gmail';
import { fcmTokenDoc } from '@daylight/shared';
import { Timestamp, type Firestore } from 'firebase-admin/firestore';
import { getMessaging, type Messaging } from 'firebase-admin/messaging';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { HOME_TIME_ZONE } from '@daylight/shared/time';
import { google, GOOGLE_SECRETS } from './google/client.ts';
import { db } from './writeback/job.ts';
import {
  ADULT_TOPIC,
  ALERT_EVERY_MS,
  alertFor,
  rawEmail,
  reminderBody,
  REMINDER_LOOKBACK_MS,
  type Alert,
} from './notify-model.ts';

type Fcm = Pick<
  Messaging,
  'send' | 'sendEachForMulticast' | 'subscribeToTopic' | 'unsubscribeFromTopic'
>;

/**
 * Subscribes a phone's token, but only for an adult in `adultEmails` (rules in T-19 should
 * already stop anyone else; this is the server-side check). A non-adult's doc is deleted.
 */
export async function registerToken(fcm: Fcm, store: Firestore, token: string, data: unknown) {
  const parsed = fcmTokenDoc.safeParse(data);
  const email = parsed.success ? parsed.data.email.toLowerCase() : '';
  if (!email || !(await store.doc(`adultEmails/${email}`).get()).exists) {
    await store.doc(`fcmTokens/${token}`).delete();
    return 'refused';
  }
  const r = await fcm.subscribeToTopic(token, ADULT_TOPIC);
  // A stale token from a reinstalled app: drop it rather than keep failing.
  if (r.failureCount) {
    console.warn('notify: token subscribe failed', r.errors[0]?.error.code);
    await store.doc(`fcmTokens/${token}`).delete();
    return 'invalid';
  }
  return 'subscribed';
}

/** Claims the kind's send slot; false when one went out within ALERT_EVERY_MS. */
async function claim(store: Firestore, alert: Alert, now: Date): Promise<boolean> {
  const ref = store.doc(`_alerts/${alert.kind}`);
  return store.runTransaction(async (tx) => {
    const last = (await tx.get(ref)).get('lastSentAt') as Timestamp | undefined;
    if (last && now.getTime() - last.toMillis() < ALERT_EVERY_MS) return false;
    tx.set(ref, { lastSentAt: Timestamp.fromDate(now), title: alert.title });
    return true;
  });
}

export async function sendAlert(
  fcm: Fcm,
  gmail: (() => gmail_v1.Gmail) | undefined,
  store: Firestore,
  alert: Alert,
  now = new Date(),
): Promise<'throttled' | 'push' | 'email' | 'none'> {
  if (!(await claim(store, alert, now))) return 'throttled';
  let pushed = false;
  if (!(await store.collection('fcmTokens').limit(1).get()).empty) {
    try {
      await fcm.send({
        topic: ADULT_TOPIC,
        notification: { title: alert.title, body: alert.body },
        webpush: { fcmOptions: { link: '/' } },
      });
      pushed = true;
    } catch (e) {
      console.error('notify: push failed', e);
    }
  }
  if (pushed) return 'push';
  if (!alert.email || !gmail) return 'none';
  const to = (await store.collection('adultEmails').get()).docs.map((d) => d.id);
  if (!to.length) return 'none';
  await gmail().users.messages.send({
    userId: 'me',
    requestBody: { raw: rawEmail(to, alert.title, alert.body) },
  });
  return 'email';
}

/** Phone tokens of the members' Family `email`s. */
async function tokensFor(store: Firestore, memberIds: string[]): Promise<string[]> {
  if (!memberIds.length) return [];
  const members = await store.getAll(...memberIds.map((id) => store.doc(`members/${id}`)));
  const emails = members
    .map((m) =>
      String(m.get('email') ?? '')
        .trim()
        .toLowerCase(),
    )
    .filter(Boolean);
  if (!emails.length) return [];
  // `in` takes up to 30 values; an event has at most 12 people (rules).
  const snap = await store.collection('fcmTokens').where('email', 'in', emails).get();
  return snap.docs.map((d) => d.id);
}

const DEAD_TOKEN = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
]);

/**
 * Sends every reminder due in (now − REMINDER_LOOKBACK_MS, now] for an event not yet started.
 * `_reminders/{eventDocId}_{remindAtMs}` is claimed with create() first, so overlapping runs
 * send once; a moved event or changed reminder gets a new key and reminds again. A failed
 * send drops its claim so the next run retries.
 */
export async function sendReminders(fcm: Fcm, store: Firestore, now = new Date()) {
  const due = await store
    .collection('events')
    .where('remindAtMs', '>', now.getTime() - REMINDER_LOOKBACK_MS)
    .where('remindAtMs', '<=', now.getTime())
    .get();
  let sent = 0;
  for (const d of due.docs) {
    const ev = d.data();
    if (Number(ev['startMs']) <= now.getTime()) continue;
    const claim = store.doc(`_reminders/${d.id}_${String(ev['remindAtMs'])}`);
    try {
      await claim.create({ sentAt: Timestamp.fromDate(now) });
    } catch {
      continue; // already sent (ALREADY_EXISTS)
    }
    const message = {
      notification: {
        title: String(ev['title']),
        body: reminderBody(
          { startMs: Number(ev['startMs']), location: ev['location'] as string | undefined },
          now,
          HOME_TIME_ZONE,
        ),
      },
      webpush: { fcmOptions: { link: '/' } },
    };
    try {
      const tokens = await tokensFor(store, (ev['memberIds'] as string[] | undefined) ?? []);
      let to = 'members';
      const r = tokens.length ? await fcm.sendEachForMulticast({ ...message, tokens }) : undefined;
      for (const [i, res] of (r?.responses ?? []).entries())
        if (res.error && DEAD_TOKEN.has(res.error.code))
          await store.doc(`fcmTokens/${tokens[i]}`).delete();
      // Nobody on the event has a phone (a kid's event, a family event): every adult gets it.
      if (!r?.successCount) {
        await fcm.send({ ...message, topic: ADULT_TOPIC });
        to = 'adults';
      }
      await claim.update({ to });
      sent++;
    } catch (e) {
      await claim.delete();
      console.error(`notify: reminder for ${d.id} failed`, e);
    }
  }
  return sent;
}

export const remindEvents = onSchedule(
  { schedule: 'every 1 minutes', timeZone: 'America/Chicago', retryCount: 0 },
  async () => {
    const n = await sendReminders(getMessaging(), db());
    if (n) console.log(`notify: ${n} reminders sent`);
  },
);

export const notifyToken = onDocumentWritten('fcmTokens/{token}', async (event) => {
  const { token } = event.params;
  if (!event.data?.after.exists) {
    await getMessaging().unsubscribeFromTopic(token, ADULT_TOPIC);
    return;
  }
  if (event.data.before.exists) return; // already subscribed when it was created
  const r = await registerToken(getMessaging(), db(), token, event.data.after.data());
  console.log(`notify: token ${r}`);
});

export const notifyStatus = onDocumentWritten(
  { document: 'syncStatus/{job}', secrets: GOOGLE_SECRETS },
  async (event) => {
    const alert = alertFor(
      event.params.job,
      event.data?.before.get('state'),
      event.data?.after.get('state'),
    );
    if (!alert) return;
    const r = await sendAlert(getMessaging(), () => google().gmail, db(), alert);
    console.log(`notify: ${alert.kind} → ${r}`);
  },
);
