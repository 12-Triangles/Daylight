<script module lang="ts">
  import type { Placed } from '../../app/calendar-logic';
  import type { Chip } from '../../app/home-logic';

  export interface GridCol {
    key: string;
    date: string;
    dow: string;
    num: string;
    /** Person column header (Day view split by person). */
    person: { name: string; color: string } | null;
    today: boolean;
    weekend: boolean;
    allDay: Chip[];
    placed: Placed[];
    now: number | null;
  }
</script>

<script lang="ts">
  import Card from '../atoms/Card.svelte';
  import type { Snippet } from 'svelte';
  import { GRID_PX, HOUR_PX, hourLabels } from '../../app/calendar-logic';
  import Avatar from '../atoms/Avatar.svelte';
  import EventChip from '../molecules/EventChip.svelte';

  interface Props {
    title: string;
    columns: readonly GridCol[];
    week: boolean;
    nowText: string;
    pending: (id: string) => boolean;
    onadd: (date: string, start: string) => void;
    onopen: (id: string) => void;
    allDay: Snippet<[Chip]>;
  }

  let { title, columns, week, nowText, pending, onadd, onopen, allDay }: Props = $props();
  const tracks = $derived(`var(--calendar-time-gutter) repeat(${columns.length}, minmax(0, 1fr))`);
  const HOURS = hourLabels();

  /** Empty hour buttons behind each grid column (6 AM … 9 PM): tap to add at that hour. */
  const SLOTS = Array.from({ length: 16 }, (_, i) => {
    const h = 6 + i;
    return {
      hm: `${String(h).padStart(2, '0')}:00`,
      label: h === 12 ? 'noon' : h < 12 ? `${h} AM` : `${h - 12} PM`,
    };
  });
</script>

