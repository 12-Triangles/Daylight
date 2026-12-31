// Pure logic for Review (T-27): ImportQueue items as Review cards (DESIGN.md Review card).
// An adult's decision is a `decision` field on the item; Functions applies it (T-15).
import type { ImportQueueDoc } from '@daylight/shared';
import { proposalDoc, whenText, type CalEvent, type Form } from './event-logic';
import { dayStartMs } from './home-logic';

export type ReviewItem = Pick<
  ImportQueueDoc,
  | 'createdAt'
  | 'kind'
  | 'source'
  | 'sourceSnippet'
  | 'extracted'
  | 'targetRef'
  | 'confidence'
  | 'reason'
  | 'decision'
  | 'writeState'
  | 'applyError'
> & { id: string };

/** The parts of an event Review shows and edits. */
export type EventFieldsDoc = Pick<
  CalEvent,
  'title' | 'allDay' | 'start' | 'end' | 'startMs' | 'endMs' | 'memberIds' | 'location'
>;

export interface FieldRow {
  label: string;
  value: string;
  /** Set on a change: the current value, shown struck before the new one. */
  before?: string;
  /** Who rows: member ids, shown as avatars. */
  members?: string[];
  beforeMembers?: string[];
}

export type SourceKind = 'email' | 'file' | 'photo' | 'calendar' | 'check' | 'other';
const SOURCES: Record<string, [SourceKind, string]> = {
  gmail: ['email', 'Email'],
  drive: ['file', 'Drive file'],
  photo: ['photo', 'Photo'],
  ics: ['calendar', 'Calendar feed'],
  check: ['check', 'KIDA check'],
};

/** "2 h ago", "Just now", "3 d ago". */
export function ago(iso: string, now: number): string {
  const min = Math.max(0, Math.round((now - Date.parse(iso)) / 60_000));
  if (min < 1) return 'Just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  return h < 24 ? `${h} h ago` : `${Math.round(h / 24)} d ago`;
}

/** The card's source line: `gmail:…` → Email · 2 h ago. */
export function sourceLine(item: Pick<ReviewItem, 'source' | 'createdAt'>, now: number) {
  const prefix = item.source.split(':')[0] ?? '';
  const [kind, label] = SOURCES[prefix] ?? ['other', prefix || 'KIDA'];
  return { kind, text: `${label} · ${ago(item.createdAt, now)}` };
}

/** Confidence as words, plus why it's here. */
export function confidenceText(item: Pick<ReviewItem, 'confidence' | 'reason'>): string {
  if (item.reason === 'check') return 'Something KIDA’s checks noticed';
  const sure =
    item.confidence >= 0.85 ? 'Sure' : item.confidence >= 0.6 ? 'Fairly sure' : 'Not sure';
  return item.reason === 'human_owned' ? `${sure} · changes something a person added` : sure;
}

export type CardState = 'open' | 'applying' | 'done' | 'error';
export function cardState(item: Pick<ReviewItem, 'decision' | 'writeState'>): CardState {
  if (item.writeState === 'error') return 'error';
  if (!item.decision) return 'open';
  return item.writeState === 'done' ? 'done' : 'applying';
}

export const EDITABLE: ReadonlySet<ReviewItem['kind']> = new Set([
  'event',
  'event_change',
  'list_item',
]);

/** `event:<calendarId>/<eventId>` → the `events` doc id, else null. */
export function eventDocId(ref: string | undefined): string | null {
  const m = /^event:(.+)\/([^/]+)$/.exec(ref ?? '');
  return m ? `${m[1]}_${m[2]}` : null;
}

const str = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined);

/**
 * An event as Review shows it: an `event` payload, or for `event_change` the current event
 * with the change on top. Missing times fall back to the current event's.
 */
export function eventView(
  p: Record<string, unknown>,
  base: EventFieldsDoc | null,
  tz: string,
): EventFieldsDoc {
  const allDay = typeof p['allDay'] === 'boolean' ? p['allDay'] : (base?.allDay ?? false);
  const start = str(p['start']) ?? base?.start ?? '';
  const end = str(p['end']) ?? base?.end ?? start;
  const ms = (t: string) => (allDay ? dayStartMs(t.slice(0, 10), tz) : Date.parse(t));
  const members = Array.isArray(p['members']) ? (p['members'] as string[]) : undefined;
  const location = str(p['location']) ?? base?.location;
  return {
    title: str(p['title']) ?? base?.title ?? '',
    allDay,
    start,
    end,
    startMs: ms(start),
    endMs: ms(end),
    memberIds: members ?? base?.memberIds ?? [],
    ...(location ? { location } : {}),
  };
}

