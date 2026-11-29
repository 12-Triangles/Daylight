<script lang="ts">
  import type { Snippet } from 'svelte';

  interface Props {
    count: number;
    compact: boolean;
    children: Snippet;
  }

  let { count, compact, children }: Props = $props();
</script>

<div class={['kids', { compact }]} style:grid-template-columns="repeat({count}, minmax(0, 1fr))">
  {@render children()}
</div>

<style>
  .kids {
    display: grid;
    gap: var(--gap);
    flex: 1;
    min-height: 0;
  }
</style>
