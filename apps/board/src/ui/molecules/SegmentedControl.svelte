<script lang="ts" generics="Value extends string | number | boolean">
  import type { Action } from 'svelte/action';

  interface Option {
    value: Value;
    label: string;
    suffix?: string;
    count?: number;
  }

  interface Props {
    options: readonly Option[];
    value: Value | undefined;
    label?: string;
    labelledby?: string;
    field?: boolean;
    align?: 'start';
    disabled?: boolean;
    class?: string;
    onselect: (value: Value) => void;
    slide?: Action<HTMLDivElement, unknown>;
  }

  let {
    options,
    value,
    label,
    labelledby,
    field = false,
    align,
    disabled = false,
    class: cls,
    onselect,
    slide = () => {},
  }: Props = $props();
</script>

<div
  class={['seg', cls]}
  data-field={field}
  data-align={align}
  role="group"
  aria-label={label}
  aria-labelledby={labelledby}
  use:slide={value}
>
  {#each options as option (option.value)}
    <button
      type="button"
      aria-pressed={value === option.value}
      {disabled}
      onclick={() => onselect(option.value)}
    >
      {option.label}{option.count ? ' ' : ''}{#if option.suffix}<span class="sr-only"
          >{option.suffix}</span
        >{/if}{#if option.count}
        <span class="count">{option.count}<span class="sr-only">{' waiting'}</span></span>
      {/if}
    </button>
  {/each}
</div>

<style>
  .seg {
    isolation: isolate;
    display: inline-flex;
    gap: var(--seg-inset);
    padding: var(--seg-inset);
    border-radius: var(--r-pill);
    background: var(--surface);
    box-shadow: var(--shadow-card);
    flex: var(--seg-flex);
    align-self: var(--seg-align);
    max-width: var(--seg-max-width);
    overflow-x: var(--seg-overflow);
  }

  .seg[data-align='start'] {
    align-self: flex-start;
  }

  .seg[data-field='true'] {
    gap: var(--seg-field-gap, var(--seg-inset));
    margin-left: var(--seg-field-margin);
  }

  .seg::-webkit-scrollbar {
    display: none;
  }

  .seg button {
    position: relative;
    height: var(--seg-option-height);
    padding: 0 var(--seg-option-inset);
    border-radius: var(--r-pill);
    font-size: var(--t-s);
    font-weight: 700;
    color: var(--ink-2);
    flex: var(--seg-flex);
    white-space: var(--seg-option-wrap);
  }

  .seg button:disabled {
    opacity: var(--seg-disabled-opacity);
    cursor: var(--seg-disabled-cursor);
  }

  .seg button[aria-pressed='true'] {
    color: var(--on-ink);
  }

  /* Keep the sliding fill under the label of every option. */
  .seg button[aria-pressed='true']::before {
    content: '';
    position: absolute;
    inset: 0;
    z-index: -1;
    border-radius: inherit;
    background: var(--ink);
    transform-origin: left center;
  }

  .seg .count {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: var(--s-5);
    height: var(--s-5);
    margin-left: var(--seg-count-inset);
    padding: 0 var(--seg-count-inset);
    border-radius: var(--r-pill);
    background: var(--ink);
    color: var(--on-ink);
    font-size: var(--t-xs);
    font-weight: 800;
  }

  .seg button[aria-pressed='true'] .count {
    background: var(--on-ink);
    color: var(--ink);
  }
</style>
