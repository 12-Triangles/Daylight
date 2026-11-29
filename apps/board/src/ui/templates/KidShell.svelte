<script lang="ts">
  import type { Snippet } from 'svelte';

  interface Props {
    header: Snippet;
    body: Snippet;
    showBody: boolean;
  }

  let { header, body, showBody }: Props = $props();
</script>

<div class="kid-mode">
  <header class="km-head">{@render header()}</header>
  {#if showBody}
    <div class="km-body">{@render body()}</div>
  {/if}
</div>

<style>
  .kid-mode,
  .km-body {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: var(--gap);
  }

  .km-head {
    display: flex;
    align-items: center;
    gap: var(--s-4);
    min-height: var(--avatar-kid);
  }
</style>
