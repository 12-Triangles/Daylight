<script lang="ts">
  import Text from '../atoms/Text.svelte';
  import FieldGroup from '../molecules/FieldGroup.svelte';
  import FieldRow from '../molecules/FieldRow.svelte';
  import SegmentedControl from '../molecules/SegmentedControl.svelte';
  import Stepper from '../molecules/Stepper.svelte';
  import {
    Bell,
    CircleAlert,
    MapPin,
    RefreshCw,
    Sparkles,
    StickyNote,
    type IconNode,
  } from 'lucide';
  import type { Action } from 'svelte/action';
  import {
    countdownText,
    formFrom,
    reminderLabel,
    REMINDER_PRESETS,
    stepReminder,
    weatherText,
    whenText,
    type CalEvent,
    type Form,
  } from '../../app/event-logic';
  import { colorOf, type Member } from '../../app/home-logic';
  import Avatar from '../atoms/Avatar.svelte';
  import Badge from '../atoms/Badge.svelte';
  import Button from '../atoms/Button.svelte';
  import Icon from '../atoms/Icon.svelte';
  import SheetHeading from '../atoms/SheetHeading.svelte';
  import TextArea from '../atoms/TextArea.svelte';
  import SheetActions from '../molecules/SheetActions.svelte';
  import SheetStatus from '../molecules/SheetStatus.svelte';
  import EventFields from './EventFields.svelte';

  interface Props {
    event?: CalEvent | null;
    form?: Form | null;
    members: readonly (Member & { id: string })[];
    tz: string;
    today: string;
    countdown: boolean;
    showKida?: boolean;
    canEdit?: boolean;
    canNote?: boolean;
    calendars?: { id: string; name: string; kind: string }[];
    weatherSymbol?: IconNode;
    slide?: Action<HTMLDivElement, unknown>;
    onauthorize: (accept: () => void) => void;
    onsave: (draft: Form, eventId?: string) => Promise<unknown>;
    onclose: () => void;
  }

  let {
    event = null,
    form: initial = null,
    members,
    tz,
    today,
    countdown,
    showKida = false,
    canEdit = false,
    canNote = false,
    calendars = [],
    weatherSymbol,
    slide,
    onauthorize,
    onsave,
    onclose,
  }: Props = $props();

  // A new sheet starts with the draft supplied by its owner.
  // svelte-ignore state_referenced_locally
  let form = $state<Form | null>(initial);
  let notesOnly = $state(false);
  /** Custom shows the Before stepper; on when the reminder isn't one of the presets. */
  // svelte-ignore state_referenced_locally
  let custom = $state(isCustom(initial?.reminderMinutes ?? null));
  let saving = $state(false);
  let failed = $state(false);

  const names = $derived(new Map(members.map((m) => [m.memberId, m])));
  const badge = $derived(event && countdown ? countdownText(event, today) : null);

  type Remind = number | 'none' | 'custom';
  const remindOptions: { value: Remind; label: string }[] = [
    ...REMINDER_PRESETS.map((p) => ({ value: p.minutes ?? ('none' as const), label: p.label })),
    { value: 'custom', label: 'Custom' },
  ];

  function isCustom(minutes: number | null): boolean {
    return minutes !== null && !REMINDER_PRESETS.some((p) => p.minutes === minutes);
  }

  function open(f: Form): void {
    custom = isCustom(f.reminderMinutes);
    form = f;
  }

  function remind(f: Form, value: Remind): void {
    custom = value === 'custom';
    if (value === 'custom') f.reminderMinutes ??= 15;
    else f.reminderMinutes = value === 'none' ? null : value;
  }

  function edit(): void {
    if (event) onauthorize(() => open(formFrom(event, tz)));
  }

  function editNote(): void {
    if (event)
      onauthorize(() => {
        notesOnly = true;
        open(formFrom(event, tz));
      });
  }

  async function save(e: SubmitEvent): Promise<void> {
    e.preventDefault();
    if (!form || !form.title.trim() || saving) return;
    saving = true;
    failed = false;
    try {
      await onsave($state.snapshot(form), event?.id);
      onclose();
    } catch {
      failed = true;
    } finally {
      saving = false;
    }
  }
