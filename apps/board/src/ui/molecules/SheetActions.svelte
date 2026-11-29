<script lang="ts">
  import type { Snippet } from 'svelte';

  interface Props {
    full?: boolean;
    children: Snippet;
  }

  let { full = false, children }: Props = $props();
</script>

<div class="sheet-actions" data-full={full}>{@render children()}</div>

<style>
  .sheet-actions {
    display: flex;
    justify-content: flex-end;
    gap: var(--s-2);
    padding-top: var(--s-3);
    flex-wrap: var(--sheet-actions-wrap, nowrap);
    --btn-disabled-opacity: 0.4;
    --btn-disabled-cursor: default;
  }

  .sheet-actions[data-full='true'] {
    width: 100%;
  }
</style>
