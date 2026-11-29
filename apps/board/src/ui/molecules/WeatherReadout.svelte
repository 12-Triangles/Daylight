<script module lang="ts">
  import type { IconNode } from 'lucide';

  export interface WeatherDisplay {
    icon: IconNode;
    label?: string;
    value: string;
  }
</script>

<script lang="ts">
  import Icon from '../atoms/Icon.svelte';

  interface Props {
    weather: WeatherDisplay;
    variant?: 'board' | 'phone' | 'saver';
  }

  let { weather, variant = 'board' }: Props = $props();
</script>

<span
  class={variant === 'phone' ? 'p-top-weather' : variant === 'saver' ? 'saver-weather' : 'weather'}
  ><Icon icon={weather.icon} />{#if variant !== 'saver' && weather.label !== undefined}<span
      class="sr-only">{weather.label},{' '}</span
    >{/if}{weather.value}</span
>

<style>
  .weather,
  .p-top-weather {
    display: inline-flex;
    align-items: center;
    gap: var(--weather-gap);
    font-size: var(--t-l);
    font-weight: 700;
    --icon-size: var(--p-hit);
    --icon-ink: var(--ink-2);
  }

  .p-top-weather {
    gap: var(--seg-inset);
    font-size: var(--p-s);
    font-weight: 800;
    font-variant-numeric: tabular-nums;
    --icon-size: var(--p-l);
  }
  .saver-weather {
    display: inline-flex;
    align-items: center;
    gap: var(--weather-gap);
  }
</style>
