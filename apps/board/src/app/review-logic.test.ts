import { describe, expect, it } from 'vitest';
import {
  cardState,
  confidenceText,
  editedEvent,
  eventDocId,
  eventRows,
  eventView,
  plainRows,
  reviewTitle,
  sourceLine,
  type ReviewItem,
} from './review-logic.js';

const tz = 'America/Chicago';
const now = Date.parse('2026-11-17T18:00:00Z');
const who = new Map([
  ['mem_mia', 'Mia'],
  ['mem_jordan', 'Jordan'],
]);
const item = (extra: Partial<ReviewItem>): ReviewItem => ({
  id: 'imq_1',
  createdAt: '2026-11-17T10:00:00-06:00',
  kind: 'event',
  source: 'gmail:abc',
  sourceSnippet: '',
  extracted: {},
  confidence: 0.7,
  reason: 'low_confidence',
  ...extra,
});

describe('review cards', () => {
  it('words the source, age and confidence', () => {
    expect(sourceLine(item({}), now)).toEqual({ kind: 'email', text: 'Email · 2 h ago' });
    expect(sourceLine(item({ source: 'zap:1' }), now).text).toBe('zap · 2 h ago');
    expect(confidenceText(item({ confidence: 0.4 }))).toBe('Not sure');
    expect(confidenceText(item({ confidence: 0.9, reason: 'human_owned' }))).toBe(
      'Sure · changes something a person added',
    );
    expect(confidenceText(item({ reason: 'check' }))).toBe('Something KIDA’s checks noticed');
  });

  it('tracks a decision through Functions', () => {
    const decision = { action: 'approve' as const, by: 'board-pin', at: 'x' };
    expect(cardState({})).toBe('open');
    expect(cardState({ decision })).toBe('applying');
    expect(cardState({ decision, writeState: 'done' })).toBe('done');
    expect(cardState({ decision, writeState: 'error' })).toBe('error');
  });

  it('shows an event, and only what an event change changes (When always)', () => {
    const p = {
      title: 'Swim meet',
      start: '2026-11-21T09:00:00-06:00',
      end: '2026-11-21T11:00:00-06:00',
      allDay: false,
      members: ['mem_mia'],
    };
    const ev = eventView(p, null, tz);
    expect(eventRows(ev, null, tz, who)).toEqual([
      { label: 'When', value: 'Saturday, November 21 · 9:00 AM – 11:00 AM' },
      { label: 'Who', value: 'Mia', members: ['mem_mia'] },
    ]);
    // Moves 30 min later and adds Jordan; title and place unchanged.
    const base = { ...ev, location: 'Westside Pool' };
    const change = { start: '2026-11-21T09:30:00-06:00', members: ['mem_mia', 'mem_jordan'] };
    const after = eventView(change, base, tz);
    expect(after.end).toBe(base.end);
    const rows = eventRows(after, base, tz, who);
    expect(rows.map((r) => r.label)).toEqual(['When', 'Who']);
    expect(rows[0]?.before).toBe('Saturday, November 21 · 9:00 AM – 11:00 AM');
    expect(rows[1]).toMatchObject({ value: 'Mia, Jordan', before: 'Mia' });
  });

  it('titles and plain rows for other kinds', () => {
    const li = item({ kind: 'list_item', extracted: { list: 'Grocery', title: 'Glue sticks' } });
    expect(reviewTitle(li, null)).toBe('Add “Glue sticks” to Grocery');
    expect(plainRows({ ...li.extracted, aisle: 'household' }, 'list_item')).toEqual([
      { label: 'List', value: 'Grocery' },
      { label: 'Item', value: 'Glue sticks' },
      { label: 'Aisle', value: 'Household' },
    ]);
    expect(reviewTitle(item({ kind: 'event_change' }), { title: 'Swim' } as never)).toBe(
      'Change “Swim”',
    );
    expect(plainRows({ prepMinutes: 20, quick: true, tags: ['a', 'b'] }, 'recipe')).toEqual([
      { label: 'Prep minutes', value: '20' },
      { label: 'Quick', value: 'Yes' },
      { label: 'Tags', value: 'a, b' },
    ]);
    const who = new Map([
      ['mem_a', 'Alex'],
      ['mem_j', 'Jordan'],
    ]);
    expect(plainRows({ title: 'Dishes', assignee: 'mem_a,mem_j' }, 'chore', who)).toEqual([
      { label: 'Assignee', value: 'Alex, Jordan' },
    ]);
    expect(plainRows({ assignee: '*' }, 'chore', who)).toEqual([
      { label: 'Assignee', value: 'Everyone' },
    ]);
    expect(eventDocId('event:fam@group/abc')).toBe('fam@group_abc');
    expect(eventDocId('task:x/y')).toBeNull();
  });

  it('turns an edited form into payload fields', () => {
    const f = {
      title: ' Swim ',
      date: '2026-11-21',
      allDay: false,
      start: '09:00',
      end: '10:00',
      memberIds: ['mem_mia'],
      location: '',
      description: '',
    };
    expect(editedEvent(f, tz)).toEqual({
      title: 'Swim',
      allDay: false,
      start: '2026-11-21T15:00:00.000Z',
      end: '2026-11-21T16:00:00.000Z',
      members: ['mem_mia'],
      location: '',
    });
  });
});
