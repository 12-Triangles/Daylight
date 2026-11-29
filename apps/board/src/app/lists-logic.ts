// Pure logic for the Lists screen (T-24): list order, aisle groups in two balanced columns,
// and checked items sinking into a collapsed "Checked · n" group.
import { byAisle, byPosition, type Aisle, type Item } from './home-logic';

export interface ListDoc {
  id: string;
  title: string;
  kind: 'grocery' | 'family' | 'adult';
}

const KIND_ORDER = { grocery: 0, family: 1, adult: 2 } as const;

/** Grocery, then Family To-Do, then adults' lists A–Z (design brief: the switcher order). */
export function orderLists(lists: ListDoc[]): ListDoc[] {
  return [...lists].sort(
    (a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.title.localeCompare(b.title),
  );
}

export interface ListView {
  /** Two columns of groups; each column flows top to bottom. */
  columns: [Aisle[], Aisle[]];
  checked: Item[];
  toGet: number;
}

/**
 * Unchecked items in two columns. Grocery groups by aisle and keeps groups whole,
 * filling the left column until it holds about half the rows; other lists split their
 * rows in half under no label.
 */
export function listView(items: Item[], kind: ListDoc['kind']): ListView {
  const open = items.filter((i) => !i.checked);
  const checked = items.filter((i) => i.checked).sort(byPosition);
  const half = Math.ceil(open.length / 2);
  let columns: [Aisle[], Aisle[]];
  if (kind === 'grocery') {
    const left: Aisle[] = [];
    const right: Aisle[] = [];
    let n = 0;
    for (const g of byAisle(open)) {
      // Put a group left while the left column is still under half (rounding to the closer split).
      if (!right.length && n + g.items.length / 2 <= half) {
        left.push(g);
        n += g.items.length;
      } else right.push(g);
    }
    columns = [left, right];
  } else {
    const rows = open.sort(byPosition);
    columns = [
      rows.length ? [{ label: '', items: rows.slice(0, half) }] : [],
      rows.length > half ? [{ label: '', items: rows.slice(half) }] : [],
    ];
  }
  return { columns, checked, toGet: open.length };
}
