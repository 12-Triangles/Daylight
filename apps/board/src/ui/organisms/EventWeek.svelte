<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { Chip, Day } from '../../app/home-logic';
  import DayCard from './DayCard.svelte';

  interface Props {
    days: readonly Day[];
    label: string;
    layout?: 'rolling' | 'rows';
    event: Snippet<[Chip]>;
    extra?: Snippet;
  }

  let { days, label, layout = 'rolling', event, extra }: Props = $props();
</script>

<section class={layout === 'rolling' ? 'week' : 'rows'} aria-label={label}>
  {#each days as day (day.date)}
    <DayCard weekday={day.dow} date={day.num} today={day.today} empty={!day.chips.length}>
      {#each day.chips as chip (chip.id)}
        {@render event(chip)}
      {/each}
    </DayCard>
  {/each}
  {@render extra?.()}
</section>

<style>
  .week,
  .rows {
    display: grid;
    gap: var(--gap-col);
  }

  .week {
    grid-template-columns: repeat(7, minmax(0, 1fr));
    height: var(--rolling-week-height);
    flex: none;
  }

  .rows {
    flex: 1;
    min-height: 0;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    grid-template-rows: repeat(2, minmax(0, 1fr));
  }
</style>
