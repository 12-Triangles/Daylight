// The only Google API client in Daylight (CLAUDE.md: only functions/ calls Google).
// Auth is the family account's OAuth refresh token from Secret Manager (minted by
// scripts/mint-token.ts, H-3). Every call retries 429/5xx with exponential backoff.
import { calendar } from '@googleapis/calendar';
import { drive } from '@googleapis/drive';
import { gmail } from '@googleapis/gmail';
import { sheets } from '@googleapis/sheets';
import { tasks } from '@googleapis/tasks';
import { defineSecret } from 'firebase-functions/params';
import { OAuth2Client } from 'google-auth-library';
import { parseClientJson } from './oauth.ts';

export const refreshToken = defineSecret('GOOGLE_REFRESH_TOKEN');
/** JSON `{"client_id","client_secret"}`, written by mint-token. */
export const oauthClient = defineSecret('GOOGLE_OAUTH_CLIENT');
/** Pass as `secrets` on any function that calls `google()`. */
export const GOOGLE_SECRETS = [refreshToken, oauthClient];

export const MAX_TRIES = 5;

// gaxios (the HTTP layer under every @googleapis client) does the backoff:
// delay ≈ ((2^n − 1) / 2) s, i.e. 0.5, 1.5, 3.5, 7.5 s. It honours Retry-After on 429.
// POST/PATCH are retried too; callers that append (Ledger, Completions) must be idempotent
// by their own id (docs/architecture.md, write-back), not rely on "no retry".
export const RETRY = {
  retry: MAX_TRIES - 1,
  noResponseRetries: MAX_TRIES - 1,
  httpMethodsToRetry: ['GET', 'HEAD', 'PUT', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
  statusCodesToRetry: [
    [429, 429],
    [500, 599],
  ],
};

export function googleClients(auth: OAuth2Client) {
  const opts = { auth, retryConfig: RETRY };
  return {
    calendar: calendar({ version: 'v3', ...opts }),
    sheets: sheets({ version: 'v4', ...opts }),
    tasks: tasks({ version: 'v1', ...opts }),
    drive: drive({ version: 'v3', ...opts }),
    gmail: gmail({ version: 'v1', ...opts }),
  };
}
export type Google = ReturnType<typeof googleClients>;

let cached: Google | undefined;

/** Typed Calendar/Sheets/Tasks/Drive/Gmail clients. Only inside a function declaring GOOGLE_SECRETS. */
export function google(): Google {
  if (!cached) {
    const { client_id, client_secret } = parseClientJson(oauthClient.value());
    const auth = new OAuth2Client({ clientId: client_id, clientSecret: client_secret });
    auth.setCredentials({ refresh_token: refreshToken.value().trim() });
    cached = googleClients(auth);
  }
  return cached;
}

/**
 * True when Google rejected the refresh token (revoked, or consent left in Testing).
 * Callers stop calling Google and set `syncStatus/google = {state: 'auth_failed'}`.
 */
export function isAuthRevoked(err: unknown): boolean {
  const e = err as { message?: unknown; response?: { data?: { error?: unknown } } } | null;
  return (
    e?.response?.data?.error === 'invalid_grant' ||
    String(e?.message ?? '').includes('invalid_grant')
  );
}
