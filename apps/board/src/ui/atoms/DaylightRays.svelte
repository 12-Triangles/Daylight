<script lang="ts">
  import mark from '../../../../../brand/daylight/over-the-hill/masters/mark-reversed.svg?raw';

  /** `countdownMs`: the rays light one by one over this long, the first at once and
   *  all five lit for its last fifth (5 s: one a second). Remount (a `{#key}`) to start again. Without it, every ray is lit. */
  let { countdownMs }: { countdownMs?: number } = $props();
  // Each inline copy needs its own clip path.
  const clipId = $props.id();
  const artwork = mark.replaceAll('sky01', clipId);
</script>

<!-- The SVG is a build-time import of the approved reversed mark; decorative here. -->
<span
  class="rays"
  class:countdown={!!countdownMs}
  style:--ray-step={countdownMs ? `${countdownMs / 5}ms` : null}
  aria-hidden="true"
>
  <!-- eslint-disable-next-line svelte/no-at-html-tags -->
  {@html artwork}
</span>

<style>
  .rays,
  .rays :global(svg) {
    display: block;
    width: var(--saver-mark);
    height: var(--saver-mark);
    flex: none;
  }
  /* Five rays, clockwise from the horizon, then the sun. Each waits dim in its animation's
     delay (backwards fill) and lights when a 1ms run ends, so Blink wakes once per ray rather
     than every frame; under OS reduced motion every ray is simply lit (Settings' Reduce motion leaves the saver be). */
  .countdown :global(g > path:nth-child(-n + 5)) {
    animation: ray-wait 1ms linear backwards;
  }
  .countdown :global(g > path:nth-child(1)) {
    animation: none;
  }
  .countdown :global(g > path:nth-child(2)) {
    animation-delay: var(--ray-step);
  }
  .countdown :global(g > path:nth-child(3)) {
    animation-delay: calc(var(--ray-step) * 2);
  }
  .countdown :global(g > path:nth-child(4)) {
    animation-delay: calc(var(--ray-step) * 3);
  }
  .countdown :global(g > path:nth-child(5)) {
    animation-delay: calc(var(--ray-step) * 4);
  }
  @keyframes ray-wait {
    from,
    to {
      opacity: var(--saver-ray-dim);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .countdown :global(g > path) {
      animation: none;
    }
  }
</style>
