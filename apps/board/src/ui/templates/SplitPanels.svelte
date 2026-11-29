<script lang="ts">
  import type { Snippet } from 'svelte';

  interface Props {
    first: Snippet;
    second: Snippet;
    layout?: 'equal' | 'recipe';
  }

  let { first, second, layout = 'equal' }: Props = $props();
</script>

<div class={layout === 'recipe' ? 'cooking-body' : 'pair'}>
  {@render first()}
  {@render second()}
</div>

<style>
  .pair {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--gap);
    flex: 1;
    min-height: 0;
  }

  /* The panel snippets own the card and scroll elements in each region. */
  .pair :global(.card) {
    display: flex;
    flex-direction: column;
  }

  .pair :global(.scroll) {
    flex: 1;
    min-height: 0;
  }

  .cooking-body {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: var(--recipe-column-tracks);
    gap: var(--gap);
  }
</style>
