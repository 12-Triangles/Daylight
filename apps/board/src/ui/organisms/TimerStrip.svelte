<script module lang="ts">
  export interface TimerDisplay {
    id: string;
    name: string;
    time: string;
    ringing: boolean;
    paused: boolean;
  }
</script>

<script lang="ts">
  import type { Action } from 'svelte/action';
  import TimerCard, { type TimerTransition } from '../molecules/TimerCard.svelte';

  interface Props {
    cards: readonly TimerDisplay[];
    shift?: Action<HTMLElement>;
    motion?: TimerTransition;
    onplaypause: (id: string, paused: boolean) => void;
    onremove: (id: string) => void;
  }

  let { cards, shift = () => {}, motion, onplaypause, onremove }: Props = $props();
</script>

<!-- Always present so the last card finishes its exit before the layout closes the gap. -->
<section class="timers" aria-label="Timers" use:shift>
  {#each cards as card (card.id)}
    <TimerCard
      name={card.name}
      time={card.time}
      ringing={card.ringing}
      paused={card.paused}
      {motion}
      onplaypause={() => onplaypause(card.id, card.paused)}
      onremove={() => onremove(card.id)}
    />
  {/each}
</section>

<style>
  .timers {
    flex: none;
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr)); /* equal thirds: a card never moves */
    gap: var(--gap);
    padding: var(--gap) var(--gutter) 0;
  }

  .timers:empty {
    display: none;
  }
</style>
