<script lang="ts">
  import type { IconNode } from 'lucide';
  import type { HTMLAttributes } from 'svelte/elements';
  import Icon from './Icon.svelte';

  interface Props extends HTMLAttributes<HTMLSpanElement> {
    icon?: IconNode;
    tone?: 'muted' | 'surface' | 'ground';
    scale?: 'standard' | 'compact' | 'lag' | 'tag';
    offset?: boolean;
  }

  let {
    icon,
    tone = 'muted',
    scale = 'standard',
    offset = false,
    class: cls,
    children,
    ...rest
  }: Props = $props();
</script>

<span
  {...rest}
  class={[scale === 'standard' && 'badge', cls]}
  data-badge={scale}
  data-tone={tone}
  data-offset={offset}
  >{#if icon}<Icon {icon} />{/if}{@render children?.()}</span
>

<style>
  span[data-badge] {
    display: inline-flex;
    align-items: center;
    gap: var(--s-1);
    height: var(--badge-height);
    padding: 0 var(--badge-inset);
    border-radius: var(--r-pill);
    font-size: var(--t-xs);
    font-weight: 800;
    white-space: nowrap;
    --icon-size: var(--t-s);
  }

  span[data-badge='compact'] {
    gap: var(--badge-compact-gap);
    height: var(--badge-compact-height);
    padding: 0 var(--badge-compact-inset);
    font-size: var(--p-xs);
    --icon-size: inherit;
  }

  span[data-badge='lag'] {
    gap: var(--weather-gap);
    height: var(--lag-height);
    padding: 0 var(--lag-inset);
    font-weight: 700;
  }

  span[data-badge='tag'] {
    font-weight: 700;
    white-space: normal;
  }

  span[data-offset='true'] {
    margin-top: var(--s-1);
  }

  span[data-tone='surface'] {
    background: var(--surface);
    color: var(--ink);
  }

  span[data-tone='ground'] {
    background: var(--ground);
    color: var(--ink);
  }

  span[data-tone='muted'] {
    background: var(--ground);
    color: var(--ink-2);
  }
</style>
