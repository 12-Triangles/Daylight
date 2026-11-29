<script lang="ts">
  import DaylightLoader from '../ui/atoms/DaylightLoader.svelte';
  import DateToolbar from '../ui/organisms/DateToolbar.svelte';
  import EventSchedule from '../ui/organisms/EventSchedule.svelte';
  import MonthGrid from '../ui/organisms/MonthGrid.svelte';
  import TimeGrid, { type GridCol } from '../ui/organisms/TimeGrid.svelte';
  import ScreenStack from '../ui/templates/ScreenStack.svelte';
  import CountdownList from '../ui/organisms/CountdownList.svelte';
  import EventWeek from '../ui/organisms/EventWeek.svelte';
  import Badge from '../ui/atoms/Badge.svelte';
  import EventChip from '../ui/molecules/EventChip.svelte';
  // Calendar (T-22a): Day, Week, Rows, Month and Schedule views over the synced `events`,
  // colored by profile, with a person filter, past dimming, weekend shading and the
  // week-start setting. Opens to Month.
  // T-22b: tap an event for the event sheet; Add event / tap an empty hour to add (adult
  // mode, via the PIN); unsynced adds and edits show at once; countdown badges, event weather.
  import { collection, query, where } from 'firebase/firestore';
  import { Sparkles } from 'lucide';
  import { onDestroy } from 'svelte';
  import { SvelteSet } from 'svelte/reactivity';
  import EventSheet from '../ui/organisms/EventSheet.svelte';
  import SheetTemplate from '../ui/templates/SheetTemplate.svelte';
  import { writeProposal } from '../app/complete';
  import { screenOwner } from '../app/screen.svelte';
  import {
    isWeekend,
    layoutDay,
    nowOffset,
    rangeFor,
    visible,
    type View,
  } from '../app/calendar-logic';
  import {
    countdownText,
    isCountdown,
    newForm,
    weatherText,
    withProposals,
    type CalEvent,
    type Form,
    type Proposal,
    proposalDoc,
  } from '../app/event-logic';
  import { db } from '../app/firebase';
  import { dtf, weatherIcon } from '../app/format';
  import {
    chipsOn,
    colorOf,
    dayHeader,
    dayStartMs,
    localDate,
    type Chip,
    type Member,
  } from '../app/home-logic';
  import { WEATHER_ICONS } from '../app/icons';
  import { watch } from '../app/listen';
  import { DEFAULT_TIME_ZONE, live } from '../app/live.svelte';
  import { session } from '../app/session.svelte';
  import { sheetEnter, sheetExit, slidePill } from '../app/motion.svelte';

  /** Up to 4 chips per month cell; a 6-week month's shorter cells fit 3 above "+N more". */
  const monthChips = (weeks: number): number => (weeks > 5 ? 3 : 4);
  const longDate = (date: string): string =>
    dtf({
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(`${date}T12:00:00Z`));

  const tz = $derived(live.settings?.timezone ?? DEFAULT_TIME_ZONE);
  const weekStart = $derived(live.settings?.weekStart ?? 'sun');
  let now = $state(Date.now());
  const today = $derived(localDate(now, tz));

  // The phone gets the schedule only: a time grid doesn't fit 390px (T-31).
  const phone = session.layout === 'phone';
  let view = $state<View>(phone ? 'schedule' : 'month');
  // Starts on today in the home time zone; snaps back when settings arrive and at midnight.
  let anchor = $derived(today);
  /** Members switched off in the filter (all on by default). */
  const off = new SvelteSet<string>();

  let members = $state.raw<(Member & { id: string })[]>([]);
  let synced = $state.raw<CalEvent[] | null>(null);
  let unavailable = $state(false);
  let proposals = $state.raw<Proposal[]>([]);
  /** The event sheet: an event's details, or the add/edit form. */
  let sheet = $state.raw<{ event: CalEvent | null; form: Form | null } | null>(null);

  const events = $derived(withProposals(synced ?? [], proposals, tz));
  const byId = $derived(new Map(events.map((e) => [e.id, e])));
  const countdownsCal = $derived(live.settings?.calendarIds?.countdowns);
  const range = $derived(rangeFor(view, anchor, weekStart));
  const colors = $derived(new Map(members.map((m) => [m.memberId, m.color])));
  /** Visible chips for a date (person filter applied). */
  const chips = (date: string): Chip[] =>
    chipsOn(events, date, colors, now, tz).filter((c) => visible(c, off));
  /** Phone chips (T-31): who and where under the title, since color alone names nobody. */
  function subOf(c: Chip): string {
    const e = byId.get(c.id);
    const names = c.memberIds.map((id) => members.find((m) => m.memberId === id)?.name);
    return [names.filter(Boolean).join(', '), e?.location].filter(Boolean).join(' · ');
  }
  /** "In 10 days" on a countdown event's chip; null for the rest. */
  function badgeOf(c: Chip): string | null {
    const e = byId.get(c.id);
    return e && isCountdown(e, countdownsCal) ? countdownText(e, today) : null;
  }

  const monthDays = $derived.by(() => {
    const month = anchor.slice(0, 7);
    const max = monthChips(range.days.length / 7);
    return range.days.map((date) => {
      const all = chips(date);
      return {
        date,
        num: String(Number(date.slice(8))),
        wd: dayHeader(date, '').dow,
        inMonth: date.startsWith(month),
        today: date === today,
        weekend: isWeekend(date),
        chips: all.length > max ? all.slice(0, max) : all,
        more: Math.max(0, all.length - max),
        label: longDate(date).replace(/\s\d+$/, ''), // "Sunday, November"; the visible number follows
      };
    });
  });

  const dayCards = $derived(
    range.days.map((date) => ({ date, ...dayHeader(date, today), chips: chips(date) })),
  );

  const countdowns = $derived(
    events
      .filter((e) => isCountdown(e, countdownsCal) && e.start.slice(0, 10) >= today)
      .sort((a, b) => a.startMs - b.startMs)
      .slice(0, 3) // the eighth slot also holds Add event
      .map((e) => ({ event: e, when: countdownText(e, today) ?? '' })),
  );

  /** Schedule gets a weather column only when some row in the range has weather. */
  const scheduleWeather = $derived(
    events.some((e) => e.weather && e.endMs > dayStartMs(range.days[0] ?? today, tz)),
  );
  const schedule = $derived(
    range.days
      .map((date) => ({
        date,
        today: date === today,
        label: date === today ? `Today · ${longDate(date)}` : longDate(date),
        chips: chips(date),
      }))
      .filter((g) => g.chips.length),
  );

  function scheduleForecast(id: string) {
    const weather = byId.get(id)?.weather;
    return weather
      ? { icon: WEATHER_ICONS[weatherIcon(weather.code)], text: weatherText(weather) }
      : undefined;
  }

  /** Week: 7 day columns. Day: one column, or one per person when ≤ 4 people are on. */
  const gridCols = $derived.by<GridCol[]>(() => {
    const col = (date: string, list: Chip[], key: string, person: GridCol['person']) => ({
      key,
      date,
      ...dayHeader(date, today),
      person,
      weekend: isWeekend(date),
      allDay: list.filter((c) => c.allDay),
      placed: layoutDay(list, date, tz),
      now: date === today ? nowOffset(now, date, tz) : null,
    });
    if (view === 'week') return range.days.map((d) => col(d, chips(d), d, null));

    const date = anchor;
    const all = chips(date);
    const on = members.filter((m) => !off.has(m.memberId));
    if (on.length > 4 || on.length < 2) return [col(date, all, date, null)];
    const cols = on.map((m) =>
      col(
        date,
        all.filter((c) => c.memberIds.includes(m.memberId)),
        m.memberId,
        { name: m.name, color: colorOf(m.color) },
      ),
    );
    const family = all.filter((c) => c.memberIds.length === 0);
    return family.length
      ? [...cols, col(date, family, 'family', { name: 'Family', color: 'family' })]
      : cols;
  });
  const nowText = $derived(dtf({ hour: 'numeric', minute: '2-digit', timeZone: tz }).format(now));

  const tick = setInterval(() => (now = Date.now()), 30_000); // now-line, past chips
  type SavedCalendar = { id: string; name: string; kind: string; writable?: boolean };
  let calendarOptions = $state.raw<SavedCalendar[]>([]);
  const unsubCalendars = watch<SavedCalendar>(
    'ml:calendar-options',
    collection(db, 'calendars'),
    (items) => (calendarOptions = items),
  );

  const unsubMembers = watch<Member>(
    'ml:members',
    query(collection(db, 'members'), where('active', '==', true)),
    (r) => (members = r.sort((a, b) => a.sort - b.sort)),
  );
  onDestroy(() => {
    clearInterval(tick);
    unsubMembers();
    unsubCalendars();
  });

  // Re-query when the range moves earlier. Single-field range (no composite index):
  // everything ending after the first visible day; chipsOn trims per day.
  const from = $derived(dayStartMs(range.days[0] ?? today, tz));
  $effect(() => {
    unavailable = false;
    return watch<CalEvent>(
      'ml:calendar:events',
      query(collection(db, 'events'), where('endMs', '>', from)),
      (r) => (synced = r),
      // Save only the visible range (a day of slack for DST).
      {
        onUnavailable: () => (unavailable = true),
        keep: (e) => e.startMs < dayStartMs(range.days.at(-1) ?? today, tz) + 2 * 86_400_000,
      },
    );
  });
  const unsubProposals = watch<Proposal>(
    'ml:proposals',
    query(collection(db, 'proposedEvents'), where('writeState', 'in', ['pending', 'error'])),
    (r) => (proposals = r),
  );
  onDestroy(unsubProposals);

  function toggle(memberId: string): void {
    if (!off.delete(memberId)) off.add(memberId);
  }

  function openDay(date: string): void {
    anchor = date;
    view = 'day';
  }

  function openEvent(id: string): void {
    const event = byId.get(id);
    if (event) sheet = { event, form: null };
  }

  /** Add needs adult mode: the PIN sheet first when locked. */
  function add(date: string, start?: string): void {
    session.asAdult(() => (sheet = { event: null, form: newForm(date, start) }));
  }
</script>

<ScreenStack class="app-calendar" spacing="compact">
  <DateToolbar
    {phone}
    title={range.title}
    unit={range.unit}
    onprevious={() => (anchor = range.prev)}
    oncurrent={() => (anchor = today)}
    onnext={() => (anchor = range.next)}
    calendar={{
      view,
      members,
      pressed: (memberId) => !off.has(memberId),
      slide: slidePill,
      onselect: (selected) => (view = selected),
      onadd: () => add(view === 'day' ? anchor : today),
      ontoggle: toggle,
    }}
  />

  {#if synced === null && !proposals.length}
    {#if unavailable}<p>Calendar is unavailable.</p>{:else}<DaylightLoader
        label="Loading calendar…"
      />{/if}
  {:else if view === 'month'}
    <MonthGrid title={range.title} days={monthDays} onopen={openDay} />
  {:else if view === 'rows'}
    <EventWeek days={dayCards} label="Week of {range.title}" layout="rows">
      {#snippet event(c)}
        {@render chip(c, true, true)}
      {/snippet}
      {#snippet extra()}
        <CountdownList
          entries={countdowns.map((c) => ({ id: c.event.id, title: c.event.title, when: c.when }))}
          onopen={openEvent}
          onadd={() => add(today)}
        />
      {/snippet}
    </EventWeek>
  {:else if view === 'schedule'}
    <EventSchedule
      title={range.title}
      groups={schedule}
      withWeather={scheduleWeather}
      {phone}
      weatherFor={scheduleForecast}
    >
      {#snippet event(item)}{@render chip(item, false, true)}{/snippet}
    </EventSchedule>
  {:else}
    <TimeGrid
      title={range.title}
      columns={gridCols}
      week={view === 'week'}
      {nowText}
      pending={(id) => !!byId.get(id)?.pending}
      onadd={add}
      onopen={openEvent}
    >
      {#snippet allDay(item)}{@render chip(item, false, false)}{/snippet}
    </TimeGrid>
  {/if}
  {#if sheet}
    <!-- keyed: a sheet reopened while the last one is still leaving is a new sheet, never the
         leaving one resumed with its old form state -->
    {@const event = sheet.event}
    {@const readOnly = calendarOptions.some(
      (cal) => cal.id === event?.calendarId && cal.writable === false,
    )}
    {@const canEdit = event?.source === 'board' && event.calendarId !== 'pending' && !readOnly}
    {@const canNote =
      !!event &&
      !canEdit &&
      !readOnly &&
      !event.pending &&
      !event.calendarId.includes('#holiday@') &&
      event.calendarId !== live.settings?.calendarIds?.meals}
    {#key sheet}
      <SheetTemplate
        variant="event"
        labelledby="event-title"
        {phone}
        enter={sheetEnter}
        leave={sheetExit}
        focus="input, button"
        onactivate={() => screenOwner.claim('sheet')}
        onkeydown={(event) => {
          if (event.key === 'Escape') sheet = null;
        }}
      >
        <EventSheet
          {event}
          form={sheet.form}
          {members}
          {tz}
          {today}
          countdown={!!event && isCountdown(event, countdownsCal)}
          showKida={session.adult}
          {canEdit}
          {canNote}
          calendars={calendarOptions.filter(
            (cal) => ['family', 'person'].includes(cal.kind) && cal.writable !== false,
          )}
          weatherSymbol={event?.weather
            ? WEATHER_ICONS[weatherIcon(event.weather.code)]
            : undefined}
          slide={slidePill}
          onauthorize={(accept) => session.asAdult(accept)}
          onsave={(draft, eventId) => writeProposal(proposalDoc(draft, tz, eventId))}
          onclose={() => (sheet = null)}
        />
      </SheetTemplate>
    {/key}
  {/if}
</ScreenStack>

<!-- A tappable event chip; `badge` adds the countdown badge where there's room. -->
{#snippet chip(c: Chip, time: boolean, badge: boolean)}
  {@const b = badge ? badgeOf(c) : null}
  <EventChip
    mode="button"
    title={c.title}
    time={time ? c.time : undefined}
    subtitle={phone ? subOf(c) : undefined}
    color={c.color}
    past={c.past}
    pending={!!byId.get(c.id)?.pending}
    onopen={() => openEvent(c.id)}
  >
    {#snippet badges()}
      {#if b}<Badge tone="surface" offset class="countdown-badge">{b}</Badge
        >{/if}{#if phone && byId.get(c.id)?.kidaId}<Badge
          tone="surface"
          scale="compact"
          class="kida"
          icon={Sparkles}>KIDA</Badge
        >{/if}
    {/snippet}
  </EventChip>
{/snippet}
