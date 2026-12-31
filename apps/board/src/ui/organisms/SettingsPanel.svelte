<script lang="ts">
  import FieldRow from '../molecules/FieldRow.svelte';
  import FieldGroup from '../molecules/FieldGroup.svelte';
  import Card from '../atoms/Card.svelte';
  import { Check, CircleAlert, Play, Share } from 'lucide';
  import { PERSON_COLORS } from '@daylight/shared';
  import type { Action } from 'svelte/action';
  import type { TransitionConfig } from 'svelte/transition';
  import { PAUSES, timeLabel, type settingsView } from '../../app/settings-logic';
  import Text from '../atoms/Text.svelte';
  import TextField from '../atoms/TextField.svelte';
  import SegmentedControl from '../molecules/SegmentedControl.svelte';
  import Avatar from '../atoms/Avatar.svelte';
  import Stepper from '../molecules/Stepper.svelte';
  import Button from '../atoms/Button.svelte';
  import Icon from '../atoms/Icon.svelte';
  import Switch from '../atoms/Switch.svelte';

  interface Props {
    view: ReturnType<typeof settingsView>;
    layout: 'board' | 'phone';
    paused: boolean;
    pauseLabel: string;
    pairCode: string;
    motionOff: boolean;
    installMode: 'none' | 'prompt' | 'ios';
    zipError: '' | 'format' | 'missing';
    failed: (key: string) => boolean;
    ownerOf: (color: string, memberId: string) => string | null;
    setColor: (memberId: string, color: string, current: string) => void;
    stepSleep: (end: 'start' | 'end', minutes: number) => void;
    pause: (value?: (typeof PAUSES)[number]) => void;
    setFlag: (
      key: 'screensaver_enabled' | 'screensaver_overlay' | 'screensaver_shuffle',
      on: boolean,
    ) => void;
    stepMinutes: (delta: number) => void;
    setWeekStart: (day: 'sun' | 'mon') => void;
    onweather: (field: HTMLInputElement) => void;
    onclearzip: () => void;
    ontest: () => void;
    onmotion: (off: boolean) => void;
    oninstall: () => void;
    enter?: (
      node: Element,
      params: unknown,
      info: { direction: 'in' | 'out' | 'both' },
    ) => TransitionConfig;
    slide?: Action<HTMLDivElement, unknown>;
  }

  let {
    view,
    layout,
    paused,
    pauseLabel,
    pairCode,
    motionOff,
    installMode,
    zipError,
    failed,
    ownerOf,
    setColor,
    stepSleep,
    pause,
    setFlag,
    stepMinutes,
    setWeekStart,
    onweather,
    onclearzip,
    ontest,
    onmotion,
    oninstall,
    enter = () => ({ duration: 0 }),
    slide,
  }: Props = $props();

  let place = $state<HTMLInputElement>();

  const ENDS = [
    { key: 'start' as const, label: 'Dim from' },
    { key: 'end' as const, label: 'Until' },
  ];
  const WEEK_STARTS = [
    { id: 'sun' as const, label: 'Sunday' },
    { id: 'mon' as const, label: 'Monday' },
  ];

  function submitWeather(event: SubmitEvent): void {
    event.preventDefault();
    if (place) onweather(place);
  }
</script>

