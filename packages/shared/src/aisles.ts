// Grocery aisle groups in store order (docs/design-brief.md, Lists). Zod-free so the board
// can import it (`@daylight/shared/aisles`). Unknown aisles sort A–Z after Household.
export const AISLE_ORDER = ['produce', 'dairy', 'bakery', 'pantry', 'frozen', 'household'] as const;

/** Sort key for an aisle tag: store order, then unknown aisles A–Z, then "other" last. */
export function aisleRank(aisle: string | undefined): [number, string] {
  const a = (aisle ?? '').trim().toLowerCase();
  if (!a || a === 'other') return [AISLE_ORDER.length + 1, ''];
  const i = (AISLE_ORDER as readonly string[]).indexOf(a);
  return i >= 0 ? [i, ''] : [AISLE_ORDER.length, a];
}
