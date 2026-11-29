<script lang="ts">
  import PhoneChores from '../ui/organisms/PhoneChores.svelte';
  import PhoneGrocery from '../ui/organisms/PhoneGrocery.svelte';
  import TodayAgenda from '../ui/organisms/TodayAgenda.svelte';
  import CardHeader from '../ui/molecules/CardHeader.svelte';
  import Text from '../ui/atoms/Text.svelte';
  import ScreenStack from '../ui/templates/ScreenStack.svelte';
  import IconButton from '../ui/atoms/IconButton.svelte';
  import Button from '../ui/atoms/Button.svelte';
  // Phone Today (T-31, design brief "Phone", design/mocks/phone-home.html; the date and weather
  // moved to the top bar in T-51): today's agenda with a now line, a chores line per person,
  // Grocery with an add field, and one banner at the top: add to Home Screen (T-52), else the
  // alerts card (turning on push). Adults only, so KIDA badges show.
  import { collection, limit, query, where } from 'firebase/firestore';
  import { Bell, Share, Smartphone, X } from 'lucide';
  import { onDestroy } from 'svelte';
  import Icon from '../ui/atoms/Icon.svelte';
  import { panel, pushFollowing } from '../app/motion.svelte';
  import { ChoreDay } from '../app/chore-day.svelte';
  import { kidColumn, showsColumn } from '../app/chores-logic';
  import { addItem, listItemWrites, toggleItem } from '../app/complete';
  import { db } from '../app/firebase';
  import { clockText } from '../app/format';
  import { addDays, chipsOn, groceryCard, type Event, type Item } from '../app/home-logic';
  import { watch } from '../app/listen';
  import { kidSummary, nowIndex } from '../app/phone-logic';
  import { alertsCard, type AlertsCard } from '../app/push-logic';
  import { dismissInstall, install, promptInstall } from '../app/install.svelte';
  import { link } from '../app/router.svelte';

  type PhoneEvent = Event & { kidaId?: string; location?: string };

  const day = new ChoreDay();
  const tz = $derived(day.tz);
  const now = $derived(day.now);
  const today = $derived(day.today);
  const members = $derived(day.members);

  let events = $state.raw<PhoneEvent[]>([]);
  let listId = $state<string | null>(null);
  let items = $state.raw<Item[] | null>(null);
  let addFailed = $state(false);
  let alerts = $state<AlertsCard>('none');
  let alertsBusy = $state(false);

  const names = $derived(new Map(members.map((m) => [m.memberId, m.name])));
  const byId = $derived(new Map(events.map((e) => [`${e.calendarId}_${e.eventId}`, e])));
  const agenda = $derived(
    chipsOn(events, today, new Map(members.map((m) => [m.memberId, m.color])), now, tz),
  );
  const nowAt = $derived(nowIndex(agenda, now));
  // Same rule as the board's Chores (T-50): every kid, plus each adult with something today.
  const kids = $derived(
    members
      .map((k) => ({
        kid: k,
        col: kidColumn(k, members, day.chores, day.routines, day.completions, now, tz),
      }))
      .filter(({ kid, col }) => showsColumn(kid, col))
      .map(({ kid, col }) => ({ kid, summary: kidSummary(col) })),
  );
  const grocery = $derived(groceryCard(items ?? [], now, tz));

  const subs = [
    watch<{ id: string }>(
      'ml:groceryList',
      query(collection(db, 'lists'), where('kind', '==', 'grocery'), limit(1)),
      (r) => {
        listId = r[0]?.id ?? null;
        if (!r.length) items = [];
      },
    ),
  ];
  onDestroy(() => subs.forEach((u) => u()));

  $effect(() => {
    const from = Date.parse(`${addDays(today, -1)}T00:00:00Z`); // a day of slack for time zones
    return watch<PhoneEvent>(
      'ml:phone:events',
      query(collection(db, 'events'), where('endMs', '>', from)),
      (r) => (events = r),
      { keep: (e) => e.startMs < from + 3 * 86_400_000 }, // today, plus slack
    );
  });

  $effect(() => {
    const id = listId;
    if (!id) return undefined;
    return watch<Item>(`ml:items:${id}`, collection(db, `lists/${id}/items`), (r) => (items = r));
  });

  // push.ts (and FCM with it) loads only here, so the board build never runs it.
  void import('../app/push').then(async (p) => {
    const env = await p.pushEnv();
    alerts = alertsCard(env);
    // Already allowed: re-register quietly, since FCM tokens rotate.
    if (env.hasKey && env.supported && env.permission === 'granted') {
      p.enablePush(false).catch(() => undefined);
    }
  });

  async function turnOn(): Promise<void> {
    alertsBusy = true;
    try {
      const p = await import('../app/push');
      const permission = await p.enablePush(true);
      alerts = permission === 'denied' ? 'blocked' : permission === 'granted' ? 'none' : 'ask';
    } catch {
      alerts = 'ask'; // offline or FCM refused; the button stays for another try
    } finally {
      alertsBusy = false;
    }
  }

  async function dismiss(): Promise<void> {
    (await import('../app/push')).dismissAlerts();
    alerts = 'none';
  }

  function toggle(i: Item): void {
    if (!listId) return;
    void toggleItem(listId, i.id, !i.checked);
  }

  function add(field: HTMLInputElement): void {
    const title = field.value.trim();
    if (!title || !listId) return;
    field.value = '';
    addFailed = false;
    addItem(listId, title).catch(() => {
      addFailed = true;
      field.value = title;
    });
  }

  function sub(id: string): string {
    const e = byId.get(id);
    const who = (e?.memberIds ?? []).map((m) => names.get(m)).filter(Boolean);
    return [who.join(', '), e?.location].filter(Boolean).join(' · ');
  }
