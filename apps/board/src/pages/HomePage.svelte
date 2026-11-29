<script lang="ts">
  import SplitPanels from '../ui/templates/SplitPanels.svelte';
  import Card from '../ui/atoms/Card.svelte';
  import CardHeader from '../ui/molecules/CardHeader.svelte';
  import Text from '../ui/atoms/Text.svelte';
  import ScreenStack from '../ui/templates/ScreenStack.svelte';
  import EventWeek from '../ui/organisms/EventWeek.svelte';
  import EventChip from '../ui/molecules/EventChip.svelte';
  import ChecklistRow from '../ui/molecules/ChecklistRow.svelte';
  import Avatar from '../ui/atoms/Avatar.svelte';
  // Home, the board's resting screen (T-21): rolling week, then Chores and Grocery cards.
  // Reads Firestore listeners only; taps write `completions` and grocery item toggles,
  // which Functions write back to Google (docs/architecture.md §3.2).
  import { collection, limit, query, where } from 'firebase/firestore';
  import { CircleAlert } from 'lucide';
  import { onDestroy } from 'svelte';
  import { SvelteSet } from 'svelte/reactivity';
  import Icon from '../ui/atoms/Icon.svelte';
  import { ChoreDay } from '../app/chore-day.svelte';
  import { isLocal, listItemWrites, toggleItem } from '../app/complete';
  import { db } from '../app/firebase';
  import {
    addDays,
    buildWeek,
    choreCard,
    groceryCard,
    type ChoreRowView,
    type Event,
    type Item,
  } from '../app/home-logic';
  import { watch } from '../app/listen';

  const day = new ChoreDay();

  let events = $state.raw<Event[]>([]);
  let listId = $state<string | null>(null);
  let items = $state.raw<Item[]>([]);
  /** First snapshot in: never claim "empty" while still loading (same as Lists). */
  let groceryLoaded = $state(false);
  /** Grocery items tapped this session, so only they play the check-draw animation. */
  const justDone = new SvelteSet<string>();

  const week = $derived(buildWeek(events, day.members, day.now, day.tz));
  const chores = $derived(
    choreCard(
      day.chores,
      day.routines,
      day.members,
      day.completions,
      day.now,
      day.tz,
      day.justDone,
    ),
  );
  const grocery = $derived(groceryCard(items, day.now, day.tz));

  const subs = [
    watch<{ id: string }>(
      'ml:groceryList',
      query(collection(db, 'lists'), where('kind', '==', 'grocery'), limit(1)),
      (r) => {
        listId = r[0]?.id ?? null;
        if (!r.length) groceryLoaded = true; // no grocery list: empty, not loading
      },
    ),
  ];
  onDestroy(() => subs.forEach((u) => u()));

  // Events re-subscribe when the date rolls over at midnight.
  $effect(() => {
    const date = day.today;
    // Taps are per day; the resting screen never unmounts at midnight.
    justDone.clear();
    const from = Date.parse(`${addDays(date, -1)}T00:00:00Z`); // a day of slack for time zones
    // Single-field range (no composite index); buildWeek trims to the 7 days.
    return watch<Event>(
      'ml:home:events',
      query(collection(db, 'events'), where('endMs', '>', from)),
      (r) => (events = r),
      {
        keep: (e) => e.startMs < from + 9 * 86_400_000, // the 7 days shown, plus slack
      },
    );
  });

  $effect(() => {
    const id = listId;
    if (!id) {
      items = [];
      return;
    }
    return watch<Item>(`ml:items:${id}`, collection(db, `lists/${id}/items`), (r) => {
      items = r;
      groceryLoaded = true;
    });
  });

  // Home is the family's shared surface: a done shared chore shows as its doer, so anyone
  // here may undo it (mayTap passes); Chores and Kid mode hold others to "Already done by".
  function toggleChore(r: ChoreRowView): void {
    void day.toggle(r);
  }

  function toggleGrocery(i: Item): void {
    if (!listId || isLocal(i.id)) return; // still being added to Google (firestore.rules)
    mark(i.id, !i.checked);
    void toggleItem(listId, i.id, !i.checked);
  }

  function mark(key: string, nowDone: boolean): void {
    if (nowDone) justDone.add(key);
    else justDone.delete(key);
  }
</script>

<ScreenStack class="app-home">
  <EventWeek days={week} label="This week">
    {#snippet event(c)}
      <EventChip title={c.title} time={c.time} color={c.color} past={c.past} />
    {/snippet}
  </EventWeek>

  <SplitPanels>
    {#snippet first()}
      <Card element="section" aria-labelledby="chores-title">
        <CardHeader>
          <Text element="h2" variant="card-title" id="chores-title">Chores</Text>
          <Text element="span" variant="meta">{chores.meta}</Text>
        </CardHeader>
        <div class="scroll">
          {#each chores.rows as r (r.key)}
            <ChecklistRow
              title={r.title}
              checked={r.done}
              justChecked={day.justDone.has(r.key)}
              color={r.color}
              checkSide="end"
              ontoggle={() => toggleChore(r)}
            >
              {#snippet before()}
                <Avatar color={r.color} initial={r.initial} />
              {/snippet}
              {#snippet details()}
                {#if day.failed.has(r.key)}
                  <Text element="span" variant="status"
                    ><Icon icon={CircleAlert} />Not saved yet</Text
                  >
                {:else if r.sub}
                  <Text element="span" variant="status">{r.sub}</Text>
                {/if}
              {/snippet}
            </ChecklistRow>
          {:else}
            {#if day.choresLoaded}
              <Text element="p" variant="meta">No chores right now.</Text>
            {/if}
          {/each}
        </div>
      </Card>
    {/snippet}
    {#snippet second()}
      <Card element="section" aria-labelledby="grocery-title">
        <CardHeader>
          <Text element="h2" variant="card-title" id="grocery-title">Grocery</Text>
          <Text element="span" variant="meta" class={{ 'sr-hidden': !groceryLoaded }}
            >{grocery.count} {grocery.count === 1 ? 'item' : 'items'}</Text
          >
        </CardHeader>
        <div class="scroll">
          {#each grocery.aisles as a (a.label)}
            <Text element="h3" variant="group">{a.label}</Text>
            {#each a.items as i (i.id)}
              <ChecklistRow
                title={i.title}
                checked={i.checked}
                justChecked={justDone.has(i.id)}
                ontoggle={() => toggleGrocery(i)}
              >
                {#snippet details()}
                  {#if listItemWrites.failed(i.id, i.writeState)}
                    <Text element="span" variant="status"
                      ><Icon icon={CircleAlert} />Not saved yet</Text
                    >
                  {/if}
                {/snippet}
              </ChecklistRow>
            {/each}
          {:else}
            {#if groceryLoaded}
              <Text element="p" variant="meta"
                >Grocery is empty. Add something from your phone.</Text
              >
            {/if}
          {/each}
        </div>
      </Card>
    {/snippet}
  </SplitPanels>
</ScreenStack>
