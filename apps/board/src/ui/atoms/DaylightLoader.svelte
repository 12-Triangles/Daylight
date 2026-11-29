<script lang="ts">
  import mark from '../../../../../brand/daylight/over-the-hill/masters/mark.svg?raw';

  let { label }: { label: string } = $props();
  // Each inline copy needs its own clip path, including when two panels are loading.
  const clipId = $props.id();
  const artwork = mark.replaceAll('sky00', clipId);
</script>

<span class="loader" role="status">
  <!-- The SVG is a build-time import of the approved mark. -->
  <!-- eslint-disable-next-line svelte/no-at-html-tags -->
  <span class="mark" aria-hidden="true">{@html artwork}</span>
  <span class="sr-only">{label}</span>
</span>

<style>
  .loader {
    display: inline-flex;
  }
  .mark,
  .mark :global(svg) {
    display: block;
    width: var(--s-5);
    height: var(--s-5);
    flex: none;
  }
  :global([data-theme='night']) .mark :global(svg > path) {
    fill: var(--daylight-cream);
  }
  /* The master groups five clockwise rays and the stationary sun under one clip. */
  @media (prefers-reduced-motion: no-preference) {
    .mark :global(g > path:nth-child(-n + 5)) {
      animation: daylight-wave 1s linear infinite;
    }
    .mark :global(g > path:nth-child(2)) {
      animation-delay: -800ms;
    }
    .mark :global(g > path:nth-child(3)) {
      animation-delay: -600ms;
    }
    .mark :global(g > path:nth-child(4)) {
      animation-delay: -400ms;
    }
    .mark :global(g > path:nth-child(5)) {
      animation-delay: -200ms;
    }
  }
  @keyframes daylight-wave {
    0%,
    100% {
      fill: #f2b630;
    }
    16% {
      fill: #f3cf94;
    }
    33% {
      fill: #f7dea4;
    }
    50% {
      fill: #f6d39f;
    }
    67% {
      fill: #f5c49d;
    }
    84% {
      fill: #f0b79b;
    }
  }
</style>
