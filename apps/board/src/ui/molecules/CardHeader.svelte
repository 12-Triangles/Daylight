<script lang="ts">
  import type { Snippet } from 'svelte';

  interface Props {
    children: Snippet;
    phone?: boolean;
    flush?: boolean;
    spaced?: boolean;
  }

  let { children, phone = false, flush = false, spaced = false }: Props = $props();
</script>

<div class={phone ? 'p-card-head' : 'card-head'} data-flush={flush} data-spaced={spaced}>
  {@render children()}
</div>

<style>
  .card-head,
  .p-card-head {
    --text-card-title-space-override: 0;

    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .card-head {
    gap: var(--s-2);
    margin-bottom: var(--text-card-title-space);
  }

  .card-head[data-spaced='true'] {
    margin-bottom: var(--s-3);
  }

  .p-card-head {
    --phone-title-layout: inline-flex;
    --phone-title-space: 0;

    margin-bottom: var(--s-1);
  }

  .p-card-head[data-flush='true'] {
    align-self: stretch;
    margin-bottom: 0;
  }
</style>
