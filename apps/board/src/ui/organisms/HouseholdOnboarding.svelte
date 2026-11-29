<script module lang="ts">
  import type { HouseholdSection } from './HouseholdSettings.svelte';
  export const setupSteps: { title: string; description: string; section?: HouseholdSection }[] = [
    {
      title: 'People',
      description: 'Set your time zone and add the people who use this board.',
      section: 'Family',
    },
    {
      title: 'Calendar',
      description: 'Connect a calendar or make one for the household.',
      section: 'Calendars',
    },
    {
      title: 'Chores',
      description: 'Start with one chore. Choose who does it and when it repeats.',
      section: 'Chores',
    },
    {
      title: 'Rewards',
      description: 'Choose what stars can buy, or hide rewards from Chores.',
      section: 'Rewards',
    },
    {
      title: 'Kitchen inventory',
      description: 'Add a staple and set the quantity that should prompt a Grocery suggestion.',
      section: 'Inventory',
    },
    {
      title: 'Meals',
      description: 'Save dinner planning preferences for the optional KIDA meal planner.',
    },
  ];
  export type MealPreferences = { nights: string[]; avoid: string; minutes: number };
  export type SetupProgress = { step?: number; finished?: boolean; meals?: MealPreferences };
</script>

<script lang="ts">
  import type { Snippet } from 'svelte';
  import Card from '../atoms/Card.svelte';
  import Button from '../atoms/Button.svelte';
  import Text from '../atoms/Text.svelte';

  let {
    step,
    timezone,
    nextEvent,
    saved,
    onmove,
    onsave,
    onclose,
    editor,
  }: {
    step: number;
    timezone: string;
    nextEvent: string;
    saved?: MealPreferences;
    onmove: (step: number, finished?: boolean) => Promise<void>;
    onsave: (change: Record<string, unknown>) => Promise<unknown>;
    onclose: () => void;
    editor: Snippet<[HouseholdSection]>;
  } = $props();

  const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const details = $derived(setupSteps[step] ?? setupSteps.at(0));
  // svelte-ignore state_referenced_locally
  let nights = $state(saved?.nights ?? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri']);
  // svelte-ignore state_referenced_locally
  let avoid = $state(saved?.avoid ?? '');
  // svelte-ignore state_referenced_locally
  let minutes = $state(saved?.minutes ?? 30);
  let chosenZone = $state<string>();
  const phoneZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  let busy = $state(false);
  let status = $state('');
  let failed = $state(false);

  async function run(task: () => Promise<unknown>, success = '') {
    busy = true;
    failed = false;
    status = '';
    try {
      await task();
      status = success;
    } catch (error) {
      failed = true;
      status =
        error instanceof Error && error.message !== 'internal'
          ? error.message
          : 'Couldn’t save your changes. Try again.';
    } finally {
      busy = false;
    }
  }

  function move(to: number, finish = false) {
    void run(() => onmove(to, finish));
  }
</script>

<Card element="section" variant="phone" aria-labelledby="setup-heading">
  <div class="setup">
    <Text element="h2" variant="phone-title" id="setup-heading">Set up your household</Text>
    <p>Step {step + 1} of {setupSteps.length} · {details?.title}</p>
    <p>{details?.description} Save changes before moving on.</p>
    {#if step === 0}
      <form
        onsubmit={(event) => {
          event.preventDefault();
          void run(
            () => onsave({ action: 'householdTimezone', timezone: chosenZone ?? timezone }),
            'Time zone saved.',
          );
        }}
      >
        <label
          >Household time zone
          <input
            name="household-timezone"
            value={chosenZone ?? timezone}
            required
            maxlength="80"
            oninput={(event) => (chosenZone = event.currentTarget.value)}
          />
        </label>
        <div class="actions">
          {#if phoneZone && phoneZone !== (chosenZone ?? timezone)}
            <Button type="button" phone onclick={() => (chosenZone = phoneZone)}
              >Use phone time zone</Button
            >
          {/if}
          <Button type="submit" phone disabled={busy}>Save time zone</Button>
        </div>
      </form>
    {/if}
    {#if step === 1 && nextEvent}
      <p>Next on the family calendar: <strong>{nextEvent}</strong></p>
    {/if}
    {#if details?.section}
      {#key step}{@render editor(details.section)}{/key}
    {:else}
      <form
        onsubmit={(event) => {
          event.preventDefault();
          void run(
            () => onsave({ action: 'mealPreferences', nights, avoid, minutes }),
            'Meal preferences saved.',
          );
        }}
      >
        <fieldset>
          <legend>Dinner planning nights</legend>
          <div class="choices">
            {#each weekdays as day (day)}
              <label class="choice"
                ><input type="checkbox" value={day} bind:group={nights} /> {day}</label
              >
            {/each}
          </div>
        </fieldset>
        <label
          >Foods to avoid
          <textarea bind:value={avoid} maxlength="400" placeholder="For example, mushrooms"
          ></textarea>
        </label>
        <label
          >Maximum prep minutes (0 means no limit)
          <input type="number" min="0" max="240" step="1" required bind:value={minutes} />
        </label>
        <Button type="submit" phone disabled={busy}>Save meal preferences</Button>
      </form>
    {/if}
    {#if status}<p role={failed ? 'alert' : 'status'}>{status}</p>{/if}
    <div class="actions" aria-label="Setup progress">
      {#if step > 0}<Button type="button" phone disabled={busy} onclick={() => move(step - 1)}
          >Back</Button
        >{/if}
      <Button type="button" phone onclick={onclose} disabled={busy}>Finish later</Button>
      {#if step === setupSteps.length - 1}
        <Button
          type="button"
          appearance="primary"
          phone
          disabled={busy}
          onclick={() => move(step, true)}>Done</Button
        >
      {:else}
        <Button
          type="button"
          appearance="primary"
          phone
          disabled={busy}
          onclick={() => move(step + 1)}>Continue</Button
        >
      {/if}
    </div>
  </div>
</Card>

<style>
  .setup,
  form,
  label {
    display: grid;
    gap: var(--s-1);
  }
  .setup {
    gap: var(--s-2);
    font-size: var(--p-xs);
  }
  p,
  fieldset {
    margin: 0;
  }
  fieldset {
    padding: 0;
    border: 0;
  }
  .actions,
  .choices,
  .choice {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--s-1);
  }
  input,
  textarea {
    min-block-size: var(--p-hit);
    max-inline-size: 100%;
    padding-inline: var(--s-1);
    border: 1px solid var(--hairline);
    border-radius: var(--r-chip);
    background: var(--surface);
    color: var(--ink);
    font: inherit;
  }
  input[type='checkbox'] {
    inline-size: var(--p-hit);
    accent-color: var(--accent);
  }
</style>
