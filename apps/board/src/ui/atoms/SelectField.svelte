<script lang="ts">
  import { ChevronDown } from 'lucide';
  import type { HTMLSelectAttributes } from 'svelte/elements';
  import Icon from './Icon.svelte';

  interface Props extends HTMLSelectAttributes {
    value: string;
  }

  let { value, children, ...rest }: Props = $props();
</script>

<span class="picker">
  <select {...rest} {value}>{@render children?.()}</select>
  <Icon icon={ChevronDown} />
</span>

<style>
  .picker {
    position: relative;
    flex: 1;
    min-width: 0;
    display: flex;
  }

  select {
    appearance: none;
    flex: 1;
    min-width: 0;
    height: var(--field-board-height);
    border-radius: var(--r-pill);
    border: var(--field-board-ring) solid var(--hairline);
    background: var(--ground);
    padding: 0 calc(var(--s-4) + var(--s-6)) 0 var(--s-4);
    font: inherit;
    font-size: var(--t-m);
    font-weight: 700;
    color: var(--ink);
  }

  /* The native picker uses Icon for the non-interactive chevron. */
  .picker :global(.icon) {
    position: absolute;
    right: var(--s-4);
    top: 50%;
    transform: translateY(-50%);
    pointer-events: none;
    font-size: var(--t-m);
    color: var(--ink-2);
  }

  select:focus {
    outline: none;
    border-color: var(--accent);
    background: var(--surface);
  }
</style>
