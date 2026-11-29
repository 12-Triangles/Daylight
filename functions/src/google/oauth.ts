// Dependency-free so scripts/mint-token.ts can import it.
// OAuth scopes held by Functions (docs/architecture.md §4). scripts/mint-token.ts asks for
// exactly these, so a new scope means re-running mint-token (H-3).
export const GOOGLE_SCOPES = [
  'https://www.googleapis.com/auth/calendar',
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/tasks',
  // Full drive, not drive.file: Functions must see files a person drops into the Inbox folder.
  'https://www.googleapis.com/auth/drive',
  'https://www.googleapis.com/auth/gmail.modify',
  'https://www.googleapis.com/auth/gmail.send',
];

export interface OAuthClientJson {
  client_id: string;
  client_secret: string;
}

/** Accepts our stored shape or the console's downloaded `{"web": {...}}` file. */
export function parseClientJson(raw: string): OAuthClientJson {
  const parsed = JSON.parse(raw) as Partial<OAuthClientJson> & { web?: Partial<OAuthClientJson> };
  const c = parsed.web ?? parsed;
  if (!c.client_id || !c.client_secret)
    throw new Error('OAuth client JSON needs client_id and client_secret.');
  return { client_id: c.client_id, client_secret: c.client_secret };
}
