<script lang="ts">
  import type { HTMLAttributes } from 'svelte/elements';

  interface Props extends HTMLAttributes<HTMLSpanElement> {
    filled?: boolean;
  }

  let { filled = false, class: cls, ...rest }: Props = $props();
</script>

<span class={['dot', { on: filled }, cls]} {...rest}></span>

<style>
  .dot {
    width: var(--s-4);
    height: var(--s-4);
    border-radius: 50%;
    border: var(--pin-dot-ring) solid var(--ink-2);
  }

  .dot.on {
    background: var(--ink);
    border-color: var(--ink);
  }
</style>
