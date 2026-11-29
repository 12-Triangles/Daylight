<script lang="ts">
  import type { HTMLTextareaAttributes } from 'svelte/elements';

  interface Props extends HTMLTextareaAttributes {
    value?: string;
  }

  let { value = $bindable(), class: cls, ...rest }: Props = $props();
</script>

<textarea {...rest} class={['text-area', cls]} bind:value></textarea>

<style>
  .text-area {
    flex: 1;
    min-width: 0;
    resize: none;
    border-radius: var(--r-card);
    border: var(--field-board-ring) solid var(--hairline);
    background: var(--ground);
    padding: var(--s-2) var(--s-4);
    font: inherit;
    font-size: var(--t-m);
    font-weight: 700;
    color: var(--ink);
  }

  .text-area::placeholder {
    color: var(--ink-2);
  }

  .text-area:focus {
    outline: none;
    border-color: var(--accent);
    background: var(--surface);
  }
</style>