</script>

{#if form}
  {@const f = form}
  <form class="ev-form" onsubmit={save}>
    <SheetHeading id="event-title">
      {notesOnly ? (f.allDay ? 'Notes' : 'Reminder & notes') : event ? 'Edit event' : 'Add event'}
    </SheetHeading>
    {#if !notesOnly}<EventFields
        form={f}
        {members}
        {slide}
        onchange={(patch) => Object.assign(f, patch)}
      />{/if}
    {#if !event}
      {#if calendars.length}
        <label
          >Calendar
          <select
            value={f.targetCalendarId ?? ''}
            required={calendars.every((calendar) => calendar.kind !== 'family')}
            onchange={(input) => (f.targetCalendarId = input.currentTarget.value || undefined)}
          >
            <option value=""
              >{calendars.some((calendar) => calendar.kind === 'family')
                ? 'Family calendar (default)'
                : 'Choose a calendar'}</option
            >
            {#each calendars as calendar (calendar.id)}<option value={calendar.id}
                >{calendar.name}</option
              >{/each}
          </select>
        </label>
      {/if}
      <label
        >Repeat
        <select
          value={f.repeat ?? ''}
          onchange={(input) => {
            const choice = input.currentTarget.value;
            f.repeat = choice === 'daily' || choice === 'weekly' ? choice : undefined;
          }}
        >
          <option value="">Does not repeat</option>
          <option value="daily">Every day</option>
          <option value="weekly">Every week</option>
        </select>
      </label>
    {/if}
    {#if !f.allDay}
      <FieldRow element="div" variant="event" class="ev-remind">
        <span class="set-label">Remind</span>
        <SegmentedControl
          label="Remind"
          class="ev-remind-seg"
          value={custom ? 'custom' : (f.reminderMinutes ?? 'none')}
          options={remindOptions}
          field
          {slide}
          onselect={(value) => remind(f, value)}
        />
      </FieldRow>
      {#if custom && f.reminderMinutes !== null}
        {@const m = f.reminderMinutes}
        <FieldRow element="div" variant="event">
          <span class="set-label">Before</span>
          <Stepper
            eventField
            value={reminderLabel(m, true)}
            lessLabel="Remind closer to the start"
            moreLabel="Remind earlier"
            onless={() => (f.reminderMinutes = stepReminder(m, -1))}
            onmore={() => (f.reminderMinutes = stepReminder(m, 1))}
          />
        </FieldRow>
      {/if}
    {/if}
    <FieldGroup element="div" flush class="ev-field">
      <TextArea
        aria-label="Notes"
        placeholder="Notes (optional)"
        rows={3}
        maxlength={2000}
        bind:value={f.description}
      />
    </FieldGroup>

    {#if failed}
      <SheetStatus icon={CircleAlert} text="Couldn’t save. Try again." />
    {/if}
    <SheetActions>
      <Button type="button" onclick={onclose}>Cancel</Button>
      <Button type="submit" appearance="primary" disabled={!f.title.trim() || saving}
        >{event ? 'Save' : 'Add event'}</Button
      >
    </SheetActions>
  </form>
{:else if event}
  <div class="ev-detail">
    <SheetHeading id="event-title">{event.title}</SheetHeading>
    {#if badge || (showKida && event.kidaId)}
      <div class="ev-badges">
        {#if badge}<Badge tone="ground" class="countdown-badge">{badge}</Badge>{/if}
        {#if showKida && event.kidaId}
          <Badge class="kida-badge" icon={Sparkles}>KIDA</Badge>
        {/if}
      </div>
    {/if}
    <p class="ev-when">{whenText(event, tz)}</p>
    {#if event.recurringEventId && showKida && (canEdit || canNote)}
      <a
        class="series-link"
        href="https://calendar.google.com/calendar/"
        target="_blank"
        rel="noreferrer">Edit the series in Google Calendar</a
      >
    {/if}
    {#if event.location}
      <p class="ev-line"><Icon icon={MapPin} />{event.location}</p>
    {/if}
    {#if event.weather && weatherSymbol}
      <p class="ev-line">
        <Icon icon={weatherSymbol} />{weatherText(event.weather)}
      </p>
    {/if}
    {#if event.memberIds.length}
      <div class="ev-who">
        {#each event.memberIds as id (id)}
          {@const m = names.get(id)}
          {#if m}
            <span class="ev-person"
              ><Avatar color={colorOf(m.color)} initial={m.name.charAt(0)} />{m.name}</span
            >
          {/if}
        {/each}
      </div>
    {/if}
    {#if event.reminderMinutes != null && !event.allDay}
      <p class="ev-line"><Icon icon={Bell} />Reminder {reminderLabel(event.reminderMinutes)}</p>
    {/if}
    {#if event.description}
      <p class="ev-line ev-notes"><Icon icon={StickyNote} />{event.description}</p>
    {/if}
    {#if event.pending}
      <Text element="p" variant="status" class="ev-status">
        {#if event.pending === 'error'}
          <Icon icon={CircleAlert} />Couldn’t save to Google. An adult can try again.
        {:else}
          <Icon icon={RefreshCw} />Waiting to sync
        {/if}
      </Text>
    {/if}
    <SheetActions>
      {#if canEdit}
        <Button type="button" onclick={edit}>Edit</Button>
      {:else if canNote}
        <Button type="button" onclick={editNote}
          >{event.allDay
            ? event.description
              ? 'Edit note'
              : 'Add note'
            : 'Reminder & notes'}</Button
        >
      {/if}
      <Button type="button" appearance="primary" onclick={onclose}>Done</Button>
    </SheetActions>
  </div>
{/if}

<style>
  .ev-form > label {
    display: grid;
    gap: var(--s-1);
    font-size: var(--t-xs);
  }
  .ev-form > label > select {
    min-block-size: var(--hit);
    background: var(--surface);
    color: var(--ink);
    border: 1px solid var(--hairline);
    border-radius: var(--r-chip);
    padding-inline: var(--s-1);
    font: inherit;
  }
  .series-link {
    display: inline-flex;
    align-items: center;
    min-block-size: var(--hit);
    color: var(--accent);
  }

  .ev-form,
  .ev-detail {
    display: flex;
    flex-direction: column;
    gap: var(--s-2);
  }

  .ev-badges {
    display: flex;
    gap: var(--gap-col);
  }

  .ev-when {
    font-size: var(--t-m);
    font-weight: 800;
  }

  .ev-detail .ev-line,
  .ev-person {
    display: flex;
    align-items: center;
    gap: var(--event-detail-gap);
    font-size: var(--t-m);
    font-weight: 700;
  }

  .ev-line {
    --icon-size: var(--t-l);
    --icon-ink: var(--ink-2);
  }

  /* notes keep their line breaks; the icon stays on the first line */
  .ev-notes {
    align-items: flex-start;
    white-space: pre-line;
    overflow-wrap: anywhere;
  }

  .ev-who {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s-3);
  }

  /* six reminder choices fit beside their label on the 1040px sheet */
  .ev-form > :global(.ev-remind) {
    --event-field-label-flex: none;
    --seg-field-margin: auto;
    --seg-option-inset: var(--s-2);
  }

  /* phone: the six choices as a 3×2 grid under the label, never hidden in a sideways scroll */
  :global(.sheet[data-phone='true']) .ev-form > :global(.ev-remind) {
    --seg-option-inset: var(--s-1);
  }

  :global(.sheet[data-phone='true'] .ev-remind-seg) {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    width: 100%;
    overflow: visible;
    border-radius: var(--r-card);
  }

  /* Text supplies the status node within the sheet detail. */
  .ev-detail > :global(.ev-status) {
    gap: var(--event-detail-gap);
  }
</style>
