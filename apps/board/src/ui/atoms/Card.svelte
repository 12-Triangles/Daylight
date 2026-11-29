<script lang="ts">
  import type { HTMLAttributes } from 'svelte/elements';

  interface Props extends HTMLAttributes<HTMLElement> {
    element: 'section' | 'div';
    variant?: 'board' | 'phone' | 'plain';
    empty?: boolean;
  }

  let {
    element,
    variant = 'board',
    empty = false,
    class: cls,
    children,
    ...rest
  }: Props = $props();
</script>

<svelte:element
  this={element}
  {...rest}
  class={[
    variant === 'board' && 'card',
    variant === 'phone' && 'p-card',
    empty && 'card-empty',
    cls,
  ]}
>
  {@render children?.()}
</svelte:element>

<style>
  :where(.card, .p-card) {
    background: var(--surface);
    box-shadow: var(--shadow-card);
  }

  :where(.card) {
    border-radius: var(--r-card);
    padding: var(--card-padding);
    min-height: 0;
  }

  :where(.p-card) {
    border-radius: var(--p-r-card);
    padding: var(--s-2);
  }

  :where(.card-empty) {
    --headline-space: var(--text-card-title-space);

    flex: none;
    align-self: start;
    width: 100%;
  }
</style>
