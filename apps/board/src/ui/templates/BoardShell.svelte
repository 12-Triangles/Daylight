<script lang="ts">
  import type { Snippet } from 'svelte';

  interface Props {
    compact?: boolean;
    takeoverActive?: boolean;
    returning?: boolean;
    mainInert?: boolean;
    header: Snippet;
    strip: Snippet;
    takeover: Snippet;
    view: Snippet;
    overlays: Snippet;
  }

  let {
    compact = false,
    takeoverActive = false,
    returning = false,
    mainInert = false,
    header,
    strip,
    takeover,
    view,
    overlays,
  }: Props = $props();
</script>

{#snippet main()}
  <main class="board-main" inert={mainInert}>{@render view()}</main>
{/snippet}

<div class={['board', { 'cooking-on': takeoverActive, cooked: returning }]}>
  {#if compact}
    {@render strip()}
    {@render main()}
  {:else}
    {@render header()}
    {@render strip()}
    {@render takeover()}
    {@render main()}
  {/if}
  {@render overlays()}
</div>

<style>
  /* ---------- board frame (1440×2560 portrait) ----------
     Laid out 1440px wide and scaled to the panel's real viewport (864×1536 on the 1080p
     panel); --fit is innerWidth / 1440, set by the app shell. */
  .board {
    width: var(--board-width);
    height: calc(100vh / var(--fit, 1));
    transform: scale(var(--fit, 1));
    transform-origin: 0 0;
    /* kiosk: a long press must not select text, a double tap must not zoom */
    user-select: none;
    touch-action: manipulation;
    --field-select: text;
  }

  .board {
    overflow: hidden;
    display: flex;
    flex-direction: column;
  }

  .board-main {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: var(--gap);
    padding: var(--gap) var(--gutter) var(--hit); /* 64px footer strip */
  }

  /* ---------- Cooking view (T-48, DESIGN.md Cooking view) ----------
     The header is supplied as a snippet and shares the main region's visibility. */
  .board.cooking-on > :global(.topbar),
  .board.cooking-on > .board-main {
    display: none;
  }

  /* T-54: once the Cooking view's exit ends, the top bar and screen fade back in (moderate)
     instead of popping. Project the return animation onto the supplied header as well. */
  .board.cooked:not(.cooking-on) > :global(.topbar),
  .board.cooked:not(.cooking-on) > .board-main {
    animation: fade-in var(--m-moderate) var(--ease-enter);
  }

  @keyframes fade-in {
    from {
      opacity: 0;
    }
  }
</style>
