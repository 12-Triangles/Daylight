// H-3: mints the family account's Google refresh token and stores it in Secret Manager.
// Runs a one-shot local OAuth flow (loopback redirect), then writes two secrets with gcloud:
//   GOOGLE_REFRESH_TOKEN  the refresh token
//   GOOGLE_OAUTH_CLIENT   {"client_id","client_secret"} from the downloaded client JSON
// Re-run it whenever Functions reports `auth_failed` or the scopes change.
//
// Usage: node scripts/mint-token.ts --client ~/Downloads/client_secret_….json --project <project-id> [--account <family email>]
// Prereqs: gcloud signed in as the family account; the redirect URI printed below is listed
// under the OAuth client's "Authorized redirect URIs" (bootstrap-gcp.sh step B.4).
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { parseArgs } from 'node:util';
import { OAuth2Client } from 'google-auth-library';
import { GOOGLE_SCOPES, parseClientJson } from '../functions/src/google/oauth.ts';

const PORT = 53682;
const REDIRECT = `http://localhost:${PORT}/oauth2callback`;

const { values: args } = parseArgs({
  options: {
    client: { type: 'string' },
    project: { type: 'string' },
    // The family account's email: Google opens with it, and the token is refused if it's another.
    account: { type: 'string' },
    // Without --account: which signed-in browser account Google opens with (0 = first).
    authuser: { type: 'string', default: '1' },
  },
});
// Client from the downloaded JSON, or from the same env vars bootstrap-gcp.sh reads
// (for when the console won't offer the JSON download).
const envId = process.env['DAYLIGHT_OAUTH_CLIENT_ID'];
const envSecret = process.env['DAYLIGHT_OAUTH_CLIENT_SECRET'];
if ((!args.client && !(envId && envSecret)) || !args.project) {
  console.error(
    'Usage: node scripts/mint-token.ts --client <client_secret.json> --project <project-id>\n' +
      '   or: DAYLIGHT_OAUTH_CLIENT_ID=… DAYLIGHT_OAUTH_CLIENT_SECRET=… node scripts/mint-token.ts --project <project-id>',
  );
  process.exit(1);
}
const project = args.project;

const { client_id: clientId, client_secret: clientSecret } = parseClientJson(
  args.client
    ? readFileSync(args.client, 'utf8')
    : JSON.stringify({ client_id: envId, client_secret: envSecret }),
);
// The client ID starts with its project's number; catches a client from the wrong project.
console.log(`OAuth client: ${clientId.split('-')[0]}-… (must match the project's number)`);

const oauth = new OAuth2Client({ clientId, clientSecret, redirectUri: REDIRECT });
const state = randomBytes(16).toString('hex');
const url =
  oauth.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent', // forces a fresh refresh token even if the account consented before
    scope: GOOGLE_SCOPES,
    state,
    ...(args.account ? { login_hint: args.account } : {}),
  }) + (args.account ? '' : `&authuser=${encodeURIComponent(args.authuser)}`);

const code = await new Promise<string>((resolve, reject) => {
  const server = createServer((req, res) => {
    const q = new URL(req.url ?? '/', REDIRECT).searchParams;
    if (!req.url?.startsWith('/oauth2callback')) return void res.writeHead(404).end();
    const fail =
      q.get('error') ??
      (q.get('state') !== state ? 'state mismatch' : q.get('code') ? '' : 'no code');
    res
      .writeHead(200, { 'content-type': 'text/plain' })
      .end(fail ? `Failed: ${fail}` : 'Done. Close this tab.');
    server.close();
    if (fail) reject(new Error(fail));
    else resolve(q.get('code') ?? '');
  });
  server.on('error', (e: NodeJS.ErrnoException) =>
    reject(
      e.code === 'EADDRINUSE'
        ? new Error(
            `Port ${PORT} is busy: another mint-token is still waiting. Ctrl+C it (or: kill $(lsof -tiTCP:${PORT})) and retry.`,
          )
        : e,
    ),
  );
  server.listen(PORT, '127.0.0.1', () => {
    console.log(`Redirect URI (must be on the OAuth client): ${REDIRECT}\n`);
    console.log('Sign in as the FAMILY account and allow every scope:\n');
    console.log(url, '\n');
    try {
      execFileSync('open', [url]); // macOS; otherwise paste the URL
    } catch {
      /* printed above */
    }
  });
});

const { tokens } = await oauth.getToken(code);
if (!tokens.refresh_token)
  throw new Error(
    'Google returned no refresh token. Revoke Daylight at myaccount.google.com/permissions and retry.',
  );
const granted = (tokens.scope ?? '').split(' ');
const missing = GOOGLE_SCOPES.filter((s) => !granted.includes(s));
if (missing.length)
  throw new Error(`Some scopes weren't granted (tick every box): ${missing.join(', ')}`);

// Whose data Daylight will own. gmail.modify lets us read the profile's address.
const profile = (await (
  await fetch('https://gmail.googleapis.com/gmail/v1/users/me/profile', {
    headers: { authorization: `Bearer ${tokens.access_token}` },
  })
).json()) as { emailAddress?: string };
const email = profile.emailAddress ?? '(unknown)';
console.log(`Signed in as ${email}.`);
if (args.account && email.toLowerCase() !== args.account.toLowerCase())
  throw new Error(
    `Expected ${args.account}, got ${email}. Nothing stored; retry with that account.`,
  );

/** Adds a secret version; creates the secret first if needed. Value goes on stdin, never argv. */
function putSecret(name: string, value: string) {
  const gcloud = (a: string[], input?: string) =>
    execFileSync('gcloud', [...a, `--project=${project}`], {
      input,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
  try {
    gcloud(['secrets', 'describe', name]);
  } catch {
    gcloud(['secrets', 'create', name, '--replication-policy=automatic']);
  }
  gcloud(['secrets', 'versions', 'add', name, '--data-file=-'], value);
  console.log(`Stored ${name}.`);
}

putSecret('GOOGLE_REFRESH_TOKEN', tokens.refresh_token);
putSecret(
  'GOOGLE_OAUTH_CLIENT',
  JSON.stringify({ client_id: clientId, client_secret: clientSecret }),
);
console.log('\nH-3 done. Functions pick up the new versions on their next cold start.');
