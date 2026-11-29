<script lang="ts">
  import type { Snippet } from 'svelte';

  interface Props {
    mainInert?: boolean;
    header: Snippet;
    view: Snippet;
    navigation: Snippet;
    overlays: Snippet;
  }

  let { mainInert = false, header, view, navigation, overlays }: Props = $props();
</script>

<div class="phone">
  {@render header()}
  <main class="p-main" inert={mainInert}>{@render view()}</main>
  {@render navigation()}
  {@render overlays()}
</div>

<style>
  .phone {
    height: 100vh;
    height: 100dvh; /* mobile toolbars; Chrome 108+ */
    overflow: hidden;
    display: flex;
    flex-direction: column;
  }

  .p-main {
    --screen-flex: none;
    --screen-phone-gap: var(--gap);
    --region-overflow-y: visible;
    --list-panel-flex: none;
    --list-columns: 1;
    --list-checked-max: none;

    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: var(--s-2) var(--s-2) var(--s-3); /* the top bar takes the safe-area inset */
    display: flex;
    flex-direction: column;
    gap: var(--gap);
  }

  /* The route snippet supplies these children. The main region owns the phone scroll. */
  .p-main > :global(*) {
    flex: none;
  }

  .p-main::-webkit-scrollbar {
    display: none;
  }
</style>
