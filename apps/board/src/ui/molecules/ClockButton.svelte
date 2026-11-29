<script lang="ts">
  interface Props {
    clock: string;
    date: string;
    showDate?: boolean;
    onclick?: () => void;
  }

  let { clock, date, showDate = true, onclick }: Props = $props();
</script>

<button class="clock" type="button" aria-label="{clock}, {date}. Timers" {onclick}
  ><span class="clock-time">{clock}</span>
  <!-- The space keeps the time and the date apart in the accessible name. -->
  {#if showDate}<span class="clock-date">{date}</span>{/if}</button
>

<style>
  .clock {
    display: inline-flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    height: var(--btn-height);
    padding: 0 var(--s-1);
    border-radius: var(--r-pill);
    background: var(--ground);
    line-height: 1;
  }

  .clock-time {
    font-size: var(--t-l);
    font-weight: 800;
  }

  .clock-date {
    white-space: nowrap;
    padding: 0 var(--s-1);
    color: var(--ink-2);
    font-size: var(--t-xs);
    font-weight: 700;
  }
</style>
