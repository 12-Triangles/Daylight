<script module lang="ts">
  export const loadPatternCatalog = import.meta.env.DEV
    ? () => import('../pages/PatternCatalogPage.svelte')
    : undefined;
</script>

<script lang="ts">
  import DaylightLoader from '../ui/atoms/DaylightLoader.svelte';
  // App shell: board top bar (tabs, weather, clock, lock) or the phone tab bar, the access
  // gates (pairing, sign-in), the routes, the board's 2-minute idle return to Home and the
  // screensaver after N idle minutes (T-28b photos, T-46 switch and pause),
  // and the kitchen timers from the clock (T-47).
  import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
  import { SvelteSet } from 'svelte/reactivity';
  import { Calendar as CalendarIcon, House, Inbox, List } from 'lucide';
  import PhoneTabBar from '../ui/organisms/PhoneTabBar.svelte';
  import TopBar from '../ui/organisms/TopBar.svelte';
  import ScreenStack from '../ui/templates/ScreenStack.svelte';
  import SheetTemplate from '../ui/templates/SheetTemplate.svelte';
  import BoardShell from '../ui/templates/BoardShell.svelte';
  import PhoneShell from '../ui/templates/PhoneShell.svelte';
  import AdultMenu from '../ui/organisms/AdultMenu.svelte';
  import CalendarPage from '../pages/CalendarPage.svelte';
  import ChoresPage from '../pages/ChoresPage.svelte';
  import CookingPage from '../pages/CookingPage.svelte';
  import HomePage from '../pages/HomePage.svelte';
  import KidPage from '../pages/KidPage.svelte';
  import ListsPage from '../pages/ListsPage.svelte';
  import MealsPage from '../pages/MealsPage.svelte';
  import PairingPage from '../pages/PairingPage.svelte';
  import PhoneTodayPage from '../pages/PhoneTodayPage.svelte';
  import PinSheet from '../ui/organisms/PinSheet.svelte';
  import ScreensaverTemplate from '../ui/templates/ScreensaverTemplate.svelte';
  import ScreensaverMedia from '../ui/organisms/ScreensaverMedia.svelte';
  import ScreensaverOverlay from '../ui/organisms/ScreensaverOverlay.svelte';
  import NightDim from '../ui/organisms/NightDim.svelte';
  import EmptyState from '../ui/molecules/EmptyState.svelte';
  import ReleaseNotesPage from '../pages/ReleaseNotesPage.svelte';
  import ReviewPage from '../pages/ReviewPage.svelte';
  import SettingsPage from '../pages/SettingsPage.svelte';
  import SignInPage from '../pages/SignInPage.svelte';
  import TimerSheet from '../ui/organisms/TimerSheet.svelte';
  import TimerStrip from '../ui/organisms/TimerStrip.svelte';
  import UpdateSheet from '../ui/organisms/UpdateSheet.svelte';
  import { isRinging, MAX_MINUTES, MAX_TIMERS, MIN_MINUTES, PRESETS } from './clock-timers';
  import { chime, timers, unlockAudio } from './timers.svelte';
  import { clockText, dtf, inSleepWindow, lagText, shortDate, weatherIcon } from './format';
  import { db } from './firebase';
  import { WEATHER_ICONS } from './icons';
  import { watch } from './listen';
  import { DEFAULT_IDLE_SECONDS, DEFAULT_TIME_ZONE, live } from './live.svelte';
  import { link, navigate, route } from './router.svelte';
  import { session } from './session.svelte';
  import { idleReturn, screensaverRuns, updateAllowed } from './screen-logic';
  import { PAGE_EVERY_MS } from './saver-logic';
  import { screenOwner } from './screen.svelte';
  import { editsSince, effectiveSettings, saverChoice, type Edit } from './settings-logic';
  import { panel, pushFollowing, sheetEnter, sheetExit, slidePill, TIERS } from './motion.svelte';
  import { applyUpdate, skipUpdate, update } from './update.svelte';
  import { clockOf, timeLeft } from './timer-logic';

  const BOARD_TABS = [
    { path: '/home', label: 'Home' },
    { path: '/calendar', label: 'Calendar' },
    { path: '/chores', label: 'Chores' },
    { path: '/lists', label: 'Lists' },
    { path: '/meals', label: 'Meals' },
  ];
  // Phone (T-31): Today is its own screen; Calendar, Lists and Review are the board's, drawn at
  // phone scale by the `.p-main` token remap in styles/tokens.css.
  const PHONE_TABS = [
    { path: '/home', label: 'Today', title: 'Home', icon: House },
    { path: '/calendar', label: 'Calendar', title: 'Calendar', icon: CalendarIcon },
    { path: '/lists', label: 'Lists', title: 'Lists', icon: List },
    { path: '/adult/review', label: 'Review', title: 'Review', icon: Inbox },
  ];
  const PHONE_SCREENS = { '/home': PhoneTodayPage, '/calendar': CalendarPage, '/lists': ListsPage };
  const SCREENS = {
    '/home': HomePage,
    '/calendar': CalendarPage,
    '/chores': ChoresPage,
    '/lists': ListsPage,
    '/meals': MealsPage,
  };
  const TITLES: Record<string, string> = {
    '/home': 'Home',
    '/calendar': 'Calendar',
    '/chores': 'Chores',
    '/lists': 'Lists',
    '/meals': 'Meals',
  };
  const board = session.layout === 'board';

  let pinOpen = $state(false);
  let timerOpen = $state(false);
  /** The Cooking view is open or still playing its exit (T-48). */
  let cookingShown = $state(false);
  /** Cooking has opened at least once, so the screen fades back in after it (not on load). */
  let cooked = $state(false);
  $effect.pre(() => {
    if (session.cooking) cookingShown = cooked = true;
  });
  let now = $state(Date.now());
  /** Woken by a tap during the sleep window; the idle return puts it back to sleep. */
  let awake = $state(false);
  /** Last touch (epoch ms), for the screensaver's idle minutes. */
  let touchedAt = $state(Date.now());
  /** `photos/list` (Functions, T-55): the screensaver's Storage photo URLs, newest first.
   *  `width`/`height`, if the list ever carries them, spare decoding to learn a photo's shape. */
  let photoList = $state.raw<{
    photos: { id: string; url: string; width?: number; height?: number }[];
  } | null>(null);
  /** Counts the screensaver's photo pages, so its rays restart their countdown on each. */
  let saverTurn = $state<number | undefined>(undefined);

  const clock = $derived(clockText(new Date(now), live.settings?.timezone ?? DEFAULT_TIME_ZONE));
  const today = $derived(shortDate(new Date(now), live.settings?.timezone ?? DEFAULT_TIME_ZONE));
  const lag = $derived(lagText(live.oldestSync, now));
  const weather = $derived(
    live.weather
      ? {
          icon: WEATHER_ICONS[weatherIcon(live.weather.code)],
          label: live.weather.label,
          value: `${Math.round(live.weather.tempF)}°`,
        }
      : null,
  );
  /** Settings edits not synced yet, so a new sleep window, screensaver or away message shows
   *  before the sync (and doesn't flip back once write-back marks it done). */
  let edits = $state.raw<Edit[]>([]);
  const settings = $derived(effectiveSettings(live.settings, edits));
  /** In the sleep window. Only with loaded settings: no built-in window, so a cold start
   *  never blacks out the board. */
  const night = $derived.by(() => {
    const s = settings;
    return !!s?.sleepWindow && inSleepWindow(now, s.timezone ?? DEFAULT_TIME_ZONE, s.sleepWindow);
  });
  // A ringing timer lifts the dim, so its flash shows and one tap stops it.
  const nightDim = $derived(night && !awake && !timers.list.some((t) => isRinging(t, now)));

  // T-31b: the night theme follows the sleep window on the board and phones alike, so a board
  // woken at night (or a phone checked in bed) isn't a white glare.
  $effect(() => {
    if (night) document.documentElement.dataset['theme'] = 'night';
    else delete document.documentElement.dataset['theme'];
  });
  const photos = $derived(photoList?.photos ?? []);
  const choice = $derived(saverChoice(live.settings, edits));
  const saver = $derived(
    board &&
      (session.saverTest ||
        screensaverRuns({
          choice,
          now,
          touchedAt,
          nightDim,
          claims: screenOwner.claims,
          timers: timers.list,
          photoCount: photos.length,
        })),
  );
  // The screensaver's date and the phone top bar's (T-51): "Wednesday, November 18".
  const saverDate = $derived(
    dtf({
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      timeZone: live.settings?.timezone ?? DEFAULT_TIME_ZONE,
    }).format(now),
  );

  $effect(() => {
    if (!board || session.access !== 'ready') return undefined;
    return onSnapshot(
      doc(db, 'photos', 'list'),
      (s) => (photoList = (s.data() as typeof photoList) ?? null),
      () => undefined,
    );
  });

  $effect(() =>
    !board || session.access !== 'ready'
      ? undefined
      : watch<Edit>(
          'ml:settingsEdits',
          query(collection(db, 'settingsEdits'), where('at', '>=', editsSince())),
          (r) => (edits = r),
        ),
  );

  /** `/adult/:section`, else null. */
  const section = $derived(/^\/adult\/([^/]+)$/.exec(route.path)?.[1] ?? null);
  /** `/kid/:memberId` (T-30, board only), else null. */
  const kidId = $derived(board ? (/^\/kid\/([^/]+)$/.exec(route.path)?.[1] ?? null) : null);
  const timerCards = $derived(
    timers.list.map((timer) => ({
      id: timer.id,
      name: timer.label || 'Timer',
      time: clockOf(timeLeft(timer, now)),
      ringing: isRinging(timer, now),
      paused: timer.endsAt === null,
    })),
  );
  const ringing = $derived(timerCards.some((timer) => timer.ringing));
  // The strip remounts when entering or leaving kid mode. Keep its chime lifetime in step.
  const timerStripMode = $derived(
    board && session.access === 'ready' ? (kidId ? 'kid' : 'board') : null,
  );
  $effect(() => {
    if (!timerStripMode || !ringing) return undefined;
    session.saverTest = false;
    chime();
    const every = setInterval(chime, 4000);
    return () => clearInterval(every);
  });

  /** A newer build is out and nothing is using or covering the screen. */
  const updateShown = $derived(
    update.pending.length > 0 &&
      updateAllowed({
        claims: screenOwner.claims,
        kid: !!kidId,
        cookingOpen: !!session.cooking,
        covered: saver || nightDim || pinOpen || timerOpen || !!session.pinFor,
      }),
  );
  const Screen = $derived(
    board
      ? Object.hasOwn(SCREENS, route.path)
        ? SCREENS[route.path as keyof typeof SCREENS]
        : null
      : Object.hasOwn(PHONE_SCREENS, route.path)
        ? PHONE_SCREENS[route.path as keyof typeof PHONE_SCREENS]
        : null,
  );

  /** Board screens opened so far. They stay mounted, hidden, so going back to one is instant
   *  instead of a fresh mount (~750 ms for Chores at 6x CPU throttle on Chrome 111).
   *  shortcut: kid mode replaces the whole view, so these remount after it; fine while kid
   *  mode is rare. */
  const visited = new SvelteSet<string>();
  $effect.pre(() => {
    if (board && Object.hasOwn(SCREENS, route.path)) visited.add(route.path);
  });

  // The phone tab and the board adult menu use the same pending proposal count.
  let pending = $state(0);
  const watchPending = $derived(session.access === 'ready' && (!board || !!section));
  $effect(() => {
    if (!watchPending) return undefined;
    if (board) pending = 0;
    return watch(
      'ml:importQueue',
      query(collection(db, 'importQueue'), where('status', '==', 'pending')),
      (rows) => (pending = rows.filter((row) => !(row as { decision?: unknown }).decision).length),
    );
  });

  // Redirects and the adult guard. Leaving adult mode (Lock pill, 10-min expiry) also lands
  // here, which closes the adult menu.
  $effect(() => {
    const path = route.path;
    // Wait for sign-in: a reload on /adult/settings (phone) must not bounce before `adult` is known.
    if (session.access !== 'ready') return;
    if (path === '/adult') navigate('/adult/review', true);
    else if (kidId)
      return; // kid mode needs no adult; the PIN guards its way in and out
    else if (section ? !session.adult : !Object.hasOwn(TITLES, path)) navigate('/home', true);
  });

  $effect(() => {
    const tick = setInterval(() => (now = Date.now()), 1000);
    return () => clearInterval(tick);
  });

  if (board) {
    // The board is drawn at 1440px wide (DESIGN.md Layout) and scaled to the panel in CSS.
    const fit = () =>
      document.documentElement.style.setProperty('--fit', String(innerWidth / 1440));
    fit();
    addEventListener('resize', fit);

    // After `idleReturnSeconds` (default 120) without a touch: close the PIN, lock, go Home,
    // and re-dim if it's the sleep window.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const reset = () => {
      clearTimeout(timer);
      const seconds = live.settings?.idleReturnSeconds ?? DEFAULT_IDLE_SECONDS;
      timer = setTimeout(() => {
        const r = idleReturn({
          claims: screenOwner.claims,
          path: route.path,
          cookingOpen: !!session.cooking,
        });
        if (!r) return;
        pinOpen = false;
        timerOpen = false;
        session.pinFor = null;
        awake = false; // back to the night dim if it's the sleep window
        session.lock();
        if (r.home) navigate('/home');
      }, seconds * 1000);
    };
    // A person touching the bright board keeps it awake, so the sleep window never dims
    // mid-use. While dimmed, the overlay's own click does the waking (and swallows that tap).
    const touched = () => {
      unlockAudio(); // any tap arms the timer chime, e.g. after a reload
      if (!nightDim) awake = true;
      // While photos show, the overlay's own click wakes the board (and swallows that tap).
      if (!saver) touchedAt = Date.now();
      reset();
    };
    for (const e of ['pointerdown', 'keydown', 'wheel']) {
      document.addEventListener(e, touched, { capture: true, passive: true });
    }
    // Navigation counts as activity too (covers programmatic route changes).
    $effect(() => {
      void route.path;
      reset();
    });
  }

  function onPin(unlocked: boolean): void {
    const then = session.pinFor;
    pinOpen = false;
    session.pinFor = null;
    if (unlocked) {
      if (then) then();
      else navigate('/adult/review');
    }
  }

  function lockNow(): void {
    session.lock();
    navigate('/home');
  }
