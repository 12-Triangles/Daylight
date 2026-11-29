<script lang="ts">
  import { Bell, Calendar, Check, CircleAlert, CloudSun, House, Inbox, Plus, Star } from 'lucide';
  import { layoutDay } from '../app/calendar-logic';
  import { newForm, type CalEvent } from '../app/event-logic';
  import type { KidRow } from '../app/chores-logic';
  import { groceryCard, type Day, type Item } from '../app/home-logic';
  import { listView } from '../app/lists-logic';
  import { mealWeek, type Meal, type Recipe } from '../app/meals-logic';
  import { settingsView } from '../app/settings-logic';
  import Avatar from '../ui/atoms/Avatar.svelte';
  import Badge from '../ui/atoms/Badge.svelte';
  import Button from '../ui/atoms/Button.svelte';
  import CardLink from '../ui/atoms/CardLink.svelte';
  import Card from '../ui/atoms/Card.svelte';
  import ChoreIcon from '../ui/atoms/ChoreIcon.svelte';
  import Checkbox from '../ui/atoms/Checkbox.svelte';
  import Icon from '../ui/atoms/Icon.svelte';
  import IconButton from '../ui/atoms/IconButton.svelte';
  import DaylightLoader from '../ui/atoms/DaylightLoader.svelte';
  import DaylightRays from '../ui/atoms/DaylightRays.svelte';
  import PinDot from '../ui/atoms/PinDot.svelte';
  import SelectField from '../ui/atoms/SelectField.svelte';
  import SheetHeading from '../ui/atoms/SheetHeading.svelte';
  import Switch from '../ui/atoms/Switch.svelte';
  import Text from '../ui/atoms/Text.svelte';
  import TextArea from '../ui/atoms/TextArea.svelte';
  import TextField from '../ui/atoms/TextField.svelte';
  import AdultLockButton from '../ui/molecules/AdultLockButton.svelte';
  import CardHeader from '../ui/molecules/CardHeader.svelte';
  import ChecklistRow from '../ui/molecules/ChecklistRow.svelte';
  import ChoreMessage from '../ui/molecules/ChoreMessage.svelte';
  import ClockButton from '../ui/molecules/ClockButton.svelte';
  import EmptyState from '../ui/molecules/EmptyState.svelte';
  import FieldRow from '../ui/molecules/FieldRow.svelte';
  import FieldGroup from '../ui/molecules/FieldGroup.svelte';
  import EventChip from '../ui/molecules/EventChip.svelte';
  import PersonPill from '../ui/molecules/PersonPill.svelte';
  import PinKeypad from '../ui/molecules/PinKeypad.svelte';
  import ReleaseList from '../ui/molecules/ReleaseList.svelte';
  import SegmentedControl from '../ui/molecules/SegmentedControl.svelte';
  import SheetActions from '../ui/molecules/SheetActions.svelte';
  import SheetStatus from '../ui/molecules/SheetStatus.svelte';
  import StarCount from '../ui/molecules/StarCount.svelte';
  import Stepper from '../ui/molecules/Stepper.svelte';
  import Tab from '../ui/molecules/Tab.svelte';
  import TimerCard from '../ui/molecules/TimerCard.svelte';
  import TimerDial from '../ui/molecules/TimerDial.svelte';
  import WeatherReadout from '../ui/molecules/WeatherReadout.svelte';
  import AdultMenu from '../ui/organisms/AdultMenu.svelte';
  import DateToolbar from '../ui/organisms/DateToolbar.svelte';
  import PeoplePicker from '../ui/organisms/PeoplePicker.svelte';
  import ChoreColumn from '../ui/organisms/ChoreColumn.svelte';
  import ChoreWeek from '../ui/organisms/ChoreWeek.svelte';
  import KidHeader from '../ui/organisms/KidHeader.svelte';
  import RewardCatalog from '../ui/organisms/RewardCatalog.svelte';
  import ChoreList from '../ui/organisms/ChoreList.svelte';
  import CookingHeader from '../ui/organisms/CookingHeader.svelte';
  import CountdownList from '../ui/organisms/CountdownList.svelte';
  import DayCard from '../ui/organisms/DayCard.svelte';
  import EventFields from '../ui/organisms/EventFields.svelte';
  import EventSheet from '../ui/organisms/EventSheet.svelte';
  import EventSchedule from '../ui/organisms/EventSchedule.svelte';
  import MealWeek from '../ui/organisms/MealWeek.svelte';
  import RecipeCard from '../ui/organisms/RecipeCard.svelte';
  import MonthGrid from '../ui/organisms/MonthGrid.svelte';
  import TimeGrid from '../ui/organisms/TimeGrid.svelte';
  import EventWeek from '../ui/organisms/EventWeek.svelte';
  import IngredientList from '../ui/organisms/IngredientList.svelte';
  import KidTimer from '../ui/organisms/KidTimer.svelte';
  import ListPanel from '../ui/organisms/ListPanel.svelte';
  import NightDim from '../ui/organisms/NightDim.svelte';
  import PairBoardForm from '../ui/organisms/PairBoardForm.svelte';
  import PhotoLibrary from '../ui/organisms/PhotoLibrary.svelte';
  import PhoneChores from '../ui/organisms/PhoneChores.svelte';
  import PhoneGrocery from '../ui/organisms/PhoneGrocery.svelte';
  import TodayAgenda from '../ui/organisms/TodayAgenda.svelte';
  import PhoneTabBar from '../ui/organisms/PhoneTabBar.svelte';
  import PinSheet from '../ui/organisms/PinSheet.svelte';
  import ReviewCard from '../ui/organisms/ReviewCard.svelte';
  import RecipeSteps from '../ui/organisms/RecipeSteps.svelte';
  import SettingsPanel from '../ui/organisms/SettingsPanel.svelte';
  import ScreensaverMedia from '../ui/organisms/ScreensaverMedia.svelte';
  import ScreensaverOverlay from '../ui/organisms/ScreensaverOverlay.svelte';
  import TimerSheet from '../ui/organisms/TimerSheet.svelte';
  import TimerStrip from '../ui/organisms/TimerStrip.svelte';
  import TopBar from '../ui/organisms/TopBar.svelte';
  import UpdateSheet from '../ui/organisms/UpdateSheet.svelte';

  const patterns = {
    Atoms: [
      'Avatar',
      'Badge',
      'Button',
      'Card',
      'CardLink',
      'Checkbox',
      'ChoreIcon',
      'Icon',
      'IconButton',
      'DaylightLoader',
      'DaylightRays',
      'PinDot',
      'SelectField',
      'SheetHeading',
      'Switch',
      'Text',
      'TextArea',
      'TextField',
    ],
    Molecules: [
      'AdultLockButton',
      'CardHeader',
      'ChecklistRow',
      'ChoreMessage',
      'ClockButton',
      'EmptyState',
      'EventChip',
      'FieldGroup',
      'FieldRow',
      'PersonPill',
      'PinKeypad',
      'ReleaseList',
      'SegmentedControl',
      'SheetActions',
      'SheetStatus',
      'StarCount',
      'Stepper',
      'Tab',
      'TimerCard',
      'TimerDial',
      'WeatherReadout',
    ],
    Organisms: [
      'AdultMenu',
      'DateToolbar',
      'ChoreColumn',
      'ChoreList',
      'ChoreWeek',
      'CookingHeader',
      'CountdownList',
      'DayCard',
      'EventFields',
      'EventSchedule',
      'EventSheet',
      'EventWeek',
      'IngredientList',
      'KidHeader',
      'KidTimer',
      'ListPanel',
      'MealWeek',
      'MonthGrid',
      'NightDim',
      'PairBoardForm',
      'PhotoLibrary',
      'PeoplePicker',
      'PhoneChores',
      'PhoneGrocery',
      'PhoneTabBar',
      'PinSheet',
      'RecipeCard',
      'RecipeSteps',
      'ReviewCard',
      'RewardCatalog',
      'ScreensaverMedia',
      'ScreensaverOverlay',
      'SettingsPanel',
      'TimeGrid',
      'TimerSheet',
      'TimerStrip',
      'TodayAgenda',
      'TopBar',
      'UpdateSheet',
    ],
  };

  let pattern = $state('Button');
  let scale = $state('board');
  let theme = $state('day');
  const phone = $derived(scale === 'phone');
  let checked = $state(false);
  let option = $state('week');
  let count = $state(5);
  let place = $state<number | null>(1);
  let expanded = $state(false);
  let dimmed = $state(true);
  let adminSection = $state('review');
  $effect(() => {
    document.documentElement.dataset['theme'] = theme;
    return () => delete document.documentElement.dataset['theme'];
  });

  // Preview interactions read and change only fictional fixtures.
  const date = '2027-01-06';
  const timeZone = 'America/Chicago';
  const starts = '2027-01-06T22:00:00Z';
  const ends = '2027-01-06T23:00:00Z';
  const forecast = { icon: CloudSun, label: 'Partly cloudy', value: '52°' };
  const people = [
    {
      id: 'sample-member',
      memberId: 'sample-member',
      name: 'Rowan',
      color: 'sky',
      isKid: true,
      sort: 0,
    },
  ];
  const tab = { path: '/home', label: 'Home', icon: House };
  const tabs = [
    tab,
    { path: '/calendar', label: 'Calendar', icon: Calendar },
    { path: '/adult/review', label: 'Review', icon: Inbox, count: 2 },
  ];
  const startingDraft = {
    ...newForm(date, '16:00'),
    title: 'Library visit',
    memberIds: ['sample-member'],
  };
  let draft = $state({ ...startingDraft });
  const event: CalEvent = {
    id: 'sample-event',
    calendarId: 'sample-calendar',
    eventId: 'sample-event',
    title: 'Library visit',
    allDay: false,
    start: starts,
    end: ends,
    startMs: Date.parse(starts),
    endMs: Date.parse(ends),
    memberIds: ['sample-member'],
    location: 'Library',
    countdown: true,
  };
  const days: Day[] = [
    {
      date,
      dow: 'Wed',
      num: '6',
      today: true,
      chips: [
        {
          id: event.id,
          title: event.title,
          time: '4:00',
          color: 'sky',
          past: false,
          allDay: false,
          startMs: event.startMs,
          endMs: event.endMs,
          memberIds: event.memberIds,
        },
      ],
    },
  ];
  const weekLabels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const monthFixture = weekLabels.map((wd, index) => ({
    date: `2027-01-${String(index + 4).padStart(2, '0')}`,
    wd,
    num: String(index + 4),
    inMonth: true,
    today: index === 2,
    weekend: index >= 5,
    chips: index === 2 ? (days[0]?.chips ?? []) : [],
    label: wd,
    more: 0,
  }));
  const gridFixture = days.map((day) => ({
    ...day,
    key: day.date,
    weekend: false,
    person: null,
    allDay: [],
    placed: layoutDay(day.chips, day.date, timeZone),
    now: null,
  }));
  const kidRow: KidRow = {
    key: 'sample-chore',
    taskId: 'sample-chore',
    taskType: 'chore',
    memberId: 'sample-member',
    title: 'Water the plants',
    icon: '',
    stars: 2,
    sub: null,
    done: false,
  };
  const column = {
    summaries: [{ text: 'Morning · 2 of 2 done', complete: true }],
    overdue: [],
    partLabel: 'Afternoon',
    routine: [],
    chores: [kidRow],
    allDone: false,
    later: 0,
    empty: false,
  };
  const groceries: Item[] = [
    {
      id: 'sample-apples',
      title: 'Apples',
      aisle: 'Produce',
      checked: false,
      position: '1',
      updatedAt: starts,
    },
    {
      id: 'sample-rice',
      title: 'Rice',
      aisle: 'Pantry',
      checked: true,
      position: '2',
      updatedAt: starts,
    },
  ];
  const ingredients = [
    { item: 'Apples', qty: '2', aisle: 'produce' },
    { item: 'Oats', qty: '1 cup', aisle: 'pantry' },
  ];
  const recipeSteps = ['Slice the apples.', 'Stir in the oats.', 'Bake until golden.'];
  const sampleRecipe: Recipe = {
    recipeId: 'sample-recipe',
    name: 'Baked apples',
    ingredients,
    steps: recipeSteps.join('\n'),
    tags: ['Vegetarian'],
    prepMinutes: 10,
  };
  const sampleMeal: Meal = {
    mealId: 'sample-dinner',
    date,
    slot: 'dinner',
    recipeId: sampleRecipe.recipeId,
    title: sampleRecipe.name,
  };
  const timers = [
    { id: 'sample-oven', name: 'Oven', time: '3:26', paused: false, ringing: false },
    { id: 'sample-tea', name: 'Tea', time: '1:02', paused: true, ringing: false },
    { id: 'sample-rice', name: 'Rice', time: '0:00', paused: false, ringing: true },
  ];
  const samplePhoto =
    'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200"%3E%3Crect width="320" height="200" fill="%2328374a"/%3E%3Ccircle cx="160" cy="100" r="64" fill="%23376cae"/%3E%3C/svg%3E';
  const stay = (event: EventLike) => event.preventDefault();
  type EventLike = Pick<globalThis.Event, 'preventDefault'>;
  const noop = () => {};
