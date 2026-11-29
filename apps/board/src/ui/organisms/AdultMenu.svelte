<script lang="ts">
  import Text from '../atoms/Text.svelte';
  import type { Snippet } from 'svelte';
  import type { Action } from 'svelte/action';
  import SegmentedControl from '../molecules/SegmentedControl.svelte';

  interface Props {
    section: string;
    phone?: boolean;
    expiresAt: number | null;
    pending: number;
    slide?: Action<HTMLDivElement, unknown>;
    onselect: (section: string) => void;
    children: Snippet;
  }

  let { section, phone = false, expiresAt, pending, slide, onselect, children }: Props = $props();
  const sections = [
    { value: 'review', label: 'Review' },
    { value: 'settings', label: 'Settings' },
    { value: 'releases', label: 'Release notes' },
  ];
  const label = $derived(sections.find((option) => option.value === section)?.label ?? 'Review');

  let now = $state(Date.now());
  const locksIn = $derived(
    expiresAt === null ? null : Math.max(1, Math.ceil((expiresAt - now) / 60_000)),
  );
  $effect(() => {
    const tick = setInterval(() => (now = Date.now()), 15_000);
    return () => clearInterval(tick);
  });
</script>

<div class="app-adult-menu" data-phone={phone}>
  {#if phone}
    {#if section !== 'settings'}<Text element="h1" variant="phone-headline">{label}</Text>{/if}
  {:else}
    <div class="head-row">
      <SegmentedControl
        label="Adult menu"
        value={section}
        options={sections.map((option) => ({
          ...option,
          count: option.value === 'review' ? pending : undefined,
        }))}
        {slide}
        {onselect}
      />
      {#if locksIn}<Text element="span" variant="meta">Locks in {locksIn} min</Text>{/if}
    </div>
  {/if}
  {@render children()}
</div>

<style>
  .app-adult-menu {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: var(--gap);
  }

  .app-adult-menu[data-phone='true'] {
    flex: none;
  }

  .head-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
</style>
