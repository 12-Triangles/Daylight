<script lang="ts">
  import Text from '../atoms/Text.svelte';
  import { CircleAlert, Sparkles, Star, type IconNode } from 'lucide';
  import type { KidColumn, KidRow } from '../../app/chores-logic';
  import Icon from '../atoms/Icon.svelte';
  import ChoreIcon from '../atoms/ChoreIcon.svelte';
  import ChoreMessage from '../molecules/ChoreMessage.svelte';
  import ChecklistRow from '../molecules/ChecklistRow.svelte';
  import StarCount from '../molecules/StarCount.svelte';

  interface Props {
    column: Omit<KidColumn, 'memberId' | 'name'>;
    color: string;
    layout?: 'column' | 'compact' | 'kid';
    bursting?: boolean;
    justDone: ReadonlySet<string>;
    iconFor: (name: string) => IconNode;
    notice: (item: KidRow) => { text: string; failed?: boolean } | undefined;
    ontoggle: (row: KidRow) => void;
  }

  let {
    column,
    color,
    layout = 'column',
    bursting = false,
    justDone,
    iconFor,
    notice,
    ontoggle,
  }: Props = $props();
  const burstStars = [0, 1, 2, 3, 4, 5];
  const heading = $derived(layout === 'kid' ? 'h2' : 'h3');
  const density = $derived(layout === 'column' ? 'chore' : layout);
</script>

{#snippet renderRow(row: KidRow)}
  {@const status = notice(row)}
  <ChecklistRow
    title={row.title}
    checked={row.done}
    justChecked={justDone.has(row.key)}
    {color}
    checkSide="end"
    {density}
    ontoggle={() => ontoggle(row)}
  >
    {#snippet before()}
      {#if layout !== 'compact'}<ChoreIcon
          {color}
          icon={iconFor(row.icon)}
          kid={layout === 'kid'}
        />{/if}
    {/snippet}
    {#snippet details()}
      {#if status}
        <Text element="span" variant={layout === 'kid' ? 'kid-status' : 'status'}
          >{#if status.failed}<Icon icon={CircleAlert} />{/if}{status.text}</Text
        >
      {/if}
      {#if layout === 'compact' && row.stars}
        <StarCount value={row.stars} variant="compact-row" />
      {/if}
    {/snippet}
    {#snippet after()}
      {#if layout !== 'compact' && row.stars}
        <StarCount value={row.stars} variant={layout === 'kid' ? 'kid-row' : 'row'} />
      {/if}
    {/snippet}
  </ChecklistRow>
{/snippet}

{#if column.allDone}
  <div class="all-done tint-{color}" data-layout={layout} role="status">
    <span class="burst-wrap" aria-hidden="true">
      <Icon icon={Sparkles} />
      {#if bursting}
        {#each burstStars as star (star)}
          <Icon icon={Star} class="burst" style="--burst-fill: var(--{color})" />
        {/each}
      {/if}
    </span>
    {column.later ? 'All done for now' : 'All done for today'}
  </div>
{/if}
<div class="kid-body scroll" data-layout={layout}>
  {#if column.empty}
    <ChoreMessage {color}>Nothing today</ChoreMessage>
  {/if}
  {#each column.summaries as summary (summary.text)}
    <ChoreMessage complete={summary.complete} kid={layout === 'kid'}>{summary.text}</ChoreMessage>
  {/each}
  {#each column.overdue as item (item.key)}
    {@render renderRow(item)}
  {/each}
  {#if column.routine.length}
    <Text element={heading} variant={layout === 'kid' ? 'kid-group' : 'group'}
      >{column.partLabel}</Text
    >
    {#each column.routine as item (item.key)}
      {@render renderRow(item)}
    {/each}
  {/if}
  {#if column.chores.length}
    <Text element={heading} variant={layout === 'kid' ? 'kid-group' : 'group'}>Chores</Text>
    {#each column.chores as item (item.key)}
      {@render renderRow(item)}
    {/each}
  {/if}
</div>

<style>
  .all-done {
    display: flex;
    align-items: center;
    gap: var(--chore-note-gap);
    margin: 0 var(--s-4);
    padding: var(--chore-done-inset) var(--s-3);
    border-radius: var(--r-chip);
    font-size: var(--t-m);
    font-weight: 800;
  }

  .burst-wrap {
    position: relative;
    display: inline-flex;
    font-size: var(--s-5);
  }

  /* "All done" star burst: once, 900ms (under the 1.2s budget), person-colored 40px stars */
  /* Icon renders the SVG in its own scope. These selectors address the six SVG siblings. */
  .burst-wrap :global(.burst) {
    position: absolute;
    left: 0;
    top: 0;
    font-size: var(--s-5);
    fill: var(--burst-fill, var(--family));
    opacity: 0;
    animation: burst var(--chore-burst-duration) var(--chore-burst-ease);
  }

  .burst-wrap :global(.burst:nth-of-type(2)) {
    --bx: 56px;
    --by: -56px;
  }
  .burst-wrap :global(.burst:nth-of-type(3)) {
    --bx: 104px;
    --by: -48px;
  }
  .burst-wrap :global(.burst:nth-of-type(4)) {
    --bx: 56px;
    --by: 56px;
  }
  .burst-wrap :global(.burst:nth-of-type(5)) {
    --bx: -8px;
    --by: -60px;
  }
  .burst-wrap :global(.burst:nth-of-type(6)) {
    --bx: -8px;
    --by: 60px;
  }
  .burst-wrap :global(.burst:nth-of-type(7)) {
    --bx: 104px;
    --by: 48px;
  }

  @keyframes burst {
    0% {
      opacity: 1;
      transform: translate(0, 0) scale(0.6);
    }
    60% {
      opacity: 1;
    }
    100% {
      opacity: 0;
      transform: translate(var(--bx), var(--by)) scale(1);
    }
  }

  .all-done[data-layout='compact'] {
    margin-inline: var(--s-2);
  }

  .kid-body {
    padding: var(--s-1) var(--s-4) var(--s-3);
    flex: 1;
    min-height: 0;
  }

  .kid-body[data-layout='compact'] {
    padding-inline: var(--s-2);
  }

  @media (prefers-reduced-motion: reduce) {
    .burst-wrap :global(.burst) {
      animation: none;
    }
  }
</style>
