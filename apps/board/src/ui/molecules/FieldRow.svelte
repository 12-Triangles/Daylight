<script lang="ts">
  import type { HTMLAttributes } from 'svelte/elements';

  interface Props extends HTMLAttributes<HTMLElement> {
    element: 'div' | 'form';
    variant?: 'settings' | 'event';
    first?: boolean;
  }

  let {
    element,
    variant = 'settings',
    first = false,
    children,
    class: cls,
    ...rest
  }: Props = $props();
</script>

<svelte:element
  this={element}
  {...rest}
  class={['set-row', cls]}
  data-variant={variant}
  data-first={first}
>
  {@render children?.()}
</svelte:element>

<style>
  .set-row {
    display: flex;
    align-items: center;
    flex-wrap: var(--form-row-wrap, nowrap);
    gap: var(--form-row-gap, var(--s-3));
    min-height: var(--form-row-height, var(--settings-row-height));
    padding: var(--form-row-padding, var(--gap-col)) 0;
    border-top: var(--form-row-divider, var(--settings-row-divider)) solid var(--hairline);
  }

  .set-row[data-first='true'] {
    border-top: 0;
  }

  .set-row[data-variant='event'] {
    flex-wrap: var(--event-field-wrap, nowrap);
    gap: var(--event-field-gap, var(--s-3));
    min-height: var(--event-field-row-height);
    padding: 0;
    border-top: 0;
  }

  /* The caller supplies an existing label or a span linked to the control by its ID. */
  .set-row > :global(.set-label) {
    flex: var(--form-row-label-flex, 1);
    min-width: 0;
    max-width: var(--form-row-label-limit);
    font-size: var(--t-m);
    font-weight: 700;
  }

  .set-row[data-variant='event'] > :global(.set-label) {
    flex: var(--event-field-label-flex, 1);
    max-width: var(--event-field-max-width);
  }
</style>
