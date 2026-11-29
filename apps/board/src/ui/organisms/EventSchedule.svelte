<script lang="ts">
  import Card from '../atoms/Card.svelte';
  import type { IconNode } from 'lucide';
  import type { Snippet } from 'svelte';
  import type { Chip } from '../../app/home-logic';
  import Icon from '../atoms/Icon.svelte';
  import Text from '../atoms/Text.svelte';

  interface Props {
    title: string;
    groups: readonly { date: string; today: boolean; label: string; chips: Chip[] }[];
    withWeather: boolean;
    phone?: boolean;
    weatherFor: (id: string) => { icon: IconNode; text: string } | undefined;
    event: Snippet<[Chip]>;
  }

  let { title, groups, withWeather, phone = false, weatherFor, event }: Props = $props();
</script>

<Card
  element="section"
  class={['schedule', 'scroll', { 'with-weather': withWeather }]}
  aria-label={title}
  data-phone={phone}
>
  {#each groups as g (g.date)}
    <h2 class={['s-day', { today: g.today }]}>{g.label}</h2>
    {#each g.chips as c (c.id)}
      {@const w = weatherFor(c.id)}
      <div class="s-row">
        <span class="s-time">{c.time}</span>
        {@render event(c)}
        {#if w}
          <span class="s-weather"><Icon icon={w.icon} />{w.text}</span>
        {/if}
      </div>
    {/each}
  {:else}
    <Text element="p" variant="meta">Nothing planned in these two weeks.</Text>
  {/each}
</Card>

<style>
  /* The layout belongs to this section, and Card renders its surface in its own scope. */
  /* schedule: next 14 days as an agenda grouped by day */
  :global(.card.schedule) {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: var(--gap-col);
  }

  .s-day {
    font-size: var(--t-l);
    font-weight: 800;
    line-height: 1.1;
    padding-top: var(--s-3);
  }

  .s-day:first-child {
    padding-top: 0;
  }

  .s-day.today {
    color: var(--accent);
  }

  .s-row {
    display: grid;
    grid-template-columns: var(--schedule-time-width) minmax(0, 1fr);
    gap: var(--s-2);
    align-items: center;
  }

  .s-time {
    text-align: right;
    font-size: var(--t-xs);
    font-weight: 700;
    color: var(--ink-2);
  }

  /* event weather (T-22b): a fixed column on every row once any row has weather */
  :global(.card.schedule.with-weather) .s-row {
    grid-template-columns: var(--schedule-time-width) minmax(0, 1fr) var(--schedule-weather-width);
  }

  .s-weather {
    --icon-size: var(--t-m);
    display: inline-flex;
    align-items: center;
    gap: var(--schedule-weather-gap);
    font-size: var(--t-xs);
    font-weight: 700;
    color: var(--ink-2);
    white-space: nowrap;
  }

  /* Phone scrolls the whole screen and puts forecast below the event. */
  :global(.card.schedule[data-phone='true']) {
    flex: none;
  }

  :global(.card.schedule[data-phone='true']) .s-row {
    grid-template-columns: var(--schedule-phone-time-width) minmax(0, 1fr);
    gap: var(--schedule-weather-gap);
  }

  :global(.card.schedule[data-phone='true']) .s-weather {
    grid-column: 2;
  }
</style>