</script>

{#snippet timerStrip(ringingOnly: boolean)}
  <TimerStrip
    cards={ringingOnly ? timerCards.filter((timer) => timer.ringing) : timerCards}
    shift={pushFollowing}
    motion={panel}
    onplaypause={(id, paused) => (paused ? timers.resume(id) : timers.pause(id))}
    onremove={(id) => timers.remove(id)}
  />
{/snippet}

{#snippet updatePanel(phone: boolean)}
  <SheetTemplate
    variant="update"
    labelledby="update-title"
    {phone}
    focus="self"
    enter={sheetEnter}
    leave={sheetExit}
    onkeydown={(event) => event.key === 'Escape' && skipUpdate()}
  >
    <UpdateSheet releases={update.pending} onskip={skipUpdate} onapply={applyUpdate} />
  </SheetTemplate>
{/snippet}

{#snippet screen()}
  {#each visited as path (path)}
    {@const Kept = SCREENS[path as keyof typeof SCREENS]}
    <div class="kept-screen" hidden={!!section || path !== route.path}><Kept /></div>
  {/each}
  {#if section}
    <AdultMenu
      {section}
      phone={!board}
      expiresAt={session.adultUntil}
      {pending}
      slide={slidePill}
      onselect={(id) => navigate(`/adult/${id}`)}
    >
      {#if section === 'settings'}
        <SettingsPage />
      {:else if section === 'review'}
        <ReviewPage />
      {:else if section === 'releases'}
        <ReleaseNotesPage />
      {:else}
        <EmptyState title="Review" id="adult-title" phone={!board} />
      {/if}
    </AdultMenu>
  {:else if Screen}
    {#if !board}<Screen />{/if}
  {:else}
    <ScreenStack class="app-placeholder">
      <EmptyState title={TITLES[route.path] ?? 'Home'} phone={!board} />
    </ScreenStack>
  {/if}
{/snippet}

{#if session.access === 'loading'}
  <div class="splash"><DaylightLoader label="Opening Daylight…" /></div>
{:else if session.access === 'unpaired'}
  <PairingPage />
{:else if session.access !== 'ready'}
  <SignInPage />
{:else if board}
  <BoardShell
    compact={!!kidId}
    takeoverActive={cookingShown}
    returning={cooked}
    mainInert={kidId ? !!session.pinFor : pinOpen || timerOpen || !!session.pinFor || updateShown}
  >
    {#snippet header()}
      <TopBar
        options={BOARD_TABS}
        selected={route.path}
        date={today}
        {clock}
        {lag}
        {weather}
        unlocked={session.adult}
        inert={pinOpen ||
          timerOpen ||
          !!session.pinFor ||
          screenOwner.claims.has('sheet') ||
          updateShown}
        follow={link}
        slide={slidePill}
        ontimer={() => (timerOpen = true)}
        onlock={session.adult ? lockNow : () => (pinOpen = true)}
      />
    {/snippet}
    {#snippet strip()}
      {@render timerStrip(!!kidId)}
    {/snippet}
    {#snippet takeover()}
      {#if session.cooking}
        <CookingPage
          recipe={session.cooking}
          inert={timerOpen}
          ontimer={() => (timerOpen = true)}
          ongone={() => {
            cookingShown = false;
            // only the return from Cooking fades, not a later re-creation (leaving kid mode)
            setTimeout(() => (cooked = false), TIERS.moderate.enter);
          }}
        />
      {/if}
    {/snippet}
    {#snippet view()}
      {#if kidId}
        {#key kidId}<KidPage memberId={kidId} />{/key}
      {:else}
        {@render screen()}
      {/if}
    {/snippet}
    {#snippet overlays()}
      {#if timerOpen}
        <SheetTemplate
          variant="timer"
          labelledby="timer-title"
          focus=".timer-presets .btn"
          enter={sheetEnter}
          leave={sheetExit}
        >
          <TimerSheet
            min={MIN_MINUTES}
            max={MAX_MINUTES}
            presets={PRESETS}
            full={timers.list.length >= MAX_TIMERS}
            onstart={(minutes, label) => timers.add(minutes, label)}
            onclose={() => (timerOpen = false)}
          />
        </SheetTemplate>
      {/if}
      {#if pinOpen || session.pinFor}
        <SheetTemplate
          variant="pin"
          labelledby="pin-title"
          focus=".key"
          enter={sheetEnter}
          leave={sheetExit}
        >
          <PinSheet onclosed={onPin} onunlock={(pin) => session.unlock(pin)} />
        </SheetTemplate>
      {/if}
      {#if updateShown}
        {@render updatePanel(false)}
      {/if}
      {#if saver}
        <ScreensaverTemplate
          onwake={() => {
            session.saverTest = false;
            saverTurn = undefined;
            touchedAt = Date.now();
          }}
        >
          {#snippet media()}
            <ScreensaverMedia
              {photos}
              shuffle={choice.shuffle}
              onturn={() => (saverTurn = (saverTurn ?? 0) + 1)}
            />
          {/snippet}
          {#snippet overlay()}
            {#if choice.overlay}
              <ScreensaverOverlay
                {clock}
                date={saverDate}
                {weather}
                turn={saverTurn}
                everyMs={PAGE_EVERY_MS}
              />
            {/if}
          {/snippet}
        </ScreensaverTemplate>
      {/if}
      {#if nightDim}
        <!-- T-28a: whole-board dim in the sleep window; a tap (consumed here) wakes it. -->
        <NightDim onwake={() => (awake = true)} />
      {/if}
    {/snippet}
  </BoardShell>
{:else}
  <PhoneShell mainInert={updateShown} view={screen}>
    {#snippet header()}
      <!-- T-51: date, weather and the way into Settings (the phone needs no PIN: adult sign-in). -->
      <TopBar
        phone
        settingsPath="/adult/settings"
        selected={route.path}
        date={saverDate}
        {weather}
        inert={updateShown}
        follow={link}
      />
    {/snippet}
    {#snippet navigation()}
      <PhoneTabBar
        options={PHONE_TABS.map((tab) => ({
          ...tab,
          count: tab.path === '/adult/review' ? pending : undefined,
        }))}
        selected={route.path}
        inert={updateShown}
        follow={link}
      />
    {/snippet}
    {#snippet overlays()}
      {#if updateShown}
        {@render updatePanel(true)}
      {/if}
    {/snippet}
  </PhoneShell>
{/if}

<style>
  .splash {
    display: grid;
    place-items: center;
    height: 100vh;
  }

  /* Fills the board's main and lays the screen out as main did (BoardShell .board-main). */
  .kept-screen {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: var(--gap);
  }

  .kept-screen[hidden] {
    display: none;
  }
</style>
