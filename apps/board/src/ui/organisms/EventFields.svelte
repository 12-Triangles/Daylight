<script lang="ts">
  import { dtf } from '../../app/format';
  import FieldRow from '../molecules/FieldRow.svelte';
  import FieldGroup from '../molecules/FieldGroup.svelte';
  import TextField from '../atoms/TextField.svelte';
  import SegmentedControl from '../molecules/SegmentedControl.svelte';
  import PeoplePicker from './PeoplePicker.svelte';
  import Stepper from '../molecules/Stepper.svelte';
  // The event form's fields (DESIGN.md Event sheet form): title, Day stepper, Set time / All day,
  // Starts and Ends steppers, Who pills, place. Shared by the event sheet (T-22b) and Review's
  // inline Edit (T-27). Draft updates go back to the owner.
  import type { Form } from '../../app/event-logic';
  import { addDays, type Member } from '../../app/home-logic';
  import { stepTime, timeLabel } from '../../app/settings-logic';
  import type { Action } from 'svelte/action';

  interface Props {
    form: Readonly<Form>;
    members: readonly (Member & { id: string })[];
    onchange: (patch: Partial<Form>) => void;
    slide?: Action<HTMLDivElement, unknown>;
  }

  let { form: f, members, onchange, slide }: Props = $props();

  const longDay = (date: string): string =>
    dtf({
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(`${date}T12:00:00Z`));

  /** Moving the start keeps the length; the end never lands on the start. */
  function stepStart(minutes: number): void {
    onchange({ start: stepTime(f.start, minutes), end: stepTime(f.end, minutes) });
  }

  function stepEnd(minutes: number): void {
    const next = stepTime(f.end, minutes);
    if (next !== f.start) onchange({ end: next });
  }

  function togglePerson(memberId: string): void {
    const memberIds = f.memberIds.includes(memberId)
      ? f.memberIds.filter((id) => id !== memberId)
      : [...f.memberIds, memberId];
    onchange({ memberIds });
  }
</script>

<FieldGroup element="div" flush class="ev-field">
  <TextField
    aria-label="Title"
    placeholder="What’s happening?"
    autocomplete="off"
    maxlength={200}
    value={f.title}
    oninput={(event) => onchange({ title: event.currentTarget.value })}
  />
</FieldGroup>

<FieldRow element="div" variant="event">
  <span class="set-label">Day</span>
  <Stepper
    eventField
    value={longDay(f.date)}
    lessLabel="Day before"
    moreLabel="Day after"
    onless={() => onchange({ date: addDays(f.date, -1) })}
    onmore={() => onchange({ date: addDays(f.date, 1) })}
  />
</FieldRow>

<FieldRow element="div" variant="event">
  <span class="set-label">Time</span>
  <SegmentedControl
    label="Time"
    value={f.allDay}
    options={[
      { value: false, label: 'Set time' },
      { value: true, label: 'All day' },
    ]}
    field
    {slide}
    onselect={(allDay) => onchange({ allDay })}
  />
</FieldRow>

{#if !f.allDay}
  {#each [{ label: 'Starts', value: f.start, step: stepStart }, { label: 'Ends', value: f.end, step: stepEnd }] as row (row.label)}
    <FieldRow element="div" variant="event">
      <span class="set-label">{row.label}</span>
      <Stepper
        eventField
        value={timeLabel(row.value)}
        lessLabel="{row.label} 15 minutes earlier"
        moreLabel="{row.label} 15 minutes later"
        onless={() => row.step(-15)}
        onmore={() => row.step(15)}
      />
    </FieldRow>
  {/each}
{/if}

<FieldRow element="div" variant="event" class="ev-people">
  <span class="set-label">Who</span>
  <PeoplePicker
    {members}
    label="Who"
    field
    pressed={(memberId) => f.memberIds.includes(memberId)}
    ontoggle={togglePerson}
  />
</FieldRow>

<FieldGroup element="div" flush class="ev-field">
  <TextField
    aria-label="Place"
    placeholder="Place (optional)"
    autocomplete="off"
    maxlength={200}
    value={f.location}
    oninput={(event) => onchange({ location: event.currentTarget.value })}
  />
</FieldGroup>
