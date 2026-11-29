// Idempotency keys for KIDA writes (docs/kida-spec.md §3, kida/KIDA.md rule 5).
// KIDA computes the same key in its prompt; anything here that checks KIDA writes must use
// exactly this normalization or dedupe breaks. Web Crypto keeps it usable in Node and browsers.
import { toUtcIso } from './time.js';

/** Trimmed, lowercased, inner whitespace collapsed. */
export function normalizeTitle(title: string): string {
  return title.trim().toLowerCase().replace(/\s+/g, ' ');
}

/** Event start for keys: the local date for all-day, else UTC ISO (`2026-11-14T15:00:00Z`). */
export function normalizeStart(start: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(start) ? start : toUtcIso(start);
}

async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * `sha256(source + "\n" + title + "\n" + start)`. `title` is normalized here; pass
 * `start` through `normalizeStart` when it is an event start. Endpoints that key on
 * other fields (slot, itemId, "cancel"…) pass them as `title`/`start` per the API doc.
 */
export function idempotencyKey(source: string, title: string, start = ''): Promise<string> {
  return sha256Hex(`${source}\n${normalizeTitle(title)}\n${start}`);
}

/** ICS events key on the feed UID so a time change updates instead of duplicating. */
export function icsKey(feedId: string, uid: string, recurrenceId?: string): Promise<string> {
  return sha256Hex(`ics:${feedId}\n${uid}\n${recurrenceId ?? ''}`);
}
