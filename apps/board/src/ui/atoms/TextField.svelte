<script lang="ts">
  import type { HTMLInputAttributes } from 'svelte/elements';

  interface Props extends Omit<HTMLInputAttributes, 'type' | 'value'> {
    value?: string;
    element?: HTMLInputElement;
    variant?: 'default' | 'phone' | 'code';
  }

  let {
    value = $bindable(),
    element = $bindable(),
    variant = 'default',
    class: cls,
    ...rest
  }: Props = $props();
</script>

<input
  {...rest}
  type="text"
  class={['text-field', cls]}
  data-field={variant}
  bind:this={element}
  bind:value
/>

<style>
  .text-field {
    flex: 1;
    min-width: 0;
    height: var(--field-height);
    border-radius: var(--r-pill);
    border: var(--field-ring) solid var(--hairline);
    background: var(--ground);
    padding: 0 var(--field-inset);
    font: inherit;
    font-size: var(--field-text);
    font-weight: 700;
    color: var(--ink);
    user-select: var(--field-select, auto);
  }

  .text-field[data-field='phone'],
  .text-field[data-field='code'] {
    height: var(--p-field-height);
    border-width: var(--p-field-ring);
    padding-inline: var(--p-field-inset);
    font-size: var(--p-xs);
    --field-focus-fill: var(--ground);
  }

  .text-field[data-field='code'] {
    font-size: var(--p-s);
    letter-spacing: var(--pair-code-tracking);
    text-transform: uppercase;
  }

  .text-field::placeholder {
    color: var(--ink-2);
  }

  .text-field[data-field='code']::placeholder {
    letter-spacing: 0;
    text-transform: none;
  }

  .text-field:focus {
    outline: none;
    border-color: var(--accent);
    background: var(--field-focus-fill, var(--surface));
  }
</style>
