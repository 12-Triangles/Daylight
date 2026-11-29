<script lang="ts">
  import type { IconNode } from 'lucide';
  import Icon from '../atoms/Icon.svelte';

  interface Props {
    text?: string | null;
    icon?: IconNode;
    full?: boolean;
  }

  let { text, icon, full = false }: Props = $props();
</script>

<p class="err" data-full={full} role="alert">
  {#if text}
    {#if icon}<Icon {icon} />{/if}{text}
  {/if}
</p>

<style>
  .err {
    font-size: var(--t-s);
    font-weight: 800;
    color: var(--ink);
    display: flex;
    align-items: center;
    gap: var(--gap-col);
    min-height: var(--s-5);
    --icon-size: var(--t-m);
    --icon-ink: var(--ink-2);
  }

  .err[data-full='true'] {
    width: 100%;
  }
</style>
