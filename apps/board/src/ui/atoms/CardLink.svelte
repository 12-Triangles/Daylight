<script lang="ts">
  import type { HTMLAnchorAttributes } from 'svelte/elements';

  interface Props extends HTMLAnchorAttributes {
    href: string;
  }

  let { href, class: cls, children, ...rest }: Props = $props();
</script>

<a {href} {...rest} class={['p-link', cls]}>{@render children?.()}</a>

<style>
  .p-link {
    font-size: var(--p-xs);
    font-weight: 800;
    color: var(--ink-2);
    min-height: var(--p-hit);
    min-width: var(--p-hit);
    display: inline-flex;
    align-items: center;
    justify-content: flex-end;
  }
</style>
