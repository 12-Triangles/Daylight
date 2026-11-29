<script lang="ts">
  import type { HTMLButtonAttributes } from 'svelte/elements';

  interface Props extends HTMLButtonAttributes {
    appearance?: 'default' | 'primary' | 'surface';
    round?: boolean;
    phone?: boolean;
    element?: HTMLButtonElement;
  }

  let {
    appearance = 'default',
    round = false,
    phone = false,
    element = $bindable(),
    type = 'button',
    class: cls,
    children,
    ...rest
  }: Props = $props();
</script>

<button
  {...rest}
  bind:this={element}
  {type}
  class={[
    phone ? 'p-btn' : 'btn',
    !phone && appearance !== 'default' && `btn-${appearance}`,
    !phone && round && 'btn-round',
    cls,
  ]}
>
  {@render children?.()}
</button>

<style>
  button:where(.btn) {
    --icon-size: var(--t-m);
    height: var(--btn-height);
    padding: 0 var(--btn-inset);
    border-radius: var(--r-pill);
    font-size: var(--t-s);
    font-weight: 800;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: var(--btn-gap);
    background: var(--ground);
    color: var(--ink);
  }

  button:where(.btn[disabled]) {
    opacity: var(--btn-disabled-opacity, 1);
    cursor: var(--btn-disabled-cursor, pointer);
  }

  button:where(.btn-primary) {
    background: var(--ink);
    color: var(--on-ink);
  }

  button:where(.btn-surface) {
    background: var(--surface);
    box-shadow: var(--shadow-card);
  }

  button:where(.btn-round) {
    width: var(--btn-height);
    padding: 0;
  }

  button:where(.p-btn) {
    height: var(--p-btn-height);
    padding: 0 var(--s-3);
    border-radius: var(--r-pill);
    background: var(--ink);
    color: var(--on-ink);
    font-size: var(--p-s);
    font-weight: 800;
  }
</style>
