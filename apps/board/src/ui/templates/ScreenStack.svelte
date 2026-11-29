<script lang="ts">
  import type { Snippet } from 'svelte';

  interface Props {
    children: Snippet;
    class?: string;
    spacing?: 'default' | 'compact' | 'phone';
  }

  let { children, class: cls, spacing = 'default' }: Props = $props();
</script>

<div class={['screen-stack', cls]} data-spacing={spacing}>
  {@render children()}
</div>

<style>
  .screen-stack {
    flex: var(--screen-flex, 1);
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: var(--gap);
  }

  .screen-stack[data-spacing='compact'] {
    gap: var(--s-3);
  }

  .screen-stack[data-spacing='phone'] {
    gap: var(--screen-phone-gap, normal);
  }
</style>