{#snippet status(key: string, pending: boolean)}
  {#if failed(key)}
    <Text element="span" variant="status"><Icon icon={CircleAlert} />Not saved yet</Text>
  {:else if pending}
    <Text element="span" variant="status">Waiting to sync</Text>
  {/if}
{/snippet}

<Card
  element="section"
  class="settings scroll"
  aria-labelledby="settings-title"
  data-phone={layout === 'phone'}
>
  <Text element="h1" variant="headline" id="settings-title">Settings</Text>

  <Text element="h2" variant="group">People</Text>
  {#each view.people as p, personIndex (p.memberId)}
    <FieldRow element="div" first={personIndex === 0}>
      <Avatar color={p.color} initial={p.name.charAt(0)} />
      <span class="set-label"
        >{p.name}
        {@render status('member:' + p.memberId, p.pending)}</span
      >
      <div class="swatches" role="group" aria-label="{p.name}’s color">
        {#each PERSON_COLORS as c (c)}
          {@const owner = ownerOf(c, p.memberId)}
          <button
            type="button"
            class={['swatch', 'bg-' + c, { taken: !!owner }]}
            aria-pressed={p.color === c}
            aria-disabled={owner ? 'true' : undefined}
            aria-label={owner ? `${c}, ${owner}’s color` : c}
            onclick={() => setColor(p.memberId, c, p.color)}
          >
            {#if p.color === c}
              <Icon icon={Check} stroke-width={3} />
            {:else if owner}
              <span aria-hidden="true">{owner.charAt(0)}</span>
            {/if}
          </button>
        {/each}
      </div>
    </FieldRow>
  {/each}
  <Text element="p" variant="meta" class="set-note">
    Use Household setup below to add or rename people.
  </Text>

  <Text element="h2" variant="group">Night</Text>
  {#each ENDS as end (end.key)}
    <FieldRow element="div" first={end.key === 'start'}>
      <span class="set-label"
        >{end.label}
        {#if end.key === 'start'}
          {@render status('sleep_window', view.pending.sleep)}
        {/if}
      </span>
      <Stepper
        value={timeLabel(view.sleep[end.key])}
        lessLabel="{end.label} 15 minutes earlier"
        moreLabel="{end.label} 15 minutes later"
        onless={() => stepSleep(end.key, -15)}
        onmore={() => stepSleep(end.key, 15)}
      />
    </FieldRow>
  {/each}

  <Text element="h2" variant="group">Weather</Text>
  <FieldRow element="form" first onsubmit={submitWeather}>
    <label class="set-label" for="weather-place"
      >Zip code
      {#if zipError}
        <span class="row-sub" id="zip-error" role="alert" in:enter
          ><Icon icon={CircleAlert} />{zipError === 'format'
            ? 'Enter a 5-digit zip'
            : 'Couldn’t find that zip'}</span
        >
      {:else if failed('weather_location') || view.pending.weather}
        {@render status('weather_location', view.pending.weather)}
      {:else if view.weather}
        <Text element="span" variant="status">{view.weather}</Text>
      {/if}</label
    >
    <FieldGroup
      element="div"
      flush
      width="var(--settings-form-width, var(--settings-field-width))"
      class="set-field"
    >
      <TextField
        bind:element={place}
        id="weather-place"
        inputmode="numeric"
        autocomplete="off"
        maxlength={5}
        placeholder="Like 68022"
        aria-invalid={zipError ? 'true' : undefined}
        aria-describedby={zipError ? 'zip-error' : undefined}
        oninput={onclearzip}
      />
      <Button type="submit" appearance="primary" aria-label="Save zip code">Save</Button>
    </FieldGroup>
  </FieldRow>

  <Text element="h2" variant="group">Screensaver</Text>
  <FieldRow element="div" first>
    <span class="set-label" id="saver-on-label"
      >Screensaver
      {@render status('screensaver_enabled', view.pending.saverEnabled)}</span
    >
    <Switch
      checked={view.saverEnabled}
      aria-labelledby="saver-on-label"
      onchange={(on) => setFlag('screensaver_enabled', on)}
    />
  </FieldRow>
  <FieldRow element="div">
    <span class="set-label"
      ><span id="saver-pause-label">Pause</span>
      {#if paused}
        <Text element="span" variant="status">Paused until {pauseLabel}</Text>
      {/if}
      {@render status('screensaver_paused_until', view.pending.pausedUntil)}
    </span>
    {#if paused}
      <Button type="button" onclick={() => pause()}>Resume now</Button>
    {:else}
      <div class="set-actions" role="group" aria-labelledby="saver-pause-label">
        {#each PAUSES as p (p.id)}
          <Button type="button" disabled={!view.saverEnabled} onclick={() => pause(p)}
            >{p.label}</Button
          >
        {/each}
      </div>
    {/if}
  </FieldRow>
  <FieldRow element="div">
    <span class="set-label" id="saver-overlay-label"
      >Clock and weather
      {@render status('screensaver_overlay', view.pending.saverOverlay)}</span
    >
    <Switch
      checked={view.saverOverlay}
      aria-labelledby="saver-overlay-label"
      onchange={(on) => setFlag('screensaver_overlay', on)}
    />
  </FieldRow>
  <FieldRow element="div">
    <span class="set-label" id="saver-shuffle-label"
      >Shuffle photos
      {@render status('screensaver_shuffle', view.pending.saverShuffle)}</span
    >
    <Switch
      checked={view.saverShuffle}
      aria-labelledby="saver-shuffle-label"
      onchange={(on) => setFlag('screensaver_shuffle', on)}
    />
  </FieldRow>
  {#if layout === 'board'}
    <FieldRow element="div">
      <span class="set-label">Photo slideshow</span>
      <Button type="button" aria-label="Test screensaver" onclick={ontest}
        ><Icon icon={Play} />Test</Button
      >
    </FieldRow>
  {/if}
  <FieldRow element="div">
    <span class="set-label"
      >Starts after
      {@render status('screensaver_minutes', view.pending.saverMinutes)}</span
    >
    <Stepper
      value={view.saverMinutes ? `${view.saverMinutes} min idle` : 'Off'}
      lessLabel="Start the screensaver a minute sooner"
      moreLabel="Start the screensaver a minute later"
      lessDisabled={view.saverMinutes === 0}
      moreDisabled={view.saverMinutes === 60}
      onless={() => stepMinutes(-1)}
      onmore={() => stepMinutes(1)}
    />
  </FieldRow>
  <Text element="p" variant="meta" class="set-note">
    The screensaver is a slideshow of the family's photos.
    {#if layout === 'board'}Test shows it now; tap to close.{/if}
  </Text>

  {#if layout === 'board'}
    <Text element="h2" variant="group">Paired boards</Text>
    <FieldRow element="div" first>
      <span class="set-label"
        >This board
        <Text element="span" variant="status">Code {pairCode}</Text>
      </span>
      <Text element="span" variant="meta">Paired</Text>
    </FieldRow>
    <Text element="p" variant="meta" class="set-note"
      >Pair or remove boards from Daylight on an adult’s phone.</Text
    >
  {/if}

  <Text element="h2" variant="group">Calendar</Text>
  <FieldRow element="div" first>
    <span class="set-label" id="week-start-label"
      >Week starts on
      {@render status('week_start', view.pending.weekStart)}</span
    >
    <SegmentedControl
      labelledby="week-start-label"
      value={view.weekStart}
      options={WEEK_STARTS.map((d) => ({ value: d.id, label: d.label }))}
      field
      {slide}
      onselect={setWeekStart}
    />
  </FieldRow>
  <Text element="h2" variant="group">Display</Text>
  <FieldRow element="div" first>
    <span class="set-label"
      ><span id="motion-off-label">Reduce motion</span>
      <Text element="span" variant="status">No animations on this {layout}.</Text></span
    >
    <Switch checked={motionOff} aria-labelledby="motion-off-label" onchange={onmotion} />
  </FieldRow>
  {#if layout === 'phone' && installMode !== 'none'}
    <!-- T-52: the permanent home of the Today banner; gone once installed. -->
    <Text element="h2" variant="group">This phone</Text>
    <FieldRow element="div" first>
      <span class="set-label"
        >Add to Home Screen
        {#if installMode === 'ios'}
          <Text element="span" variant="status" class="row-steps"
            >Tap <Icon icon={Share} /><span class="sr-only">Share</span> in Safari, then Add to Home Screen.</Text
          >
        {:else}
          <Text element="span" variant="status">Opens like an app.</Text>
        {/if}
      </span>
      {#if installMode === 'prompt'}
        <Button type="button" appearance="primary" onclick={oninstall}>Install</Button>
      {/if}
    </FieldRow>
  {/if}
</Card>

<style>
  /* The layout belongs to this section, and Card renders its surface in its own scope. */
  /* ---------- Settings (T-29): plain grouped list rows, 88px ---------- */
  :global(.card.settings) {
    --text-group-top-override: var(--s-5);
    flex: 0 1 auto; /* fit the rows; a long list still scrolls inside the card */
    min-height: 0;
  }

  .swatches {
    display: flex;
    gap: var(--gap-col);
  }

  /* person color choice: 64px disc, ink check on the chosen one (form + color) */
  .swatch {
    width: var(--hit);
    height: var(--hit);
    border-radius: 50%;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--ink);
    font-size: var(--t-l);
  }

  .swatch.taken {
    font-size: var(--t-xs);
    font-weight: 800;
    cursor: default;
  }

  .swatch[aria-pressed='true'] {
    box-shadow:
      0 0 0 var(--settings-swatch-inner) var(--surface),
      0 0 0 var(--settings-swatch-outer) var(--ink);
  }

  /* Text renders the note as a direct child of the settings card. */
  :global(.card.settings > .set-note) {
    padding: var(--gap-col) 0 0;
  }

  /* T-46 Pause: a row of plain buttons; wraps rather than squeezing on a narrow screen */
  .set-actions {
    --btn-disabled-opacity: var(--settings-pause-disabled-opacity);
    --btn-disabled-cursor: default;
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: var(--gap-col);
  }

  /* Settings at 390px (T-51): controls wrap under their label, fields and swatches take the full
   width, and Pair a board follows as its own card. */
  /* one scroll on the phone: Settings takes its full height instead of scrolling inside */
  :global(.card.settings[data-phone='true']) {
    --text-group-top-override: var(--s-3);
    --settings-form-width: 100%;
    --form-row-wrap: wrap;
    --form-row-gap: var(--gap-col);
    --form-row-height: var(--row);
    --form-row-padding: var(--s-1);
    --form-row-divider: var(--checklist-phone-divider);
    --form-row-label-flex: 1 0 auto;
    --form-row-label-limit: 100%;
    flex: none;
  }

  /* seven 44px discs across the 326px card: no gap to spare, so the chosen ring is slimmer */
  :global(.card.settings[data-phone='true']) .swatches {
    width: 100%;
    justify-content: space-between;
    gap: 0;
  }

  :global(.card.settings[data-phone='true']) .swatch {
    font-size: var(--p-m);
  }

  :global(.card.settings[data-phone='true']) .swatch[aria-pressed='true'] {
    position: relative;
    box-shadow:
      0 0 0 var(--settings-phone-swatch-inner) var(--surface),
      0 0 0 var(--settings-phone-swatch-outer) var(--ink);
  }

  /* Icon renders the inline Share glyph in its own scope. */
  /* Text renders the iOS instructions inside the label. */
  .set-label > :global(.row-steps) {
    display: block; /* The Share icon sits inside the sentence. */
  }

  .set-label > :global(.row-steps .icon) {
    vertical-align: var(--inline-icon-align);
  }
  /* The ZIP error retains its native element for the local entrance transition. */
  #zip-error {
    display: flex;
    align-items: center;
    gap: var(--s-1);
    font-size: var(--t-xs);
    font-weight: 700;
    color: var(--ink-2);
  }
</style>
