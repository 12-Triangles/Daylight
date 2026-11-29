<script lang="ts">
  import type { Snippet } from 'svelte';

  interface Props {
    media: Snippet;
    overlay?: Snippet;
    onwake: () => void;
  }

  let { media, overlay, onwake }: Props = $props();
</script>

<!-- This picture frame is hidden from assistive technology. Tapping it wakes the board. -->
<div class="saver" aria-hidden="true" onclick={onwake}>
  <div class="saver-media">{@render media()}</div>
  {@render overlay?.()}
</div>

<style>
  /* The photos above, the clock's band below (when shown), so text never sits on a photo. */
  .saver {
    position: fixed;
    inset: 0;
    z-index: 3; /* above the PIN sheet's scrim, like the night dim */
    display: flex;
    flex-direction: column;
    background: var(--frame);
  }

  .saver-media {
    position: relative;
    flex: 1;
    min-height: 0;
  }
</style>
