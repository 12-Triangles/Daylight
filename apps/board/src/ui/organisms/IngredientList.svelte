<script lang="ts">
  import Card from '../atoms/Card.svelte';
  import Text from '../atoms/Text.svelte';
  import { byAisle, type Ingredient } from '../../app/meals-logic';

  interface Props {
    ingredients: Ingredient[];
    cooking?: boolean;
  }

  let { ingredients, cooking = false }: Props = $props();
  const groups = $derived(byAisle(ingredients));
  const heading = $derived(cooking ? 'h2' : 'h3');
  const subheading = $derived(cooking ? 'h3' : 'h4');
</script>

<Card element="div" class="scroll" variant={cooking ? 'board' : 'plain'}>
  <Text element={heading} variant="card-title">Ingredients</Text>
  {#each groups as group (group.aisle)}
    <Text element={subheading} variant="group">{group.aisle}</Text>
    <ul class="ingredients">
      {#each group.items as ingredient (ingredient.item)}
        <li><span>{ingredient.item}</span><span class="qty">{ingredient.qty}</span></li>
      {/each}
    </ul>
  {/each}
</Card>

<style>
  .ingredients {
    list-style: none;
  }

  .ingredients li {
    display: flex;
    justify-content: space-between;
    gap: var(--s-2);
    min-height: var(--ingredient-row-height);
    align-items: center;
    border-top: var(--ingredient-row-divider) solid var(--hairline);
    font-size: var(--t-m);
    font-weight: 700;
  }

  .ingredients li:first-child {
    border-top: 0;
  }

  .ingredients .qty {
    color: var(--ink-2);
    font-size: var(--t-s);
    white-space: nowrap;
  }
</style>
