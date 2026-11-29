<script lang="ts">
  import Card from '../atoms/Card.svelte';
  import Text from '../atoms/Text.svelte';
  import type { Snippet } from 'svelte';

  interface Props {
    layout: 'board' | 'phone';
    headingId?: string;
    heading: Snippet;
    message: Snippet;
    detail: Snippet;
    status?: Snippet;
  }

  let { layout, headingId, heading, message, detail, status }: Props = $props();
</script>

{#snippet content()}
  <Text element="h1" variant={layout === 'board' ? 'headline' : 'phone-headline'} id={headingId}>
    {@render heading()}
  </Text>
  {#if layout === 'board'}
    <p class="gate-body">{@render message()}</p>
    <p class="pair-code">{@render detail()}</p>
  {:else}
    <Text element="p" variant="phone-body">{@render message()}</Text>
    {@render detail()}
  {/if}
  {@render status?.()}
{/snippet}

<main class={layout === 'board' ? 'gate' : 'p-gate'}>
  {#if layout === 'board'}
    <Card element="section" class="gate-card" aria-labelledby={headingId}>
      {@render content()}
    </Card>
  {:else}
    {@render content()}
  {/if}
</main>

<style>
  .gate {
    width: var(--board-width);
    height: calc(100vh / var(--fit, 1));
    transform: scale(var(--fit, 1));
    transform-origin: 0 0;
    user-select: none;
    touch-action: manipulation;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: var(--gutter);
  }

  /* Card owns the surface, and the gate sizes it within its layout. */
  .gate > :global(.gate-card) {
    width: var(--gate-card-width);
    display: flex;
    flex-direction: column;
    gap: var(--s-3);
  }

  .gate-body {
    font-size: var(--t-s);
    color: var(--ink-2);
    line-height: 1.35;
  }

  .pair-code {
    align-self: flex-start;
    padding: var(--s-2) var(--s-4);
    border-radius: var(--r-chip);
    background: var(--ground);
    font-size: var(--t-xl);
    font-weight: 800;
    letter-spacing: var(--pair-code-tracking);
  }

  .p-gate {
    height: 100vh;
    height: 100dvh; /* mobile toolbars; Chrome 108+ */
    padding: calc(var(--s-6) + env(safe-area-inset-top)) var(--s-2) var(--s-2);
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--s-2);
  }
</style>
