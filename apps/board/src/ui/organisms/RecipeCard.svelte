<script lang="ts">
  import { Check, CircleAlert, Clock, Maximize2, ShoppingCart } from 'lucide';
  import type { TransitionConfig } from 'svelte/transition';
  import type { Recipe } from '../../app/meals-logic';
  import Badge from '../atoms/Badge.svelte';
  import Button from '../atoms/Button.svelte';
  import Card from '../atoms/Card.svelte';
  import Icon from '../atoms/Icon.svelte';
  import Text from '../atoms/Text.svelte';
  import IngredientList from './IngredientList.svelte';
  import RecipeSteps from './RecipeSteps.svelte';

  interface Props {
    meal: { id: string; name: string; when: string } | null;
    recipe: Recipe | null;
    steps: readonly string[];
    missingCount: number;
    addDisabled: boolean;
    addFailed: boolean;
    groceryMessage: string;
    enter?: (
      node: Element,
      params: unknown,
      info: { direction: 'in' | 'out' | 'both' },
    ) => TransitionConfig;
    onexpand: () => void;
    onadd: () => void;
  }

  let {
    meal,
    recipe,
    steps,
    missingCount,
    addDisabled,
    addFailed,
    groceryMessage,
    enter = () => ({ duration: 0 }),
    onexpand,
    onadd,
  }: Props = $props();
</script>

<Card element="section" class="recipe" aria-labelledby="recipe-title">
  {#if meal}
    <!-- a newly picked meal's detail arrives on the moderate tier (FF panel) -->
    {#key meal.id}
      <div class="recipe-head" in:enter>
        <div>
          <Text element="h2" variant="headline" id="recipe-title">{meal.name}</Text>
          <p class="recipe-meta">
            <span class="when">{meal.when}</span>
            {#if recipe?.prepMinutes}<span class="prep"
                ><Icon icon={Clock} />{recipe.prepMinutes} min</span
              >{/if}
            {#each recipe?.tags ?? [] as t (t)}<Badge class="tag" scale="tag">{t}</Badge>{/each}
          </p>
        </div>
        {#if recipe}
          <div class="recipe-actions">
            <Button type="button" onclick={onexpand}><Icon icon={Maximize2} />Expand</Button>
            <div class="recipe-add">
              {#if missingCount}
                <Button type="button" appearance="primary" disabled={addDisabled} onclick={onadd}
                  ><Icon icon={ShoppingCart} />Add {missingCount} to Grocery</Button
                >
              {:else}
                <Text element="p" variant="strong-status" class="recipe-done">
                  <Icon icon={Check} />{groceryMessage}
                </Text>
              {/if}
              {#if addFailed}
                <Text element="p" variant="status" role="alert">
                  <Icon icon={CircleAlert} />Not added yet. Try again.
                </Text>
              {/if}
            </div>
          </div>
        {/if}
      </div>
      {#if recipe}
        <div class="recipe-body" in:enter>
          <IngredientList ingredients={recipe.ingredients} />
          <RecipeSteps {steps} />
        </div>
      {:else}
        <p class="card-meta recipe-none" in:enter>No recipe for this one.</p>
      {/if}
    {/key}
  {:else}
    <Text element="h2" variant="headline" id="recipe-title">Nothing planned this week</Text>
    <Text element="p" variant="meta">
      Meals come from the MealPlan tab in the Daylight sheet, or KIDA’s Sunday plan.
    </Text>
  {/if}
</Card>

<style>
  /* The Card atom supplies the surface and the recipe supplies its flex layout. */
  /* recipe card: header, then ingredients | steps, each scrolling inside */
  :global(.card.recipe) {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: var(--s-4);
  }

  .recipe-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--s-4);
  }

  .recipe-meta {
    --icon-size: var(--t-m);
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--gap-col);
    margin-top: var(--gap-col);
    font-size: var(--t-xs);
    font-weight: 700;
    color: var(--ink-2);
  }

  .recipe-meta .when {
    color: var(--ink);
    font-weight: 800;
  }

  .recipe-meta .prep {
    display: inline-flex;
    align-items: center;
    gap: var(--s-1);
  }

  .recipe-add {
    --btn-disabled-opacity: var(--meal-add-disabled-opacity);
    --btn-disabled-cursor: default;
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: var(--gap-col);
    flex: none;
  }

  /* Text renders the completed status on its own element. */
  .recipe-add > :global(.recipe-done) {
    min-height: var(--btn-height);
  }

  .recipe-body {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: var(--recipe-column-tracks);
    gap: var(--recipe-column-gap);
  }

  /* IngredientList and RecipeSteps supply the direct scroll regions. */
  .recipe-body > :global(.scroll) {
    min-height: 0;
  }

  .recipe-none {
    font-weight: 700;
    color: var(--ink-2);
    font-size: var(--t-m);
  }

  .recipe-actions {
    display: flex;
    align-items: flex-start;
    gap: var(--gap-col);
    flex: none;
  }
</style>
