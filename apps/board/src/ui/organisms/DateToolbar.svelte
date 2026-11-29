<script lang="ts">
  import { ChevronLeft, ChevronRight, Plus } from 'lucide';
  import type { Action } from 'svelte/action';
  import type { View } from '../../app/calendar-logic';
  import type { Member } from '../../app/home-logic';
  import Button from '../atoms/Button.svelte';
  import Icon from '../atoms/Icon.svelte';
  import Text from '../atoms/Text.svelte';
  import SegmentedControl from '../molecules/SegmentedControl.svelte';
  import PeoplePicker from './PeoplePicker.svelte';

  interface CalendarControls {
    view: View;
    members: readonly (Member & { id: string })[];
    pressed: (memberId: string) => boolean;
    slide?: Action<HTMLDivElement, unknown>;
    onselect: (view: View) => void;
    onadd: () => void;
    ontoggle: (memberId: string) => void;
  }

  interface Props {
    phone?: boolean;
    title: string;
    unit: string;
    currentLabel?: string;
    onprevious: () => void;
    oncurrent: () => void;
    onnext: () => void;
    calendar?: CalendarControls;
  }

  let {
    phone = false,
    title,
    unit,
    currentLabel = 'Today',
    onprevious,
    oncurrent,
    onnext,
    calendar,
  }: Props = $props();

  const views = [
    { value: 'day', label: 'Day' },
    { value: 'week', label: 'Week' },
    { value: 'rows', label: 'Rows' },
    { value: 'month', label: 'Month' },
    { value: 'schedule', label: 'Schedule' },
  ] as const;
</script>

{#snippet rangeActions()}
  <div class="cal-nav">
    <Button
      type="button"
      appearance="surface"
      round
      aria-label="Previous {unit}"
      onclick={onprevious}
    >
      <Icon icon={ChevronLeft} />
    </Button>
    <Button type="button" appearance="surface" onclick={oncurrent}>{currentLabel}</Button>
    <Button type="button" appearance="surface" round aria-label="Next {unit}" onclick={onnext}>
      <Icon icon={ChevronRight} />
    </Button>
    {#if calendar}
      <Button
        type="button"
        appearance="primary"
        class="nav-add"
        style="margin-left: var(--s-2)"
        onclick={calendar.onadd}><Icon icon={Plus} />Add event</Button
      >
    {/if}
  </div>
{/snippet}

{#if calendar}
  <div class="cal-toolbar" data-phone={phone}>
    {#if !phone}
      <SegmentedControl
        label="View"
        value={calendar.view}
        options={views}
        slide={calendar.slide}
        onselect={calendar.onselect}
      />
    {/if}
    {@render rangeActions()}
  </div>
{/if}
<div class="cal-toolbar" data-phone={phone}>
  <Text element="h1" variant="headline" class="cal-title">{title}</Text>
  {#if calendar}
    <PeoplePicker
      members={calendar.members}
      {phone}
      label="Show people"
      pressed={calendar.pressed}
      ontoggle={calendar.ontoggle}
    />
  {:else}
    {@render rangeActions()}
  {/if}
</div>

<style>
  .cal-toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--s-2);
  }

  .cal-nav {
    display: flex;
    gap: var(--gap-col);
  }

  .cal-toolbar[data-phone='true'] {
    flex-wrap: wrap;
  }

  [data-phone='true'] .cal-nav {
    gap: var(--s-1);
  }
</style>
