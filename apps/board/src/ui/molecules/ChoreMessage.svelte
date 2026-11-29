<script lang="ts">
  import { Check } from 'lucide';
  import type { Snippet } from 'svelte';
  import Avatar from '../atoms/Avatar.svelte';
  import Icon from '../atoms/Icon.svelte';

  interface Props {
    color?: string;
    complete?: boolean;
    kid?: boolean;
    children: Snippet;
  }

  let { color, complete = false, kid = false, children }: Props = $props();
</script>

<p class={color ? 'nothing' : 'summary'} data-kid={kid}>
  {#if color}<Avatar {color} />{:else if complete}<Icon icon={Check} />{/if}
  {@render children()}
</p>

<style>
  .summary {
    --icon-size: var(--t-m);

    display: flex;
    align-items: center;
    gap: var(--chore-note-gap);
    min-height: var(--row);
    font-size: var(--t-s);
    font-weight: 700;
    color: var(--ink-2);
    border-bottom: var(--chore-note-rule) solid var(--hairline);
  }

  .nothing {
    display: flex;
    align-items: center;
    gap: var(--s-2);
    padding-top: var(--s-2);
    font-size: var(--t-m);
    font-weight: 700;
    color: var(--ink-2);
  }

  .summary[data-kid='true'] {
    display: block;
  }
</style>
