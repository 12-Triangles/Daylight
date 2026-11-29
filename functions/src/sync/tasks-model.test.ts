import { listItemDoc } from '@daylight/shared';
import { describe, expect, it } from 'vitest';
import { itemDoc, listDoc } from './tasks-model.js';

const now = new Date('2026-11-16T18:00:00Z');
const members = [
  { id: 'mem_alex', name: 'Alex', isKid: false },
  { id: 'mem_mia', name: 'Mia', isKid: true },
];

describe('tasks model', () => {
  it('maps Daylight lists by exact name and ignores the rest', () => {
    expect(listDoc({ title: 'Grocery' }, members)).toEqual({ title: 'Grocery', kind: 'grocery' });
    expect(listDoc({ title: 'Family To-Do' }, members)).toEqual({
      title: 'Family To-Do',
      kind: 'family',
    });
    expect(listDoc({ title: 'To-Do · alex' }, members)).toEqual({
      title: 'alex',
      kind: 'adult',
      memberId: 'mem_alex',
    });
    expect(listDoc({ title: 'To-Do · Mia' }, members)).toEqual({ title: 'Mia', kind: 'adult' }); // kids don't own adult lists
    expect(listDoc({ title: 'My Tasks' }, members)).toBeUndefined();
    expect(listDoc({ title: 'grocery' }, members)).toBeUndefined();
  });

  it('turns a task into a valid item doc, splitting tags out of notes', () => {
    const doc = itemDoc(
      {
        id: 't1',
        title: ' Black beans ',
        status: 'needsAction',
        notes: 'aisle:Pantry 2 cans kida:1a2b3c4d',
        position: '00000000000000000001',
        updated: '2026-11-16T15:00:00.000Z',
      },
      now,
    );
    expect(doc).toEqual({
      title: 'Black beans',
      checked: false,
      aisle: 'pantry',
      notes: '2 cans',
      position: '00000000000000000001',
      updatedAt: '2026-11-16T15:00:00.000Z',
      kidaOwned: true,
    });
    expect(listItemDoc.safeParse(doc).success).toBe(true);
  });

  it('skips deleted, untitled and long-done tasks but keeps recent checks', () => {
    const base = { title: 'Milk', updated: '2026-11-16T15:00:00Z', position: '1' };
    expect(itemDoc({ ...base, deleted: true }, now)).toBeUndefined();
    expect(itemDoc({ ...base, title: '  ' }, now)).toBeUndefined();
    expect(
      itemDoc({ ...base, status: 'completed', completed: '2026-11-01T00:00:00Z' }, now),
    ).toBeUndefined();
    expect(
      itemDoc({ ...base, status: 'completed', completed: '2026-11-15T00:00:00Z' }, now),
    ).toMatchObject({ checked: true, kidaOwned: false });
  });
});