<Card element="section" class="grid-card" aria-label={title} style="--calendar-hour: {HOUR_PX}px">
  <div class="g-row g-head" style:grid-template-columns={tracks}>
    <div></div>
    {#each columns as c (c.key)}
      <div class={{ weekend: c.weekend && !c.person, today: c.today && !c.person }}>
        {#if c.person}
          <span class="g-person"
            ><Avatar color={c.person.color} initial={c.person.name.charAt(0)} />{c.person
              .name}</span
          >
        {:else}
          <span class="dow">{c.dow}</span><span class="num">{c.num}</span>
        {/if}
      </div>
    {/each}
  </div>
  <div class="g-row g-allday" style:grid-template-columns={tracks}>
    <div class="label">All day</div>
    {#each columns as c (c.key)}
      <div class={{ weekend: c.weekend && week }}>
        {#each c.allDay as e (e.id)}
          {@render allDay(e)}
        {/each}
      </div>
    {/each}
  </div>
  <div class="g-body scroll">
    <div class="g-inner" style:height="{GRID_PX}px">
      <div class="hours" aria-hidden="true">
        {#each HOURS as h (h.label)}
          <span style:top="{h.top}px">{h.label}</span>
        {/each}
      </div>
      <div class="cols" style:grid-template-columns="repeat({columns.length}, minmax(0, 1fr))">
        {#each columns as c, n (c.key)}
          <div class={['col', { weekend: c.weekend && week }]}>
            <div class="lines"></div>
            {#each SLOTS as slot, i (slot.hm)}
              <button
                type="button"
                class="slot"
                style:top="{i * HOUR_PX}px"
                aria-label="Add event {c.dow} {c.num} at {slot.label}"
                onclick={() => onadd(c.date, slot.hm)}
              ></button>
            {/each}
            {#each c.placed as p (p.chip.id)}
              <EventChip
                mode="grid"
                title={p.chip.title}
                time={p.chip.time}
                color={p.chip.color}
                past={p.chip.past}
                pending={pending(p.chip.id)}
                split={p.lanes > 1}
                short={p.height < 90}
                hideTime={p.height < 90 && (week || p.lanes > 1)}
                onopen={() => onopen(p.chip.id)}
                style="top: {p.top}px; height: {p.height}px; left: calc({(p.lane * 100) /
                  p.lanes}% + var(--calendar-chip-inset)); width: calc({100 /
                  p.lanes}% - 2 * var(--calendar-chip-inset))"
              />
            {/each}
            {#if c.now !== null}
              <div
                class={['now', { cont: n > 0 }]}
                style:top="{c.now}px"
                role="img"
                aria-label="Now, {nowText}"
              ></div>
            {/if}
          </div>
        {/each}
      </div>
    </div>
  </div>
</Card>

<style>
  /* The layout belongs to this section, and Card renders its surface in its own scope. */
  /* time grid (Week, Day): 88px hour gutter, 6:00–22:00 at 120px per hour */
  :global(.card.grid-card) {
    padding: 0;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    flex: 1;
  }

  .g-row {
    display: grid;
  }

  .g-head {
    border-bottom: var(--calendar-line) solid var(--hairline);
  }

  .g-head > div {
    text-align: center;
    padding: var(--text-group-top) 0 var(--s-2);
  }

  .g-head .dow {
    display: block;
    font-size: var(--t-xs);
    font-weight: 700;
    color: var(--ink-2);
  }

  .g-head .num {
    display: block;
    font-size: var(--t-l);
    font-weight: 800;
    line-height: 1.1;
  }

  .g-head .today .dow,
  .g-head .today .num {
    color: var(--accent);
  }

  .g-head .today {
    box-shadow: inset 0 calc(-1 * var(--today-underline)) 0 var(--accent);
  }

  .g-person {
    display: inline-flex;
    align-items: center;
    gap: var(--gap-col);
    font-size: var(--t-s);
    font-weight: 800;
  }

  .g-allday {
    border-bottom: var(--calendar-line) solid var(--hairline);
    min-height: var(--calendar-allday-height);
  }

  .g-allday > div {
    padding: var(--schedule-weather-gap) var(--calendar-chip-inset);
    display: flex;
    flex-direction: column;
    gap: var(--calendar-chip-inset);
  }

  .g-allday .label {
    font-size: var(--t-xs);
    color: var(--ink-2);
    white-space: nowrap;
    padding: var(--calendar-allday-label-top) 0 0 var(--gap-col);
  }

  .g-body {
    flex: 1;
    min-height: 0;
  }

  .g-inner {
    position: relative;
  }

  .weekend {
    background: var(--ground);
  }

  .cols {
    position: absolute;
    inset: 0 0 0 var(--calendar-time-gutter);
    display: grid;
  }

  .col {
    position: relative;
    border-left: var(--calendar-line) solid var(--hairline);
  }

  .lines {
    position: absolute;
    inset: 0;
    background-image: linear-gradient(
      to bottom,
      var(--hairline) var(--calendar-line),
      transparent var(--calendar-line)
    );
    background-size: 100% var(--calendar-hour);
  }

  .hours {
    position: absolute;
    left: 0;
    top: 0;
    width: var(--calendar-time-gutter);
  }

  .hours span {
    position: absolute;
    right: var(--calendar-hour-label-inset);
    font-size: var(--t-xs);
    font-weight: 700;
    color: var(--ink-2);
    transform: translateY(-50%);
    white-space: nowrap;
  }

  .now {
    position: absolute;
    left: calc(-1 * var(--calendar-chip-inset));
    right: 0;
    height: var(--calendar-now-line);
    background: var(--accent);
    z-index: 2;
  }

  .now.cont::before {
    display: none; /* one dot at the left edge when the line spans person columns */
  }

  .now::before {
    content: '';
    position: absolute;
    left: calc(-1 * var(--calendar-line));
    top: calc(-1 * var(--calendar-chip-inset));
    width: var(--s-2);
    height: var(--s-2);
    border-radius: 50%;
    background: var(--accent);
  }

  /* An empty hour behind its column is the add-event target for that time. */
  .slot {
    position: absolute;
    left: 0;
    right: 0;
    height: var(--calendar-hour);
  }
</style>
