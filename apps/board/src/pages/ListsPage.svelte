<script lang="ts">
  import DaylightLoader from '../ui/atoms/DaylightLoader.svelte';
  import Card from '../ui/atoms/Card.svelte';
  import Text from '../ui/atoms/Text.svelte';
  import ScreenStack from '../ui/templates/ScreenStack.svelte';
  import ListPanel from '../ui/organisms/ListPanel.svelte';
  import SegmentedControl from '../ui/molecules/SegmentedControl.svelte';
  import ChecklistRow from '../ui/molecules/ChecklistRow.svelte';
  // Lists (T-24): the Google Tasks lists mirrored to Firestore. Switch lists, add an item,
  // check items off (they sink into a collapsed "Checked · n" group; the board never
  // deletes). Writes go to Firestore; Functions writes them back to Google Tasks.
  import { collection } from 'firebase/firestore';
  import { CircleAlert } from 'lucide';
  import { onDestroy } from 'svelte';
  import { SvelteSet } from 'svelte/reactivity';
  import Icon from '../ui/atoms/Icon.svelte';
  import { addItem, isLocal, listItemWrites, toggleItem } from '../app/complete';
  import { db } from '../app/firebase';
  import type { Item } from '../app/home-logic';
  import { watch } from '../app/listen';
  import { listView, orderLists, type ListDoc } from '../app/lists-logic';
  import { panel, slidePill, TIERS } from '../app/motion.svelte';

  let lists = $state.raw<ListDoc[] | null>(null);
  let listsUnavailable = $state(false);
  let itemsUnavailable = $state(false);
  let picked = $state<string | null>(null);
  const current = $derived<ListDoc | null>(
    lists?.find((l) => l.id === picked) ?? lists?.[0] ?? null,
  );
  /** null until the current list's first snapshot: never claim "empty" while loading. */
  let items = $state.raw<Item[] | null>(null);
  const loaded = $derived(items !== null);
  /** Just-checked items stay among the open rows, drawn checked, until their check has landed
   *  (fast tier) and been seen; then they move to Checked. A moved row is a new element, and a
   *  CSS transition can't run on one, so without this the check never animates. */
  const settling = new SvelteSet<string>();
  const SETTLE_MS = TIERS.fast.enter + TIERS.moderate.enter;
  /** Ids moving to Checked right now: only these rows fade out (moderate exit). A row removed
   *  for any other reason (list switch, leaving the screen, a remote delete) goes at once. */
  const leaving = new SvelteSet<string>();
  function leave(node: Element, id: string, opts: { direction: 'in' | 'out' | 'both' }) {
    return leaving.has(id) ? panel(node, null, opts) : { duration: 0 };
  }
  const view = $derived(
    listView(
      (items ?? []).map((i) => (settling.has(i.id) ? { ...i, checked: false } : i)),
      current?.kind ?? 'family',
    ),
  );
  let showChecked = $state(false);
  let addFailed = $state(false);

  onDestroy(
    watch<Omit<ListDoc, 'id'>>(
      'ml:lists',
      collection(db, 'lists'),
      (r) => (lists = orderLists(r)),
      { onUnavailable: () => (listsUnavailable = true) },
    ),
  );
  // Keyed on the id, so an unrelated update to the lists collection doesn't re-subscribe.
  const currentId = $derived(current?.id ?? null);
  $effect(() => {
    const id = currentId;
    items = null;
    itemsUnavailable = false;
    if (id)
      return watch<Item>(
        `ml:items:${id}`,
        collection(db, `lists/${id}/items`),
        (r) => (items = r),
        { onUnavailable: () => (itemsUnavailable = true) },
      );
    return undefined;
  });

  function pick(id: string): void {
    picked = id;
    showChecked = false;
    addFailed = false;
  }

  function toggle(listId: string, i: Item): void {
    if (isLocal(i.id)) return; // still being added to Google (firestore.rules)
    const checking = !(i.checked || settling.has(i.id));
    settling.delete(i.id);
    if (checking) {
      settling.add(i.id);
      setTimeout(() => {
        leaving.add(i.id);
        settling.delete(i.id);
        setTimeout(() => leaving.delete(i.id), TIERS.moderate.exit + 100);
      }, SETTLE_MS);
    }
    void toggleItem(listId, i.id, checking);
  }

  function add(field: HTMLInputElement): void {
    const title = field.value.trim();
    const id = current?.id;
    if (!title || !id) return;
    field.value = ''; // optimistic: the item appears from the local write at once
    addFailed = false;
    addItem(id, title).catch(() => {
      addFailed = true;
      field.value = title;
    });
  }
</script>

{#snippet itemRow(i: Item, listId: string)}
  <ChecklistRow
    title={i.title}
    checked={i.checked || settling.has(i.id)}
    ontoggle={() => toggle(listId, i)}
    onleave={(node) => leave(node, i.id, { direction: 'out' })}
  >
    {#snippet details()}
      {#if listItemWrites.failed(i.id, i.writeState)}
        <Text element="span" variant="status"><Icon icon={CircleAlert} />Not saved yet</Text>
      {/if}
    {/snippet}
  </ChecklistRow>
{/snippet}

<ScreenStack class="app-lists">
  {#if lists && lists.length > 1}
    <SegmentedControl
      label="List"
      class="list-switch"
      align="start"
      value={current?.id}
      options={lists.map((list) => ({ value: list.id, label: list.title }))}
      slide={slidePill}
      onselect={pick}
    />
  {/if}
  {#if current}
    {@const list = current}
    <ListPanel
      title={list.title}
      grocery={list.kind === 'grocery'}
      {view}
      {loaded}
      unavailable={itemsUnavailable}
      {addFailed}
      {showChecked}
      onadd={add}
      ontogglechecked={() => (showChecked = !showChecked)}
    >
      {#snippet row(item)}{@render itemRow(item, list.id)}{/snippet}
    </ListPanel>
  {:else if lists === null}
    {#if listsUnavailable}<p>Lists are unavailable.</p>{:else}<DaylightLoader
        label="Loading lists…"
      />{/if}
  {:else}
    <Card element="section" empty>
      <Text element="h1" variant="headline">Lists</Text>
      <Text element="p" variant="meta">No lists yet. They appear here once Google Tasks syncs.</Text
      >
    </Card>
  {/if}
</ScreenStack>
