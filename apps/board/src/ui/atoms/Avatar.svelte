<script lang="ts">
  import type { HTMLAttributes } from 'svelte/elements';

  interface Props extends HTMLAttributes<HTMLElement> {
    color: string;
    initial?: string;
    size?: 'small' | 'regular' | 'large' | 'kid' | 'phone';
    element?: 'span' | 'button';
  }

  let { color, initial, size = 'regular', element = 'span', class: cls, ...rest }: Props = $props();
</script>

<svelte:element
  this={element}
  {...rest}
  type={element === 'button' ? 'button' : undefined}
  aria-hidden={rest['aria-hidden'] ?? (element === 'span' ? true : undefined)}
  class={['av', cls]}
  data-size={size}
  style:--avatar-fill="var(--{color})">{initial}</svelte:element
>

<style>
  .av {
    width: var(--avatar-size);
    height: var(--avatar-size);
    border-radius: 50%;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: var(--t-xs);
    font-weight: 800;
    color: var(--ink);
    background: var(--avatar-fill);
    flex: none;
  }

  .av[data-size='small'] {
    width: var(--avatar-small);
    height: var(--avatar-small);
  }

  .av[data-size='large'] {
    width: var(--avatar-large);
    height: var(--avatar-large);
    font-size: var(--t-l);
  }

  .av[data-size='kid'] {
    width: var(--avatar-kid);
    height: var(--avatar-kid);
    font-size: var(--t-xl);
  }

  .av[data-size='phone'] {
    width: var(--avatar-phone);
    height: var(--avatar-phone);
    font-size: var(--p-xs);
  }
</style>
