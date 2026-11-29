import { describe, expect, it } from 'vitest';
import type { Item } from './home-logic.js';
import {
  aisleTag,
  byAisle,
  defaultMeal,
  mealWeek,
  missingIngredients,
  type Meal,
  type Recipe,
} from './meals-logic.js';

const days = ['2026-11-16', '2026-11-17', '2026-11-18'];
const tacos: Recipe = {
  recipeId: 'rcp_tacos',
  name: 'Tacos',
  ingredients: [
    { item: 'Tortillas', qty: '10', aisle: 'pantry' },
    { item: 'Limes', qty: '2', aisle: 'produce' },
    { item: 'Salsa', qty: '1 jar', aisle: '' },
  ],
  steps: '',
  tags: [],
};
const recipes = new Map([[tacos.recipeId, tacos]]);
const meal = (date: string, slot: Meal['slot'], extra: Partial<Meal> = {}): Meal => ({
  mealId: `${date}_${slot}`,
  date,
  slot,
  ...extra,
});

describe('mealWeek', () => {
  it('rows only for slots used this week (dinner always), recipe names first', () => {
    const rows = mealWeek(
      [
        meal('2026-11-17', 'dinner', { recipeId: 'rcp_tacos' }),
        meal('2026-11-18', 'breakfast', { title: 'Pancakes' }),
        meal('2026-11-25', 'snack', { title: 'Out of range' }),
      ],
      days,
      recipes,
    );
    expect(rows.map((r) => r.slot)).toEqual(['breakfast', 'dinner']);
    expect(rows[1]?.cells.map((c) => c.name)).toEqual([null, 'Tacos', null]);
    expect(rows[0]?.cells[2]?.name).toBe('Pancakes');
  });
});

describe('defaultMeal', () => {
  it('prefers tonight, then today, then the first recipe meal', () => {
    const lunch = meal('2026-11-18', 'lunch', { title: 'Soup' });
    const dinner = meal('2026-11-18', 'dinner', { recipeId: 'rcp_tacos' });
    const early = meal('2026-11-16', 'dinner', { recipeId: 'rcp_tacos' });
    expect(defaultMeal([lunch, dinner, early], days, '2026-11-18')).toBe(dinner);
    expect(defaultMeal([lunch, early], days, '2026-11-18')).toBe(lunch);
    expect(defaultMeal([early], days, '2026-11-18')).toBe(early);
    expect(defaultMeal([], days, '2026-11-18')).toBeNull();
  });
});

describe('ingredients', () => {
  it('groups by aisle in store order, blank aisle last as other', () => {
    expect(byAisle(tacos.ingredients).map((g) => g.aisle)).toEqual(['Produce', 'Pantry', 'Other']);
  });

  it('skips what is already on the list unchecked', () => {
    const grocery = [
      { id: 'a', title: ' limes ', checked: false },
      { id: 'b', title: 'Tortillas', checked: true },
    ] as Item[];
    expect(missingIngredients(tacos.ingredients, grocery).map((i) => i.item)).toEqual([
      'Tortillas',
      'Salsa',
    ]);
  });

  it('only passes aisle tags the rules accept', () => {
    expect(aisleTag('Canned Goods')).toBe('canned-goods');
    expect(aisleTag('')).toBeUndefined();
    expect(aisleTag('aisle 7')).toBeUndefined();
  });
});
