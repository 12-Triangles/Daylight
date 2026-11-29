<script lang="ts">
  import Card from '../atoms/Card.svelte';
  import Text from '../atoms/Text.svelte';
  import { Pause, Play, RotateCcw } from 'lucide';
  import type { Action } from 'svelte/action';
  import Button from '../atoms/Button.svelte';
  import Icon from '../atoms/Icon.svelte';
  import SegmentedControl from '../molecules/SegmentedControl.svelte';
  import TimerDial from '../molecules/TimerDial.svelte';

  interface Props {
    color: string;
    minutes: number;
    time: string;
    running: boolean;
    over: boolean;
    share: number;
    resetDisabled: boolean;
    slide?: Action<HTMLDivElement, unknown>;
    onminutes: (value: number) => void;
    onstartpause: () => void;
    onreset: () => void;
  }

  let {
    color,
    minutes,
    time,
    running,
    over,
    share,
    resetDisabled,
    slide,
    onminutes,
    onstartpause,
    onreset,
  }: Props = $props();

  const options = [5, 10, 15, 20].map((value) => ({
    value,
    label: String(value),
    suffix: ' minutes',
  }));
</script>

<Card element="section" class="km-timer" aria-labelledby="km-timer-title">
  <TimerDial {color} {time} {share} {over} />
  <div class="km-side">
    <Text element="h2" variant="card-title" id="km-timer-title">Timer</Text>
    <SegmentedControl
      label="Minutes"
      class="km-minutes"
      value={minutes}
      {options}
      disabled={running}
      {slide}
      onselect={onminutes}
    />
    <div class="km-controls">
      <Button type="button" appearance="primary" onclick={onstartpause}
        ><Icon icon={running ? Pause : Play} />{running
          ? 'Pause'
          : over
            ? 'Again'
            : 'Start'}</Button
      >
      <Button type="button" disabled={resetDisabled} onclick={onreset}
        ><Icon icon={RotateCcw} />Reset</Button
      >
    </div>
  </div>
</Card>

<style>
  /* The layout belongs to this section, and Card renders its surface in its own scope. */
  /* The bottom band keeps the controls within a small kid's reach. */
  :global(.card.km-timer) {
    --btn-disabled-opacity: var(--kid-controls-disabled-opacity);
    --btn-disabled-cursor: default;
    --seg-disabled-opacity: var(--kid-controls-disabled-opacity);
    --seg-disabled-cursor: default;

    flex: none;
    display: flex;
    align-items: center;
    gap: var(--s-6);
  }

  .km-side {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--s-4);
  }

  .km-controls {
    display: flex;
    gap: var(--s-2);
  }
</style>
