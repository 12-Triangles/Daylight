<script lang="ts">
  import FieldGroup from '../molecules/FieldGroup.svelte';
  import SheetHeading from '../atoms/SheetHeading.svelte';
  import SheetActions from '../molecules/SheetActions.svelte';
  import SheetStatus from '../molecules/SheetStatus.svelte';
  import TextField from '../atoms/TextField.svelte';
  import Stepper from '../molecules/Stepper.svelte';
  import Button from '../atoms/Button.svelte';
  // The timer sheet (T-47, DESIGN.md Timer sheet), opened by tapping the top-bar clock: a
  // minutes stepper (±1), six presets, an optional label, Start. No PIN: anyone can set one.

  interface Props {
    min: number;
    max: number;
    presets: readonly number[];
    full: boolean;
    onstart: (minutes: number, label: string) => void;
    onclose: () => void;
  }

  let { min, max, presets, full, onstart, onclose }: Props = $props();

  let minutes = $state(5);
  let label = $state('');

  function start(e: SubmitEvent): void {
    e.preventDefault();
    if (full) return;
    onstart(minutes, label);
    // Reopened while still leaving, Svelte shows this same instance again: start it fresh.
    minutes = 5;
    label = '';
    onclose();
  }
</script>

<svelte:document onkeydown={(event) => event.key === 'Escape' && onclose()} />

<form class="timer-form" onsubmit={start}>
  <SheetHeading id="timer-title">New timer</SheetHeading>
  <Stepper
    value="{minutes} min"
    lessLabel="One minute less"
    moreLabel="One minute more"
    lessDisabled={minutes <= min}
    moreDisabled={minutes >= max}
    onless={() => minutes--}
    onmore={() => minutes++}
    prominent
    announceValue
  />
  <div class="timer-presets" role="group" aria-label="Presets">
    {#each presets as p (p)}
      <Button type="button" onclick={() => (minutes = p)}>{p} min</Button>
    {/each}
  </div>
  <FieldGroup element="div" flush width="100%" class="timer-field">
    <TextField
      aria-label="Label"
      placeholder="Label (optional)"
      autocomplete="off"
      maxlength={40}
      bind:value={label}
    />
  </FieldGroup>
  {#if full}
    <SheetStatus text="Three timers are running. Cancel one to start another." full />
  {/if}
  <SheetActions full>
    <Button type="button" onclick={onclose}>Cancel</Button>
    <Button type="submit" appearance="primary" disabled={full}>Start</Button>
  </SheetActions>
</form>

<style>
  .timer-form {
    width: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--s-4);
  }

  .timer-presets {
    width: 100%;
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--s-2);
  }
</style>
