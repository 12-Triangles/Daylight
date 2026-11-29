// Pure logic for Meals (T-25): the week grid by slot, the recipe card, and which
// ingredients "Add to Grocery" still needs to add.
import type { MealPlanDoc, RecipeDoc } from '@daylight/shared';
import { aisleRank } from '@daylight/shared/aisles';
import type { Item } from './home-logic';

export type Meal = Pick<MealPlanDoc, 'mealId' | 'date' | 'slot' | 'recipeId' | 'title' | 'cook'>;
export type Recipe = Pick<
  RecipeDoc,
  'recipeId' | 'name' | 'ingredients' | 'steps' | 'tags' | 'prepMinutes'
>;
export type Slot = Meal['slot'];
export type Ingredient = Recipe['ingredients'][number];

const SLOT_ORDER: readonly Slot[] = ['breakfast', 'lunch', 'dinner', 'snack'];
export const SLOT_LABELS: Record<Slot, string> = {
  breakfast: 'Breakfast',
  lunch: 'Lunch',
  dinner: 'Dinner',
  snack: 'Snack',
};

export interface Cell {
  date: string;
  meal: Meal | null;
  /** Recipe name, else the free-text title. */
  name: string | null;
}
export interface SlotRow {
  slot: Slot;
  cells: Cell[];
}

/**
 * One row per slot that has a meal this week, in day order. Dinner always shows, so an
 * empty week still reads as a meal grid ("Nothing planned" cells).
 */
export function mealWeek(meals: Meal[], days: string[], recipes: Map<string, Recipe>): SlotRow[] {
  const byKey = new Map(meals.map((m) => [`${m.date}_${m.slot}`, m]));
  const inWeek = new Set(meals.filter((m) => days.includes(m.date)).map((m) => m.slot));
  inWeek.add('dinner');
  return SLOT_ORDER.filter((s) => inWeek.has(s)).map((slot) => ({
    slot,
    cells: days.map((date) => {
      const meal = byKey.get(`${date}_${slot}`) ?? null;
      return { date, meal, name: meal ? mealName(meal, recipes) : null };
    }),
  }));
}

export const mealName = (m: Meal, recipes: Map<string, Recipe>): string =>
  (m.recipeId && recipes.get(m.recipeId)?.name) || m.title || 'Meal';

/** The meal the recipe card opens on: tonight's dinner, else today's next meal, else the
 *  week's first meal with a recipe. */
export function defaultMeal(meals: Meal[], days: string[], today: string): Meal | null {
  const week = meals
    .filter((m) => days.includes(m.date))
    .sort((a, b) => a.date.localeCompare(b.date) || rank(a.slot) - rank(b.slot));
  return (
    week.find((m) => m.date === today && m.slot === 'dinner') ??
    week.find((m) => m.date === today) ??
    week.find((m) => m.recipeId) ??
    week[0] ??
    null
  );
}
const rank = (s: Slot): number => SLOT_ORDER.indexOf(s);

/** Ingredients grouped by aisle in store order, labeled like Lists ("Produce", "Other" last). */
export function byAisle(ingredients: Ingredient[]): { aisle: string; items: Ingredient[] }[] {
  const groups = new Map<string, Ingredient[]>();
  for (const i of ingredients) {
    const a = i.aisle.trim().toLowerCase() || 'other';
    groups.set(a, [...(groups.get(a) ?? []), i]);
  }
  return [...groups]
    .sort(([a], [b]) => {
      const [ra, na] = aisleRank(a);
      const [rb, nb] = aisleRank(b);
      return ra - rb || na.localeCompare(nb);
    })
    .map(([aisle, items]) => ({ aisle: aisle.charAt(0).toUpperCase() + aisle.slice(1), items }));
}

const norm = (s: string): string => s.trim().toLowerCase().replace(/\s+/g, ' ');

/** Ingredients not already on the Grocery list unchecked (same name, any case). */
export function missingIngredients(ingredients: Ingredient[], grocery: Item[]): Ingredient[] {
  const have = new Set(grocery.filter((i) => !i.checked).map((i) => norm(i.title)));
  return ingredients.filter((i) => !have.has(norm(i.item)));
}

/** An aisle tag the item rules accept (`^[a-z][a-z-]*$`), else none. */
export function aisleTag(aisle: string): string | undefined {
  const a = aisle.trim().toLowerCase().replace(/\s+/g, '-');
  return /^[a-z][a-z-]{0,30}$/.test(a) ? a : undefined;
}
