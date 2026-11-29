<script lang="ts">
  import { dtf } from '../app/format';
  import MealWeek from '../ui/organisms/MealWeek.svelte';
  import RecipeCard from '../ui/organisms/RecipeCard.svelte';
  import DateToolbar from '../ui/organisms/DateToolbar.svelte';
  import ScreenStack from '../ui/templates/ScreenStack.svelte';
  // Meals (T-25): the week's MealPlan as a grid (one row per slot in use, dinner always),
  // and a recipe card for the picked meal (tonight's dinner by default) with ingredients by
  // aisle, steps, and "Add to Grocery" for the ingredients not already on the list.
  // Read-only otherwise: meals are planned in the sheet or by KIDA (T-37).
  import { collection, query, where } from 'firebase/firestore';
  import { onDestroy } from 'svelte';
  import { panel } from '../app/motion.svelte';
  import { rangeFor } from '../app/calendar-logic';
  import { addItem } from '../app/complete';
  import { db } from '../app/firebase';
  import { dayHeader, localDate, type Item, type Member } from '../app/home-logic';
  import { watch } from '../app/listen';
  import type { ListDoc } from '../app/lists-logic';
  import { DEFAULT_TIME_ZONE, live } from '../app/live.svelte';
  import { session } from '../app/session.svelte';
  import {
    aisleTag,
    defaultMeal,
    mealName,
    mealWeek,
    missingIngredients,
    SLOT_LABELS,
    type Meal,
    type Recipe,
  } from '../app/meals-logic';

  const tz = $derived(live.settings?.timezone ?? DEFAULT_TIME_ZONE);
  const weekStart = $derived(live.settings?.weekStart ?? 'sun');
  let now = $state(Date.now());
  const today = $derived(localDate(now, tz));
  let anchor = $derived(today);
  const range = $derived(rangeFor('week', anchor, weekStart));

  let meals = $state.raw<Meal[]>([]);
  let recipeList = $state.raw<Recipe[]>([]);
  let members = $state.raw<(Member & { id: string })[]>([]);
  let grocery = $state.raw<ListDoc | null>(null);
  let groceryItems = $state.raw<Item[]>([]);
  /** The meal the recipe card shows; null = the default for this week. */
  let picked = $state<string | null>(null);
  let adding = $state(false);
  let addResult = $state<{ mealId: string; added: number } | 'error' | null>(null);

  const recipes = $derived(new Map(recipeList.map((r) => [r.recipeId, r])));
  const people = $derived(new Map(members.map((m) => [m.memberId, m])));
  const rows = $derived(mealWeek(meals, range.days, recipes));
  const heads = $derived(range.days.map((date) => ({ date, ...dayHeader(date, today) })));
  const current = $derived(
    meals.find((m) => m.mealId === picked) ?? defaultMeal(meals, range.days, today),
  );
  const recipe = $derived(current?.recipeId ? (recipes.get(current.recipeId) ?? null) : null);
  const missing = $derived(recipe ? missingIngredients(recipe.ingredients, groceryItems) : []);
  const steps = $derived(
    (recipe?.steps ?? '')
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean),
  );

  const tick = setInterval(() => (now = Date.now()), 60_000);
  const subs = [
    watch<Recipe>('ml:recipes', collection(db, 'recipes'), (r) => (recipeList = r)),
    watch<Member>(
      'ml:members',
      query(collection(db, 'members'), where('active', '==', true)),
      (r) => (members = r),
    ),
    watch<Omit<ListDoc, 'id'>>(
      'ml:meals:groceryList',
      query(collection(db, 'lists'), where('kind', '==', 'grocery')),
      (r) => (grocery = r[0] ?? null),
    ),
  ];
  onDestroy(() => {
    clearInterval(tick);
    subs.forEach((u) => u());
  });
  // Single-field range on `date`: no composite index.
  $effect(() =>
    watch<Meal>(
      'ml:meals',
      query(
        collection(db, 'mealPlan'),
        where('date', '>=', range.days[0] ?? today),
        where('date', '<=', range.days.at(-1) ?? today),
      ),
      (r) => (meals = r),
      { scope: range.days[0] ?? today },
    ),
  );
  const groceryId = $derived(grocery?.id ?? null);
  $effect(() => {
    const id = groceryId;
    if (!id) return undefined;
    return watch<Item>(
      `ml:items:${id}`,
      collection(db, `lists/${id}/items`),
      (r) => (groceryItems = r),
    );
  });

  /** "Tonight", "Today · Lunch", "Thursday · Dinner". */
  function whenLabel(m: Meal): string {
    if (m.date === today) return m.slot === 'dinner' ? 'Tonight' : `Today · ${SLOT_LABELS[m.slot]}`;
    const day = dtf({ weekday: 'long', timeZone: 'UTC' }).format(new Date(`${m.date}T12:00:00Z`));
    return `${day} · ${SLOT_LABELS[m.slot]}`;
  }

  function pick(m: Meal): void {
    picked = m.mealId;
    addResult = null;
  }

  function move(to: string): void {
    anchor = to;
    picked = null;
    addResult = null;
  }

  /** T-48: the shell shows the Cooking view. */
  function expand(): void {
    if (!current || !recipe) return;
    session.cooking = { name: mealName(current, recipes), ingredients: recipe.ingredients, steps };
  }

  async function addToGrocery(): Promise<void> {
    const listId = groceryId;
    const meal = current;
    if (!listId || !meal || adding || !missing.length) return;
    adding = true;
    const toAdd = missing;
    try {
      await Promise.all(toAdd.map((i) => addItem(listId, i.item, aisleTag(i.aisle))));
      addResult = { mealId: meal.mealId, added: toAdd.length };
    } catch {
      addResult = 'error';
    } finally {
      adding = false;
    }
  }
</script>

<ScreenStack class="app-meals" spacing="compact">
  <DateToolbar
    title={range.title}
    unit="week"
    currentLabel="This week"
    onprevious={() => move(range.prev)}
    oncurrent={() => move(today)}
    onnext={() => move(range.next)}
  />

  <MealWeek
    title={range.title}
    {heads}
    {rows}
    {people}
    selected={current?.mealId}
    {whenLabel}
    onpick={pick}
  />
  <RecipeCard
    meal={current
      ? { id: current.mealId, name: mealName(current, recipes), when: whenLabel(current) }
      : null}
    {recipe}
    {steps}
    missingCount={missing.length}
    addDisabled={adding || !groceryId}
    addFailed={addResult === 'error'}
    groceryMessage={addResult &&
    addResult !== 'error' &&
    current &&
    addResult.mealId === current.mealId
      ? `Added ${addResult.added} to Grocery`
      : 'All on the Grocery list'}
    enter={panel}
    onexpand={expand}
    onadd={addToGrocery}
  />
</ScreenStack>
