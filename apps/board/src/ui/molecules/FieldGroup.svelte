<script lang="ts">
  import type { HTMLAttributes } from 'svelte/elements';

  interface Props extends HTMLAttributes<HTMLElement> {
    element: 'form' | 'div';
    phone?: boolean;
    flush?: boolean;
    offset?: boolean;
    width?: string;
  }

  let {
    element,
    phone = false,
    flush = false,
    offset = false,
    width,
    class: cls,
    children,
    ...rest
  }: Props = $props();
</script>

<svelte:element
  this={element}
  {...rest}
  class={[phone ? 'p-add' : 'add', cls]}
  data-flush={flush}
  data-offset={offset}
  style:width
>
  {@render children?.()}
</svelte:element>

<style>
  .add,
  .p-add {
    display: flex;
  }

  .add {
    --btn-height: var(--field-action-height);

    gap: var(--s-2);
    margin-bottom: var(--s-2);
  }

  .p-add {
    gap: var(--s-1);
    margin-bottom: var(--p-form-bottom-gap);
  }

  [data-flush='true'] {
    margin-bottom: 0;
  }

  [data-offset='true'] {
    margin-top: var(--s-1);
  }
</style>
