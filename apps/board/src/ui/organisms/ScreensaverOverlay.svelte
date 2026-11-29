<script lang="ts">
  import DaylightRays from '../atoms/DaylightRays.svelte';
  import WeatherReadout, { type WeatherDisplay } from '../molecules/WeatherReadout.svelte';

  interface Props {
    clock: string;
    date: string;
    weather?: WeatherDisplay | null;
    /** Changes each time a photo page shows; the rays then count down `everyMs` to the next.
     *  Unset (the pattern catalog): the rays are simply lit. */
    turn?: number;
    everyMs?: number;
  }

  let { clock, date, weather, turn, everyMs }: Props = $props();
</script>

<div class="saver-time">
  <div class="saver-when">
    <span class="saver-clock">{clock}</span>
    <span class="saver-date"
      >{date}{#if weather}<WeatherReadout {weather} variant="saver" />{/if}</span
    >
  </div>
  {#key turn}<DaylightRays countdownMs={turn === undefined ? undefined : everyMs} />{/key}
</div>

<style>
  /* The caption band under the photos: solid Daylight charcoal, cream type, the sunrise D. */
  .saver-time {
    flex: none;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--s-4);
    padding: 0 var(--gutter) var(--s-6);
    color: var(--on-frame);
  }

  .saver-when {
    display: flex;
    flex-direction: column;
    gap: var(--s-1);
  }

  .saver-clock {
    font-size: var(--t-xxl);
    font-weight: 800;
    line-height: 1;
    font-variant-numeric: tabular-nums;
  }

  .saver-date {
    display: flex;
    align-items: center;
    gap: var(--s-4);
    font-size: var(--t-m);
    font-weight: 700;
    color: var(--on-frame-2);
    --icon-ink: var(--on-frame-2);
  }
</style>
