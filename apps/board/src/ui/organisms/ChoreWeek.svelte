<script lang="ts">
  import { Check } from 'lucide';
  import type { WeekCell } from '../../app/chores-logic';
  import Avatar from '../atoms/Avatar.svelte';
  import Card from '../atoms/Card.svelte';
  import Icon from '../atoms/Icon.svelte';
  import Text from '../atoms/Text.svelte';
  import CardHeader from '../molecules/CardHeader.svelte';

  interface Props {
    days: readonly { date: string; label: string; today: boolean }[];
    people: readonly { id: string; name: string; color: string; week: WeekCell[] }[];
  }

  let { days, people }: Props = $props();

  function cellClass(kind: string, color: string): string {
    return kind === 'full' ? `bg-${color}` : kind === 'partial' ? `tint-${color}` : 'future';
  }
</script>

<Card element="section" class="week-card" aria-labelledby="week-title">
  <CardHeader spaced>
    <Text element="h2" variant="card-title" id="week-title">This week</Text>
    <Text element="span" variant="meta">Done of assigned</Text>
  </CardHeader>
  <div class="wk" role="table" aria-labelledby="week-title">
    <div class="wk-row" role="row">
      <span role="columnheader"><span class="sr-only">Person</span></span>
      {#each days as d (d.date)}
        <span class={['wk-h', { today: d.today }]} role="columnheader">{d.label}</span>
      {/each}
    </div>
    {#each people as k (k.id)}
      <div class="wk-row" role="row">
        <span class="wk-name" role="rowheader"
          ><Avatar color={k.color} initial={k.name.charAt(0)} />{k.name}</span
        >
        {#each k.week as c (c.date)}
          <span role="cell" class={['cell', cellClass(c.kind, k.color), { today: c.today }]}>
            {#if c.kind === 'full'}
              <Icon icon={Check} stroke-width={3} /><span class="sr-only"
                >All {c.assigned} done</span
              >
            {:else if c.kind === 'partial'}
              {c.done}/{c.assigned}
            {:else}
              <span aria-hidden="true">—</span><span class="sr-only">Nothing</span>
            {/if}
          </span>
        {/each}
      </div>
    {/each}
  </div>
</Card>

<style>
  /* Card renders the week’s surface in its own scope. */
  :global(.card.week-card) {
    flex: none;
  }

  .wk {
    display: flex;
    flex-direction: column;
    gap: var(--gap-col);
    font-size: var(--t-xs);
  }

  .wk-row {
    display: grid;
    grid-template-columns: var(--chore-week-person-width) repeat(7, minmax(0, 1fr));
    gap: var(--gap-col);
    align-items: center;
  }

  .wk-h {
    font-size: var(--t-xs);
    font-weight: 700;
    color: var(--ink-2);
    text-align: center;
  }

  .wk-h.today {
    color: var(--accent);
  }

  .wk-name {
    display: flex;
    align-items: center;
    gap: var(--chore-note-gap);
    font-size: var(--t-m);
    font-weight: 800;
  }

  .cell {
    --icon-size: var(--chore-week-check-size);
    height: var(--chore-week-cell-height);
    border-radius: var(--r-chip);
    display: flex;
    align-items: center;
    justify-content: center;
    gap: var(--seg-inset);
    font-size: var(--t-xs);
    font-weight: 800;
  }

  .cell.future {
    background: var(--ground);
    color: var(--ink-2);
  }

  .cell.today {
    box-shadow: inset 0 0 0 var(--text-group-bottom) var(--accent);
  }
</style>
