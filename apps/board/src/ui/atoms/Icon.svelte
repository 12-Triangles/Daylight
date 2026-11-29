<script lang="ts">
  // One inline-SVG renderer for Lucide icon data (DESIGN.md: 24-unit grid, 2px stroke).
  import type { IconNode } from 'lucide';
  import type { SVGAttributes } from 'svelte/elements';

  interface Props extends SVGAttributes<SVGSVGElement> {
    icon: IconNode;
  }

  let { icon, class: cls, ...rest }: Props = $props();
</script>

<svg
  xmlns="http://www.w3.org/2000/svg"
  class={['icon', cls]}
  width="24"
  height="24"
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="2"
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
  {...rest}
>
  {#each icon as [tag, attrs], i (i)}
    <svelte:element this={tag} xmlns="http://www.w3.org/2000/svg" {...attrs} />
  {/each}
</svg>

<style>
  /* Callers size the glyph with font-size and can set dimensions in their own layout. */
  :where(.icon) {
    font-size: var(--icon-size, inherit);
    color: var(--icon-ink, inherit);
    width: 1em;
    height: 1em;
    flex: none;
  }
</style>
