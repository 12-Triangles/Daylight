<script lang="ts">
  import type { HTMLAttributes } from 'svelte/elements';

  interface Props extends HTMLAttributes<HTMLHeadingElement> {
    id: string;
  }
  let { class: cls, children, ...rest }: Props = $props();
</script>

<h1 class={['sheet-title', cls]} {...rest}>{@render children?.()}</h1>

<style>
  .sheet-title {
    font-size: var(--t-xl);
    font-weight: 800;
  }
</style>
