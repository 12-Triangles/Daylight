// The callable side of rules `isAdult()`: a verified Google email listed in adultEmails.
import { HttpsError, type CallableRequest } from 'firebase-functions/v2/https';
import { db } from './writeback/job.ts';

/** The caller's lower-case email, or throws unless they are a family adult. */
export async function requireAdult(req: CallableRequest, deny: string): Promise<string> {
  const token = req.auth?.token;
  const email = token?.email?.toLowerCase();
  if (!email || token?.email_verified !== true)
    throw new HttpsError('unauthenticated', 'Sign in first.');
  if (!(await db().doc(`adultEmails/${email}`).get()).exists)
    throw new HttpsError('permission-denied', deny);
  return email;
}
