// Google clients for local admin scripts (bootstrap-sheet, bootstrap-calendars), using the
// same family token Functions use. Reads the secrets with the caller's own gcloud login,
// so the token never touches disk or argv.
import { execFileSync } from 'node:child_process';
import { OAuth2Client } from 'google-auth-library';
import { googleClients } from '../functions/src/google/client.ts';
import { parseClientJson } from '../functions/src/google/oauth.ts';

export function localGoogle(project: string) {
  const secret = (name: string) =>
    execFileSync('gcloud', [
      'secrets',
      'versions',
      'access',
      'latest',
      `--secret=${name}`,
      `--project=${project}`,
    ]).toString();
  const { client_id, client_secret } = parseClientJson(secret('GOOGLE_OAUTH_CLIENT'));
  const auth = new OAuth2Client({ clientId: client_id, clientSecret: client_secret });
  auth.setCredentials({ refresh_token: secret('GOOGLE_REFRESH_TOKEN').trim() });
  return googleClients(auth);
}
