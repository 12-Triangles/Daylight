// Pure part of check-kida-dry-run.ts (T-32): given what's in Google since the dry run began,
// did KIDA run every job and write nothing but KIDA_Log rows? No I/O; unit-tested.
import type { Row } from '../functions/src/google/sheets.ts';

/** Job names KIDA logs as `action=run:<job>` (kida/KIDA.md rule 6). */
export const KIDA_JOBS = [
  'email_import',
  'drive_import',
  'ics_mirror',
  'checks',
  'morning_rundown',
  'evening_preview',
  'weekly_planner',
  'monthly_summary',
  'housekeeping',
] as const;

/** Tabs where KIDA may own rows (`origin=kida`) once it's live. */
export const OWNED_TABS = [
  'Chores',
  'Routines',
  'Habits',
  'Rewards',
  'Recipes',
  'MealPlan',
] as const;

export interface DryRunInput {
  since: string; // ISO; the moment the dry run started
  settings: Row[];
  log: Row[];
  importQueue: Row[];
  owned: Partial<Record<(typeof OWNED_TABS)[number], Row[]>>;
  /** Events changed since `since` that carry a kidaId. */
  kidaEvents: string[];
  /** Tasks changed since `since` that carry a `kida:` tag. */
  kidaTasks: string[];
  /** Messages in Sent since `since`. */
  sent: number;
}

export interface DryRunReport {
  ran: Record<string, number>;
  /** Item rows by `action` (what KIDA would have done), not counting `run:` rows. */
  actions: Record<string, number>;
  rows: number;
  problems: string[];
}

const after = (ts: string | undefined, since: string) => Date.parse(ts ?? '') >= Date.parse(since);

export function checkDryRun(i: DryRunInput): DryRunReport {
  const problems: string[] = [];
  const setting = (k: string) =>
    (i.settings.find((r) => r['key'] === k)?.['value'] ?? '').trim().toUpperCase();
  if (setting('kida_dry_run') !== 'TRUE') problems.push('Settings kida_dry_run is not TRUE.');
  if (setting('kida_enabled') !== 'TRUE')
    problems.push('Settings kida_enabled is not TRUE, so KIDA stops before every job.');

  const rows = i.log.filter((r) => r['actor'] === 'kida' && after(r['ts'], i.since));
  const ran: Record<string, number> = Object.fromEntries(KIDA_JOBS.map((j) => [j, 0]));
  const actions: Record<string, number> = {};
  for (const r of rows) {
    const job = /^run:(.+)$/.exec(r['action'] ?? '')?.[1];
    if (job && job in ran) ran[job] = (ran[job] ?? 0) + 1;
    else if (!job) actions[r['action'] ?? ''] = (actions[r['action'] ?? ''] ?? 0) + 1;
    // refused/error rows are fine in a dry run: neither means KIDA wrote anything.
    if (!['dry_run', 'refused', 'error'].includes(r['outcome'] ?? ''))
      problems.push(
        `KIDA_Log ${r['log_id'] ?? '?'} (${r['action'] ?? ''}) has outcome=${r['outcome'] ?? ''}, not dry_run.`,
      );
  }
  for (const [job, n] of Object.entries(ran))
    if (!n) problems.push(`No run:${job} row: that job hasn't run (or didn't log its run).`);

  const queued = i.importQueue.filter((r) => after(r['created_at'], i.since));
  if (queued.length)
    problems.push(
      `${queued.length} ImportQueue row(s) appended during the dry run: ${queued.map((r) => r['item_id']).join(', ')}.`,
    );
  // KIDA has never been live, so any row it owns came from a write that dry run forbids.
  for (const tab of OWNED_TABS) {
    const mine = (i.owned[tab] ?? []).filter(
      (r) => (r['origin'] ?? '').trim().toLowerCase() === 'kida',
    );
    if (mine.length) problems.push(`${tab} has ${mine.length} origin=kida row(s).`);
  }
  if (i.kidaEvents.length)
    problems.push(`Calendar events KIDA changed: ${i.kidaEvents.join(', ')}.`);
  if (i.kidaTasks.length) problems.push(`Tasks KIDA changed: ${i.kidaTasks.join(', ')}.`);
  if (i.sent) problems.push(`${i.sent} email(s) sent from the family account during the dry run.`);
  return { ran, actions, rows: rows.length, problems };
}
