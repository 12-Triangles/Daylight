<script module lang="ts">
  import type { TransitionConfig } from 'svelte/transition';

  export type TimerTransition = (
    node: Element,
    parameter: unknown,
    options: { direction: 'in' | 'out' | 'both' },
  ) => TransitionConfig;
</script>

<script lang="ts">
  import { Pause, Play, X } from 'lucide';
  import Button from '../atoms/Button.svelte';
  import Icon from '../atoms/Icon.svelte';

  interface Props {
    name: string;
    time: string;
    ringing?: boolean;
    paused?: boolean;
    onplaypause: () => void;
    onremove: () => void;
    motion?: TimerTransition;
  }

  let {
    name,
    time,
    ringing = false,
    paused = false,
    onplaypause,
    onremove,
    motion = () => ({ duration: 0 }),
  }: Props = $props();
</script>

<!-- One element per timer, so turning to ringing doesn't replay the enter/exit. -->
<div class={['card timer', { ringing, paused }]} in:motion out:motion>
  {#if ringing}
    <button
      class="timer-stop"
      type="button"
      aria-label="{name} is done. Tap to stop"
      onclick={onremove}
    >
      <span class="timer-time">0:00</span>
      <span class="timer-foot"
        ><span class="timer-name"><span class="timer-label">{name}</span>&nbsp;· Tap to stop</span
        ></span
      >
    </button>
  {:else}
    <span class="timer-time" role="timer" aria-label="{name}, {time} left">{time}</span>
    <span class="timer-foot">
      <span class="timer-name"
        ><span class="timer-label">{name}</span>{#if paused}<span class="timer-paused"
            >&nbsp;· Paused</span
          >{/if}</span
      >
      <Button
        round
        appearance={paused ? 'surface' : 'default'}
        aria-label="{paused ? 'Resume' : 'Pause'} {name}"
        onclick={onplaypause}><Icon icon={paused ? Play : Pause} /></Button
      >
      <Button
        round
        appearance={paused ? 'surface' : 'default'}
        aria-label="Cancel {name}"
        onclick={onremove}><Icon icon={X} /></Button
      >
    </span>
  {/if}
</div>

<style>
  /* Keep the card surface on the same element that owns the local timer transition. */
  .timer {
    background: var(--surface);
    border-radius: var(--r-card);
    box-shadow: var(--shadow-card);
    padding: var(--card-padding);
    min-height: 0;
    position: relative;
    display: flex;
    flex-direction: column;
    gap: var(--s-2);
    min-width: 0;
  }

  .timer-time {
    font-size: var(--t-display);
    font-weight: 800;
    line-height: 1;
  }

  /* paused: form and color together, a flat ground card, so it reads as stopped across the room */
  .timer.paused {
    background: var(--ground);
    box-shadow: none;
  }

  .timer.paused .timer-time {
    color: var(--ink-2);
  }

  .timer-paused {
    flex: none;
  }

  .timer-foot {
    display: flex;
    align-items: center;
    gap: var(--s-2);
  }

  .timer-name {
    display: flex;
    flex: 1;
    min-width: 0;
    font-size: var(--t-s);
    font-weight: 800;
  }

  .timer-label {
    flex: 0 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: var(--t-s);
    font-weight: 800;
  }

  .timer.paused .timer-name {
    color: var(--ink-2);
  }

  /* At zero: ink, flashing to Today Blue once a second (opacity only), until tapped. */
  .timer.ringing {
    background: var(--ink);
    color: var(--on-ink);
    padding: 0;
    overflow: hidden;
  }

  .timer.ringing::before {
    content: '';
    position: absolute;
    inset: 0;
    background: var(--accent);
    opacity: 0;
    animation: timer-flash 1s steps(1, end) infinite;
  }

  @keyframes timer-flash {
    50% {
      opacity: 1;
    }
  }

  .timer-stop {
    position: relative; /* above the flash layer */
    width: 100%;
    height: 100%;
    padding: var(--card-padding);
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--s-2);
    text-align: left;
    --press: var(--press-wide);
  }

  /* the foot keeps the running card's height: two 80px buttons tall */
  .timer-stop .timer-foot {
    min-height: var(--btn-height);
    width: 100%;
  }
</style>
