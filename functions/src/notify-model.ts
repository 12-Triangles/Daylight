// Pure part of notify (T-18): which syncStatus changes alert the adults, what the alert says,
// and the RFC 822 message for the Gmail fallback. No I/O here; unit-tested directly.

export const ADULT_TOPIC = 'family-adults';
/** One alert of a kind per this window, so a flapping job doesn't buzz phones all night. */
export const ALERT_EVERY_MS = 6 * 3600e3;

export type AlertKind = 'google_auth' | 'writeback_stuck';

export interface Alert {
  kind: AlertKind;
  title: string;
  body: string;
  /** Gmail uses the same Google token, so it can't carry the "token lost" alert. */
  email: boolean;
}

const ALERTS: Record<AlertKind, Omit<Alert, 'kind'>> = {
  google_auth: {
    title: 'Daylight lost access to Google',
    body: 'The board has stopped updating. Run scripts/mint-token.ts on your computer to sign in again.',
    email: false,
  },
  writeback_stuck: {
    title: 'A Daylight change didn’t reach Google',
    body: 'A chore, list or Review change from the board couldn’t be saved after an hour. Open Review on your phone to see it.',
    email: true,
  },
};

/**
 * The alert for a `syncStatus/{job}` change, or undefined. Only a change *into* a bad state
 * alerts: any job reaching `auth_failed`, or write-back reaching `lagging` (it gave up after
 * the retry window). A sync job's one-off `lagging` heals on its next run, so it stays quiet.
 */
export function alertFor(job: string, before: unknown, after: unknown): Alert | undefined {
  if (before === after) return undefined;
  if (after === 'auth_failed') return { kind: 'google_auth', ...ALERTS.google_auth };
  if (job === 'writeback' && after === 'lagging')
    return { kind: 'writeback_stuck', ...ALERTS.writeback_stuck };
  return undefined;
}

/** Base64url RFC 822 message for `gmail.users.messages.send` (`raw`). */
export function rawEmail(to: string[], subject: string, body: string): string {
  // Subject as RFC 2047 UTF-8 so the curly apostrophe survives.
  const msg = [
    `To: ${to.join(', ')}`,
    `Subject: =?UTF-8?B?${Buffer.from(subject).toString('base64')}?=`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: 8bit',
    '',
    body,
  ].join('\r\n');
  return Buffer.from(msg).toString('base64url');
}

/**
 * sendReminders looks back this far for due reminders, so one set less than a sync interval
 * (5 min) ahead, or a missed scheduler run, still goes out a little late rather than never.
 */
export const REMINDER_LOOKBACK_MS = 15 * 60e3;

/** The reminder's body: "4:30 PM · in 30 min · Y pool"; "Sat 4:30 PM · in 2 days" further out. */
export function reminderBody(
  ev: { startMs: number; location?: string | undefined },
  now: Date,
  tz: string,
): string {
  const mins = Math.max(1, Math.round((ev.startMs - now.getTime()) / 60e3));
  const soon =
    mins < 60
      ? `in ${mins} min`
      : mins < 1440
        ? `in ${Math.round(mins / 60)} hr`
        : `in ${Math.round(mins / 1440)} days`;
  const time = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hour: 'numeric',
    minute: '2-digit',
    ...(mins >= 1440 ? { weekday: 'short' } : {}),
  }).format(ev.startMs);
  return [time, soon, ev.location?.trim()].filter(Boolean).join(' · ');
}
