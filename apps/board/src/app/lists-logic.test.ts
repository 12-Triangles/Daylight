import { describe, expect, it } from 'vitest';
import type { Item } from './home-logic.js';
import { listView, orderLists } from './lists-logic.js';

const item = (id: string, aisle?: string, checked = false): Item => ({
  id,
  title: id,
  aisle,
  checked,
  position: id,
  updatedAt: '2026-11-10T00:00:00Z',
});

describe('orderLists', () => {
  it('puts Grocery, then Family, then adults A–Z', () => {
    const lists = orderLists([
      { id: 'j', title: 'Jordan', kind: 'adult' },
      { id: 'f', title: 'Family To-Do', kind: 'family' },
      { id: 'a', title: 'Alex', kind: 'adult' },
      { id: 'g', title: 'Grocery', kind: 'grocery' },
    ]);
    expect(lists.map((l) => l.title)).toEqual(['Grocery', 'Family To-Do', 'Alex', 'Jordan']);
  });
});

describe('listView', () => {
  it('balances whole aisle groups over two columns and sinks checked items', () => {
    const items = [
      ...['a1', 'a2', 'a3', 'a4', 'a5'].map((i) => item(i, 'produce')),
      ...['d1', 'd2', 'd3'].map((i) => item(i, 'dairy')),
      ...['b1', 'b2'].map((i) => item(i, 'bakery')),
      ...['p1', 'p2', 'p3'].map((i) => item(i, 'pantry')),
      ...['h1', 'h2'].map((i) => item(i, 'household')),
      item('done1', 'produce', true),
      item('done2', undefined, true),
    ];
    const v = listView(items, 'grocery');
    expect(v.columns.map((c) => c.map((g) => `${g.label}:${g.items.length}`))).toEqual([
      ['Produce:5', 'Dairy:3'],
      ['Bakery:2', 'Pantry:3', 'Household:2'],
    ]);
    expect(v.checked.map((i) => i.id)).toEqual(['done1', 'done2']);
    expect(v.toGet).toBe(15);
  });

  it('splits other lists in half without labels', () => {
    const v = listView(
      ['t1', 't2', 't3'].map((i) => item(i)),
      'family',
    );
    expect(v.columns.map((c) => c.map((g) => [g.label, g.items.map((i) => i.id)]))).toEqual([
      [['', ['t1', 't2']]],
      [['', ['t3']]],
    ]);
    expect(listView([], 'family').columns).toEqual([[], []]);
  });
});
