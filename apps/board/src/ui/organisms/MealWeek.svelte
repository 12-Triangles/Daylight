<script lang="ts">
  import { colorOf, type Member, type Day } from '../../app/home-logic';
  import { SLOT_LABELS, type Meal, type SlotRow } from '../../app/meals-logic';
  import Avatar from '../atoms/Avatar.svelte';
  import Card from '../atoms/Card.svelte';

  interface Props {
    title: string;
    heads: readonly Omit<Day, 'chips'>[];
    rows: readonly SlotRow[];
    people: ReadonlyMap<string, Member>;
    selected?: string;
    whenLabel: (meal: Meal) => string;
    onpick: (meal: Meal) => void;
  }

  let { title, heads, rows, people, selected, whenLabel, onpick }: Props = $props();
</script>

<Card element="section" class="meal-week" aria-label="Meals, {title}">
  <div class="mw-row mw-head" aria-hidden="true">
    <span></span>
    {#each heads as h (h.date)}
      <span class={['mw-day', { today: h.today }]}
        ><span class="dow">{h.dow}</span><span class="num">{h.num}</span></span
      >
    {/each}
  </div>
  {#each rows as r (r.slot)}
    <div class="mw-row">
      <h2 class="mw-slot">{SLOT_LABELS[r.slot]}</h2>
      {#each r.cells as c, i (c.date)}
        {#if c.meal}
          {@const m = c.meal}
          {@const cook = m.cook ? people.get(m.cook) : undefined}
          <button
            type="button"
            class="mw-cell"
            aria-pressed={m.mealId === selected}
            onclick={() => onpick(m)}
          >
            <span class="sr-only">{whenLabel(m)}:</span>
            <span class="mw-name">{c.name}</span>
            {#if cook}
              <span class="mw-cook"
                ><Avatar
                  color={colorOf(cook.color)}
                  initial={cook.name.charAt(0)}
                  size="small"
                />{cook.name}</span
              >
            {/if}
          </button>
        {:else}
          <span class="mw-cell empty"
            ><span class="sr-only">{heads[i]?.dow}: nothing planned</span></span
          >
        {/if}
      {/each}
    </div>
  {/each}
</Card>

<style>
  /* The Card atom renders the week’s surface in its own scope. */
  /* week grid: slot label column + 7 day columns, the Calendar week's header styling */
  :global(.card.meal-week) {
    flex: none;
    height: var(--meal-week-height); /* a fixed share, like Home's week; slot rows split it */
    padding: 0 0 var(--s-2);
    overflow: hidden;
    display: flex;
    flex-direction: column;
  }

  .mw-row:not(.mw-head) {
    flex: 1;
    min-height: var(--meal-week-row-height);
  }

  .mw-row {
    display: grid;
    grid-template-columns: var(--meal-week-slot-width) repeat(7, minmax(0, 1fr));
    gap: 0 var(--gap-col);
    padding: 0 var(--text-group-top);
  }

  .mw-head {
    border-bottom: var(--calendar-line) solid var(--hairline);
    margin-bottom: var(--s-2);
  }

  .mw-day {
    text-align: center;
    padding: var(--text-group-top) 0 var(--s-2);
  }

  .mw-day .dow {
    display: block;
    font-size: var(--t-xs);
    font-weight: 700;
    color: var(--ink-2);
  }

  .mw-day .num {
    display: block;
    font-size: var(--t-l);
    font-weight: 800;
    line-height: 1.1;
  }

  .mw-day.today .dow,
  .mw-day.today .num {
    color: var(--accent);
  }

  .mw-day.today {
    box-shadow: inset 0 calc(-1 * var(--today-underline)) 0 var(--accent);
  }

  .mw-slot {
    align-self: center;
    font-size: var(--t-s);
    font-weight: 800;
  }

  .mw-row + .mw-row {
    margin-top: var(--gap-col);
  }

  /* a meal: ground block with its name; the picked one is filled ink (form + color) */
  .mw-cell {
    --press: var(--press-wide);
    min-height: var(--meal-week-row-height);
    border-radius: var(--r-chip);
    background: var(--ground);
    padding: var(--meal-cell-padding);
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: var(--gap-col);
    text-align: left;
    color: var(--ink);
    font-size: var(--t-s); /* the screen-reader labels inside inherit it (text floor) */
  }

  .mw-cell.empty {
    background: none; /* plain space: nothing to tap */
  }

  .mw-cell[aria-pressed='true'] {
    background: var(--ink);
    color: var(--on-ink);
  }

  .mw-name {
    font-size: var(--t-s);
    font-weight: 800;
    line-height: 1.18;
    overflow-wrap: break-word;
    hyphens: auto;
  }

  .mw-cook {
    display: flex;
    align-items: center;
    gap: var(--schedule-weather-gap);
    font-size: var(--t-xs);
    font-weight: 700;
  }
</style>