</script>

<ScreenStack class="p-today">
  <!-- The date and weather live in the top bar (T-51). -->
  <h1 class="sr-only">Today</h1>

  <!-- One banner slot: a leaving and an arriving banner cross-fade in one grid cell. -->
  <div class="p-banner-slot" use:pushFollowing>
    {#if install.banner && (install.mode === 'ios' || alerts === 'none')}
      <!-- T-52: iOS must install before push works, so install comes first there; Chrome has push
         in a tab, so Turn on alerts comes first and the install banner after it. -->
      <section class="p-card p-alerts" aria-labelledby="install-title" in:panel out:panel>
        <CardHeader phone flush>
          <Text element="h2" variant="phone-title" id="install-title"
            ><Icon icon={Smartphone} />Add to Home Screen</Text
          >
          <IconButton variant="phone" icon={X} aria-label="Dismiss" onclick={dismissInstall} />
        </CardHeader>
        {#if install.mode === 'ios'}
          <Text element="p" variant="phone-body">
            To get alerts on this iPhone, tap <Icon icon={Share} /><span class="sr-only">Share</span
            >
            in Safari, then Add to Home Screen, and open Daylight from there.
          </Text>
        {:else}
          <Text element="p" variant="phone-body"
            >Open Daylight from your home screen, like an app.</Text
          >
          <Button type="button" phone onclick={promptInstall}>Install</Button>
        {/if}
      </section>
    {:else if alerts !== 'none'}
      <section class="p-card p-alerts" aria-labelledby="alerts-title" in:panel out:panel>
        <CardHeader phone flush>
          <Text element="h2" variant="phone-title" id="alerts-title"
            ><Icon icon={Bell} />Alerts</Text
          >
          <IconButton variant="phone" icon={X} aria-label="Dismiss" onclick={dismiss} />
        </CardHeader>
        {#if alerts === 'blocked'}
          <Text element="p" variant="phone-body">
            Alerts are blocked for Daylight. Allow notifications for this site in your browser’s
            settings.
          </Text>
        {:else}
          <Text element="p" variant="phone-body"
            >Get a push on this phone when Daylight needs an adult.</Text
          >
          <Button type="button" phone disabled={alertsBusy} onclick={turnOn}>Turn on alerts</Button>
        {/if}
      </section>
    {/if}
  </div>

  <TodayAgenda
    events={agenda}
    {nowAt}
    clock={clockText(new Date(now), tz)}
    subtitle={sub}
    kida={(id) => !!byId.get(id)?.kidaId}
    follow={link}
  />

  {#if kids.length}<PhoneChores {kids} />{/if}

  <PhoneGrocery
    {grocery}
    loaded={!!items}
    canAdd={!!listId}
    {addFailed}
    failed={(item) => listItemWrites.failed(item.id, item.writeState)}
    onadd={add}
    ontoggle={toggle}
    follow={link}
  />
</ScreenStack>

<style>
  /* T-52: Today's one banner slot; a leaving and an arriving banner overlap in one cell */
  .p-banner-slot {
    display: grid;
  }

  .p-banner-slot > * {
    grid-area: 1 / 1;
  }

  .p-banner-slot:empty {
    display: none;
  }

  /* The notice keeps its own surface on the element with local enter and exit transitions. */
  .p-alerts {
    background: var(--surface);
    border-radius: var(--p-r-card);
    box-shadow: var(--shadow-card);
    padding: var(--s-2);
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--gap-col);
  }
</style>