</script>

<svelte:head><title>Daylight patterns</title></svelte:head>

<main class="catalog">
  <h1>Daylight patterns</h1>
  <div class="controls">
    <label>
      Pattern
      <select bind:value={pattern}>
        {#each Object.entries(patterns) as [level, names] (level)}
          <optgroup label={level}>
            {#each names as name (name)}<option value={name}>{name}</option>{/each}
          </optgroup>
        {/each}
      </select>
    </label>
    <label>
      Scale
      <select bind:value={scale}>
        <option value="board">Board</option>
        <option value="phone">Phone</option>
      </select>
    </label>
    <label>
      Theme
      <select bind:value={theme}>
        <option value="day">Day</option>
        <option value="night">Night</option>
      </select>
    </label>
  </div>

  <section class="sample" aria-labelledby="sample-title">
    <h2 id="sample-title">{pattern}</h2>
    <div class={['preview', { 'p-main': phone }]} data-scale={scale}>
      {#key pattern}
        {#if pattern === 'Avatar'}
          <div class="examples">
            <Avatar initial="R" color="sky" size={phone ? 'phone' : 'regular'} />
            <Avatar initial="S" color="sage" size="kid" />
          </div>
        {:else if pattern === 'Badge'}
          <div class="examples">
            <Badge icon={Star}>Today</Badge>
            <Badge tone="surface" scale="compact">2</Badge>
            <Badge scale="lag">Syncing</Badge>
          </div>
        {:else if pattern === 'Button'}
          <div class="examples">
            <Button {phone}>Done</Button>
            <Button {phone} appearance="primary">Save</Button>
            <Button {phone} disabled>Saving</Button>
          </div>
        {:else if pattern === 'Card'}
          <Card element="section" variant={phone ? 'phone' : 'board'} aria-label="Sample card">
            <Text element="h3" variant={phone ? 'phone-title' : 'card-title'}>Today</Text>
            <Text element="p" variant={phone ? 'phone-body' : 'meta'}>Two sample events.</Text>
          </Card>
        {:else if pattern === 'CardLink'}
          <CardLink href="/calendar" onclick={stay}>Week</CardLink>
        {:else if pattern === 'Checkbox'}
          <div class="examples">
            <Checkbox checked={false} size={phone ? 'phone' : 'regular'} />
            <Checkbox checked color="sky" size={phone ? 'phone' : 'kid'} />
          </div>
        {:else if pattern === 'ChoreIcon'}
          <div class="examples">
            <ChoreIcon color="sky" icon={Star} /><ChoreIcon color="sage" icon={Check} kid />
          </div>
        {:else if pattern === 'Icon'}
          <div class="examples"><Icon icon={Bell} /><Icon icon={Check} /><Icon icon={Star} /></div>
        {:else if pattern === 'IconButton'}
          <IconButton icon={Plus} variant={phone ? 'phone-add' : 'board'} aria-label="Add item" />
        {:else if pattern === 'DaylightLoader'}
          <DaylightLoader label="Loading calendar…" />
        {:else if pattern === 'DaylightRays'}
          <!-- The reversed mark is drawn for the screensaver's dark frame. -->
          <div class="stage"><DaylightRays /></div>
        {:else if pattern === 'PinDot'}
          <div class="examples"><PinDot filled /><PinDot /><PinDot /><PinDot /></div>
        {:else if pattern === 'SelectField'}
          <SelectField value="sky" aria-label="Sample color">
            <option value="sky">Sky</option><option value="sage">Sage</option>
          </SelectField>
        {:else if pattern === 'SheetHeading'}
          <SheetHeading id="sample-sheet-heading">Add an event</SheetHeading>
        {:else if pattern === 'Switch'}
          <Switch {checked} onchange={(value) => (checked = value)} aria-label="Keep screen on" />
        {:else if pattern === 'Text'}
          <Text element="h3" variant={phone ? 'phone-headline' : 'headline'}>Today</Text>
          <Text element="p" variant={phone ? 'phone-body' : 'meta'}
            >Two events on the calendar.</Text
          >
        {:else if pattern === 'TextArea'}
          <TextArea aria-label="Notes" value="Bring a reusable bag." rows={2} />
        {:else if pattern === 'TextField'}
          <TextField
            variant={phone ? 'phone' : 'default'}
            aria-label="Title"
            value="Library visit"
          />
        {:else if pattern === 'AdultLockButton'}
          <div class="examples">
            <AdultLockButton unlocked={false} /><AdultLockButton unlocked />
          </div>
        {:else if pattern === 'CardHeader'}
          <CardHeader {phone}>
            <Text element="h3" variant={phone ? 'phone-title' : 'card-title'}>Grocery</Text>
            <Text element="span" variant="meta">2 to get</Text>
          </CardHeader>
        {:else if pattern === 'ChecklistRow'}
          <ChecklistRow
            title="Water the plants"
            {checked}
            density={phone ? 'phone' : 'regular'}
            ontoggle={() => (checked = !checked)}
          />
        {:else if pattern === 'ChoreMessage'}
          <ChoreMessage complete>Morning · 2 of 2 done</ChoreMessage>
          <ChoreMessage color="sky">Nothing today</ChoreMessage>
        {:else if pattern === 'ClockButton'}
          <ClockButton clock="4:00" date="Wed, Jan 6" showDate={!phone} />
        {:else if pattern === 'EmptyState'}
          <EmptyState title="Grocery" {phone} />
        {:else if pattern === 'EventChip'}
          <div class="examples">
            <EventChip title="Library visit" color="sky" time="4:00" />
            <EventChip title="Walk" color="sage" pending mode="button" onopen={noop} />
          </div>
        {:else if pattern === 'FieldGroup'}
          <FieldGroup element="form" {phone} onsubmit={stay}>
            <TextField aria-label="Sample list item" />
            <Button type="submit" {phone}>Add</Button>
          </FieldGroup>
        {:else if pattern === 'FieldRow'}
          <FieldRow element="div" first>
            <span class="set-label" id="sample-switch-label">Keep screen on</span>
            <Switch
              {checked}
              onchange={(value) => (checked = value)}
              aria-labelledby="sample-switch-label"
            />
          </FieldRow>
        {:else if pattern === 'PersonPill'}
          <PersonPill
            name="Rowan"
            color="sky"
            pressed={checked}
            ontoggle={() => (checked = !checked)}
          />
        {:else if pattern === 'PinKeypad'}
          <PinKeypad onpress={noop} oncancel={noop} ondelete={noop} />
        {:else if pattern === 'SegmentedControl'}
          <SegmentedControl
            label="Calendar view"
            options={[
              { value: 'week', label: 'Week' },
              { value: 'month', label: 'Month' },
            ]}
            value={option}
            onselect={(value) => (option = value)}
          />
        {:else if pattern === 'ReleaseList'}
          <ReleaseList
            current="1.2.0"
            releases={[
              { version: '1.2.0', notes: ['Release notes in the adult menu'] },
              { version: '1.1.0', notes: ['Reduce motion', 'Chores on Home'] },
            ]}
          />
        {:else if pattern === 'SheetActions'}
          <SheetActions full
            ><Button>Cancel</Button><Button appearance="primary">Save</Button></SheetActions
          >
        {:else if pattern === 'SheetStatus'}
          <SheetStatus text="Not saved yet" icon={CircleAlert} />
        {:else if pattern === 'StarCount'}
          <div class="examples">
            <StarCount value={8} /><StarCount value={2} variant="kid-row" />
          </div>
        {:else if pattern === 'Stepper'}
          <Stepper
            value={String(count)}
            lessLabel="Decrease"
            moreLabel="Increase"
            onless={() => count--}
            onmore={() => count++}
          />
        {:else if pattern === 'Tab'}
          <Tab option={tab} current {phone} follow={stay} />
        {:else if pattern === 'TimerCard'}
          <TimerCard
            name="Tea"
            time="1:02"
            paused={checked}
            onplaypause={() => (checked = !checked)}
            onremove={noop}
          />
        {:else if pattern === 'TimerDial'}
          <TimerDial color="sky" time="3:26" share={0.65} />
        {:else if pattern === 'WeatherReadout'}
          <WeatherReadout weather={forecast} variant={phone ? 'phone' : 'board'} />
        {:else if pattern === 'AdultMenu'}
          <AdultMenu
            section={adminSection}
            {phone}
            expiresAt={null}
            pending={2}
            onselect={(value) => (adminSection = value)}
          >
            <Text element="p" variant="meta">Two sample items are waiting.</Text>
          </AdultMenu>
        {:else if pattern === 'DateToolbar'}
          <DateToolbar
            {phone}
            title="January 6 – 19"
            unit="2 weeks"
            onprevious={noop}
            oncurrent={noop}
            onnext={noop}
            calendar={{
              view: 'schedule',
              members: people,
              pressed: () => checked,
              onselect: noop,
              onadd: noop,
              ontoggle: () => (checked = !checked),
            }}
          />
        {:else if pattern === 'ChoreColumn'}
          <ChoreColumn
            person={{ id: 'sample-kid', name: 'Rowan', color: 'sky', stars: 8, ticking: false }}
            onenter={noop}
            onrewards={noop}
            rewardsOpen={checked}
          >
            <ChoreMessage complete>Morning · 2 of 2 done</ChoreMessage>
          </ChoreColumn>
        {:else if pattern === 'ChoreList'}
          <ChoreList
            {column}
            color="sky"
            layout={phone ? 'compact' : 'column'}
            justDone={new Set()}
            iconFor={() => Star}
            notice={() => undefined}
            ontoggle={noop}
          />
        {:else if pattern === 'ChoreWeek'}
          <ChoreWeek
            days={monthFixture.map((day) => ({ date: day.date, label: day.wd, today: day.today }))}
            people={[
              {
                id: 'sample-kid',
                name: 'Rowan',
                color: 'sky',
                week: monthFixture.map((day) => ({
                  date: day.date,
                  today: day.today,
                  kind: day.today ? 'partial' : 'full',
                  done: 1,
                  assigned: day.today ? 2 : 1,
                })),
              },
            ]}
          />
        {:else if pattern === 'CookingHeader'}
          <CookingHeader
            title="Baked apples"
            keepOn={checked}
            onkeep={(value) => (checked = value)}
            ontimer={noop}
            ondone={noop}
          />
        {:else if pattern === 'CountdownList'}
          <CountdownList
            entries={[{ id: event.id, title: event.title, when: 'Today' }]}
            onopen={noop}
            onadd={noop}
          />
        {:else if pattern === 'DayCard'}
          <DayCard weekday="Wed" date="6" today
            ><EventChip title="Library visit" color="sky" time="4:00" /></DayCard
          >
        {:else if pattern === 'EventFields'}
          <EventFields
            form={draft}
            members={people}
            onchange={(patch) => (draft = { ...draft, ...patch })}
          />
        {:else if pattern === 'EventSchedule'}
          <EventSchedule
            title="Upcoming"
            groups={days.map((day) => ({ ...day, label: 'Today · Wednesday, January 6' }))}
            withWeather
            {phone}
            weatherFor={() => ({ icon: CloudSun, text: '52° / 45° · 10% rain' })}
          >
            {#snippet event(chip)}
              <EventChip title={chip.title} color={chip.color} mode="button" onopen={noop} />
            {/snippet}
          </EventSchedule>
        {:else if pattern === 'EventSheet'}
          <EventSheet
            {event}
            members={people}
            tz={timeZone}
            today={date}
            countdown
            canEdit
            onauthorize={(accept) => accept()}
            onsave={async () => {}}
            onclose={noop}
          />
        {:else if pattern === 'EventWeek'}
          <EventWeek {days} label="Sample week" layout="rows">
            {#snippet event(chip)}<EventChip
                title={chip.title}
                color={chip.color}
                time={chip.time}
              />{/snippet}
          </EventWeek>
        {:else if pattern === 'IngredientList'}
          <IngredientList {ingredients} />
        {:else if pattern === 'KidHeader'}
          <KidHeader name="Rowan" color="sky" stars={8} ticking={false} loaded onexit={noop} />
        {:else if pattern === 'KidTimer'}
          <KidTimer
            color="sky"
            minutes={count}
            time="3:26"
            running={checked}
            over={false}
            share={0.65}
            resetDisabled={!checked}
            onminutes={(value) => (count = value)}
            onstartpause={() => (checked = !checked)}
            onreset={() => (checked = false)}
          />
        {:else if pattern === 'ListPanel'}
          <ListPanel
            title="Grocery"
            grocery
            view={listView(groceries, 'grocery')}
            loaded
            addFailed={false}
            showChecked={expanded}
            onadd={noop}
            ontogglechecked={() => (expanded = !expanded)}
          >
            {#snippet row(item)}
              <ChecklistRow title={item.title} checked={item.checked} ontoggle={noop} />
            {/snippet}
          </ListPanel>
        {:else if pattern === 'MealWeek'}
          <MealWeek
            title="January 4 – 10"
            heads={monthFixture.map((day) => ({ ...day, dow: day.wd }))}
            rows={mealWeek(
              [sampleMeal],
              monthFixture.map((day) => day.date),
              new Map([[sampleRecipe.recipeId, sampleRecipe]]),
            )}
            people={new Map()}
            selected={sampleMeal.mealId}
            whenLabel={() => 'Tonight'}
            onpick={noop}
          />
        {:else if pattern === 'MonthGrid'}
          <MonthGrid title="January 2027" days={monthFixture} onopen={noop} />
        {:else if pattern === 'NightDim'}
          <div class="stage">
            <Button onclick={() => (dimmed = !dimmed)}
              >{dimmed ? 'Wake screen' : 'Dim screen'}</Button
            >
            {#if dimmed}<NightDim onwake={() => (dimmed = false)} />{/if}
          </div>
        {:else if pattern === 'PairBoardForm'}
          <PairBoardForm
            onpair={async () => ({ ok: false, text: 'That code is only a sample.' })}
          />
        {:else if pattern === 'PhotoLibrary'}
          <PhotoLibrary
            photos={['#7ccff2', '#f5a3c2', '#b8e0b0', '#f6d58e'].map((fill, i) => ({
              id: `p${i}`,
              url: `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="4" height="3"><rect width="4" height="3" fill="${fill}"/></svg>`)}`,
            }))}
            progress={null}
            result={{ ok: true, text: 'Added 2 photos.' }}
            onadd={() => undefined}
            ondelete={() => undefined}
          />
        {:else if pattern === 'PeoplePicker'}
          <PeoplePicker
            members={people}
            {phone}
            label="Who"
            pressed={() => checked}
            ontoggle={() => (checked = !checked)}
          />
        {:else if pattern === 'PhoneChores'}
          <PhoneChores
            kids={people.map((kid) => ({ kid, summary: { text: 'All done', done: true } }))}
          />
        {:else if pattern === 'PhoneGrocery'}
          <PhoneGrocery
            grocery={groceryCard(groceries, Date.parse(starts), timeZone)}
            loaded
            canAdd
            addFailed={false}
            failed={() => false}
            onadd={noop}
            ontoggle={noop}
            follow={stay}
          />
        {:else if pattern === 'PhoneTabBar'}
          <PhoneTabBar options={tabs} selected={tab.path} follow={stay} />
        {:else if pattern === 'PinSheet'}
          <PinSheet onclosed={noop} onunlock={async () => 'wrong'} />
        {:else if pattern === 'RecipeCard'}
          <RecipeCard
            meal={{ id: sampleMeal.mealId, name: sampleRecipe.name, when: 'Tonight' }}
            recipe={sampleRecipe}
            steps={recipeSteps}
            missingCount={2}
            addDisabled={false}
            addFailed={false}
            groceryMessage=""
            onexpand={noop}
            onadd={noop}
          />
        {:else if pattern === 'RecipeSteps'}
          <RecipeSteps
            steps={recipeSteps}
            cooking={!phone}
            {place}
            onselect={(value) => (place = place === value ? null : value)}
          />
        {:else if pattern === 'ReviewCard'}
          <ReviewCard
            card={{
              item: {
                id: 'sample-proposal',
                sourceSnippet: 'Could we move the library visit to 4 PM?',
              },
              title: 'Change “Library visit”',
              source: { kind: 'email', text: 'Email · 2 h ago' },
              rows: [{ label: 'When', before: '3:00 PM', value: '4:00 PM' }],
              sure: 'Fairly sure',
              state: 'open',
              note: false,
              editable: true,
            }}
            members={people}
            people={new Map(people.map((person) => [person.id, person]))}
            edit={null}
            canSave={false}
            failed={false}
            {phone}
            onform={noop}
            onitem={noop}
            onapprove={noop}
            oncancel={noop}
            onedit={noop}
            onreject={noop}
          />
        {:else if pattern === 'RewardCatalog'}
          <RewardCatalog
            rewards={[
              {
                rewardId: 'sample-reward',
                title: 'Choose a book',
                starCost: 5,
                eligibleMembers: [],
              },
            ]}
            color="sky"
            stars={8}
            iconFor={() => Star}
            onredeem={noop}
          />
        {:else if pattern === 'ScreensaverMedia'}
          <div class="stage">
            <ScreensaverMedia photos={[{ id: 'sample-photo', url: samplePhoto }]} />
          </div>
        {:else if pattern === 'ScreensaverOverlay'}
          <div class="stage">
            <ScreensaverOverlay clock="4:00" date="Wednesday, January 6" weather={forecast} />
          </div>
        {:else if pattern === 'SettingsPanel'}
          <SettingsPanel
            view={settingsView(null, people, [])}
            layout={phone ? 'phone' : 'board'}
            paused={false}
            pauseLabel=""
            pairCode="ABC123"
            motionOff={checked}
            installMode="prompt"
            zipError=""
            failed={() => false}
            ownerOf={() => null}
            setColor={noop}
            stepSleep={noop}
            pause={noop}
            setFlag={noop}
            stepMinutes={noop}
            setWeekStart={noop}
            onweather={noop}
            onclearzip={noop}
            ontest={noop}
            onmotion={(off) => (checked = off)}
            oninstall={noop}
          />
        {:else if pattern === 'TimeGrid'}
          <TimeGrid
            title="Wednesday, January 6"
            columns={gridFixture}
            week={false}
            nowText="4:00 PM"
            pending={() => false}
            onadd={noop}
            onopen={noop}
          >
            {#snippet allDay(chip)}
              <EventChip title={chip.title} color={chip.color} mode="button" onopen={noop} />
            {/snippet}
          </TimeGrid>
        {:else if pattern === 'TimerSheet'}
          <TimerSheet
            min={1}
            max={90}
            presets={[5, 10, 15, 20]}
            full={false}
            onstart={noop}
            onclose={noop}
          />
        {:else if pattern === 'TimerStrip'}
          <TimerStrip cards={timers} onplaypause={noop} onremove={noop} />
        {:else if pattern === 'TodayAgenda'}
          <TodayAgenda
            events={days.flatMap((day) => day.chips)}
            nowAt={0}
            clock="3:55"
            subtitle={() => 'Rowan · Library'}
            kida={() => false}
            follow={stay}
          />
        {:else if pattern === 'TopBar'}
          <TopBar
            {phone}
            options={tabs}
            selected={tab.path}
            date="Wednesday, January 6"
            clock="4:00"
            weather={forecast}
            follow={stay}
          />
        {:else if pattern === 'UpdateSheet'}
          <UpdateSheet
            releases={[{ version: '1.2.3', notes: ['Sample release note.'] }]}
            onskip={noop}
            onapply={noop}
          />
        {/if}
      {/key}
    </div>
  </section>
</main>

<style>
  .catalog {
    height: 100dvh;
    overflow: auto;
    padding: var(--s-2);
  }

  .catalog > h1 {
    font-size: var(--t-l);
  }

  .controls,
  .examples {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--s-2);
  }

  .controls {
    margin: var(--s-2) 0 var(--s-3);
  }

  .controls label {
    display: grid;
    gap: var(--s-1);
    font-size: var(--p-s);
  }

  .controls select {
    min-height: var(--p-hit);
    padding-inline: var(--s-1);
    font: inherit;
    color: var(--ink);
    background: var(--surface);
    border: 0;
    border-radius: var(--r-chip);
  }

  .sample > h2 {
    margin-bottom: var(--s-2);
    font-size: var(--t-s);
  }

  .preview {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--s-2);
    overflow: auto;
    padding: var(--s-2);
    background: var(--ground);
    border-radius: var(--r-card);
  }

  .preview[data-scale='phone'] {
    max-width: var(--catalog-phone-width);
    --list-panel-flex: none;
    --list-columns: 1;
    --list-checked-max: none;
  }

  .stage {
    position: relative;
    transform: translateZ(0); /* Contain fixed overlays inside the preview. */
    width: 100%;
    min-height: calc(6 * var(--s-6));
    background: var(--frame);
    overflow: hidden;
  }
</style>
