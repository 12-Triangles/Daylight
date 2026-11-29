<script lang="ts">
  import type { Snippet } from 'svelte';

  interface Props {
    weekday: string;
    date: string;
    today?: boolean;
    empty?: boolean;
    children?: Snippet;
  }

  let { weekday, date, today = false, empty = false, children }: Props = $props();
</script>

<div class={['day', { today }]}>
  <h2 class="day-head">
    <span class="day-dow">{weekday}</span><span class="day-num">{date}</span>
  </h2>
  <div class="day-list scroll">
    {#if !empty && children}
      {@render children()}
    {:else}
      <p class="empty-day">Nothing planned</p>
    {/if}
  </div>
</div>

<style>
  .day {
    background: var(--surface);
    border-radius: var(--r-card);
    box-shadow: var(--shadow-card);
    padding: var(--day-padding-block) var(--day-padding-inline);
    display: flex;
    flex-direction: column;
    min-height: 0;
  }

  .day-head {
    text-align: center;
    padding-bottom: var(--day-header-space);
    margin-bottom: var(--day-header-space);
    border-bottom: var(--checklist-divider) solid var(--hairline);
  }

  .day-dow {
    display: block;
    font-size: var(--t-xs);
    font-weight: 700;
    color: var(--ink-2);
  }

  .day-num {
    display: block;
    font-size: var(--t-l);
    font-weight: 800;
    line-height: 1.1;
  }

  .day.today .day-head {
    border-bottom: var(--today-underline) solid var(--accent);
    padding-bottom: var(--day-padding-inline);
  }

  .day.today .day-dow,
  .day.today .day-num {
    color: var(--accent);
  }

  .day-list {
    display: flex;
    flex-direction: column;
    gap: var(--gap-col);
    flex: 1;
    min-height: 0;
  }

  .empty-day {
    font-size: var(--t-xs);
    color: var(--ink-2);
    text-align: center;
    padding-top: var(--s-2);
  }
</style>
