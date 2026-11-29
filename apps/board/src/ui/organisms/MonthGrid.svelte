<script lang="ts">
  import Card from '../atoms/Card.svelte';
  import type { Chip } from '../../app/home-logic';
  import EventChip from '../molecules/EventChip.svelte';

  interface MonthDay {
    date: string;
    wd: string;
    num: string;
    today: boolean;
    weekend: boolean;
    inMonth: boolean;
    label: string;
    chips: Chip[];
    more: number;
  }

  interface Props {
    title: string;
    days: readonly MonthDay[];
    onopen: (date: string) => void;
  }

  let { title, days, onopen }: Props = $props();
</script>

<Card element="section" class="month" aria-label={title}>
  <div class="m-head" aria-hidden="true">
    {#each days.slice(0, 7) as d (d.date)}
      <span class={{ weekend: d.weekend }}>{d.wd}</span>
    {/each}
  </div>
  <div class="m-grid" style:grid-template-rows="repeat({days.length / 7}, minmax(0, 1fr))">
    {#each days as d (d.date)}
      <button
        type="button"
        class={['m-cell', { weekend: d.weekend, out: !d.inMonth, today: d.today }]}
        onclick={() => onopen(d.date)}
      >
        <span class="m-num"><span class="sr-only">{d.label}{' '}</span>{d.num}</span>
        {#each d.chips as c (c.id)}
          <EventChip mode="month" title={c.title} time={c.time} color={c.color} past={c.past} />
        {/each}
        {#if d.more}
          <span class="m-more">+{d.more} more</span>
        {/if}
      </button>
    {/each}
  </div>
</Card>

<style>
  /* The layout belongs to this section, and Card renders its surface in its own scope. */
  /* month: white cells on ground gutters; weekends shaded ground */
  :global(.card.month) {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: var(--gap-col);
    background: none;
    box-shadow: none;
    padding: 0;
  }

  .m-head {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    gap: var(--gap-col);
    text-align: center;
    font-size: var(--t-xs);
    font-weight: 700;
    color: var(--ink-2);
  }

  .m-grid {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    gap: var(--gap-col);
  }

  .m-cell {
    min-height: 0;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: var(--calendar-chip-inset);
    padding: var(--gap-col) var(--s-1);
    border-radius: var(--r-chip);
    background: var(--surface);
    box-shadow: var(--shadow-card);
    text-align: left;
  }

  .m-head .weekend,
  .m-cell.weekend {
    background: var(--ground);
  }

  .m-num {
    align-self: flex-start;
    padding: 0 var(--text-group-bottom) var(--text-group-bottom);
    font-size: var(--t-s);
    font-weight: 800;
    line-height: 1.1;
  }

  .m-cell.out .m-num {
    color: var(--ink-2);
    font-weight: 700;
  }

  .m-cell.today .m-num {
    color: var(--accent);
    box-shadow: inset 0 calc(-1 * var(--today-underline)) 0 var(--accent);
  }

  .m-more {
    padding: 0 var(--text-group-bottom);
    font-size: var(--t-xs);
    font-weight: 800;
    color: var(--ink-2);
  }
</style>