const names = (ids: string[], who: Map<string, string>) =>
  ids.map((id) => who.get(id) ?? id).join(', ') || 'No one';

/** The definition list for an event, or before → after rows for an event change. */
export function eventRows(
  after: EventFieldsDoc,
  before: EventFieldsDoc | null,
  tz: string,
  who: Map<string, string>,
): FieldRow[] {
  const when = (e: EventFieldsDoc) => (e.start ? whenText(e, tz) : '');
  const rows: FieldRow[] = [];
  const add = (label: string, a: string, b: string | undefined, extra: Partial<FieldRow> = {}) => {
    const changed = before !== null && b !== a;
    if (before === null || changed || label === 'When')
      rows.push({ label, value: a, ...(changed ? { before: b } : {}), ...extra });
  };
  if (before) add('Title', after.title, before.title);
  add('When', when(after), before ? when(before) : undefined);
  add('Who', names(after.memberIds, who), before ? names(before.memberIds, who) : undefined, {
    members: after.memberIds,
    ...(before ? { beforeMembers: before.memberIds } : {}),
  });
  if (after.location || before?.location)
    add('Where', after.location ?? '', before ? (before.location ?? '') : undefined);
  return rows.filter((r) => r.value || r.before);
}

const LABELS: Record<string, string> = { list: 'List', title: 'Item', aisle: 'Aisle' };
const human = (k: string) => {
  const s = k
    .replace(/_/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase();
  return s.charAt(0).toUpperCase() + s.slice(1);
};
const cell = (v: unknown): string =>
  typeof v === 'string'
    ? v
    : typeof v === 'number'
      ? String(v)
      : typeof v === 'boolean'
        ? v
          ? 'Yes'
          : 'No'
        : Array.isArray(v) && v.every((x) => typeof x === 'string')
          ? v.join(', ')
          : JSON.stringify(v);

/** Any other payload as label/value rows (list items, recipes, meals, chore changes). */
export function plainRows(
  p: Record<string, unknown>,
  kind: ReviewItem['kind'],
  who: ReadonlyMap<string, string> = new Map(),
): FieldRow[] {
  return (
    Object.entries(p)
      // the title is the card title, except a list item's ("Add … to …")
      .filter(
        ([k, v]) =>
          v !== '' && v !== null && v !== undefined && (k !== 'title' || kind === 'list_item'),
      )
      .map(([k, v]) => {
        // a chore's assignee as names: `*` is everyone, several ids is a shared chore
        const value =
          k === 'assignee' && typeof v === 'string'
            ? v === '*'
              ? 'Everyone'
              : v
                  .split(',')
                  .map((id) => who.get(id.trim()) ?? id.trim())
                  .join(', ')
            : cell(v);
        return {
          label: (kind === 'list_item' && LABELS[k]) || human(k),
          // aisle tags are lowercase ("household"); show them like Lists' headings
          value: k === 'aisle' ? value.charAt(0).toUpperCase() + value.slice(1) : value,
        };
      })
  );
}

/** The card title. */
export function reviewTitle(item: ReviewItem, before: EventFieldsDoc | null): string {
  const p = item.extracted;
  if (item.kind === 'list_item') return `Add “${str(p['title']) ?? ''}” to ${str(p['list']) ?? ''}`;
  if (item.kind === 'event_change') {
    const t = before?.title ?? str(p['title']);
    return t ? `Change “${t}”` : 'Event change';
  }
  return str(p['title']) ?? str(p['name']) ?? str(p['note']) ?? 'Note from KIDA';
}

/** An edited event form as payload fields (`decision.edited`); start/end in UTC ISO. */
export function editedEvent(f: Form, tz: string): Record<string, unknown> {
  const d = proposalDoc(f, tz);
  return {
    title: d.title,
    allDay: d.allDay,
    start: d.start,
    end: d.end,
    members: d.memberIds,
    location: d.location ?? '',
  };
}
