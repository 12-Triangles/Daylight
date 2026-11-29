<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { TransitionConfig } from 'svelte/transition';

  interface Props {
    inert: boolean;
    style: string;
    leave: (node: Element) => TransitionConfig;
    ongone: () => void;
    header: Snippet;
    body: Snippet;
  }

  let { inert, style, leave, ongone, header, body }: Props = $props();
</script>

<section
  class="cooking"
  aria-labelledby="cooking-title"
  {inert}
  {style}
  out:leave|global
  onoutroend={ongone}
>
  {@render header()}
  {@render body()}
</section>

<style>
  .cooking {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: var(--gap);
    padding: var(--gap) var(--gutter) var(--hit);
  }
</style>
