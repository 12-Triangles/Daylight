<script lang="ts">
  import HouseholdSettings, {
    type Table,
    type HouseholdSection,
    type Row,
    type HouseholdResult,
  } from '../ui/organisms/HouseholdSettings.svelte';
  import HouseholdOnboarding, {
    setupSteps,
    type SetupProgress,
  } from '../ui/organisms/HouseholdOnboarding.svelte';
  import SettingsPanel from '../ui/organisms/SettingsPanel.svelte';
  import ScreenStack from '../ui/templates/ScreenStack.svelte';
  import CardLink from '../ui/atoms/CardLink.svelte';
  import { link } from '../app/router.svelte';
  // Settings behind the PIN (T-29): person colors, sleep window, weather zip (T-45), week start,
  // and the photo screensaver: on/off, the
  // clock + weather overlay and a timed pause (T-46). On the phone, Add to Home Screen (T-52).
  // The values live in the Daylight sheet; changes are `settingsEdits` docs that Functions
  // writes back (architecture §3.2). A pending edit shows at once with "Waiting to sync".
  import { collection, doc, getDocFromServer, onSnapshot, query, where } from 'firebase/firestore';
  import { onDestroy, tick as tickUI } from 'svelte';
  import Button from '../ui/atoms/Button.svelte';
  import Card from '../ui/atoms/Card.svelte';
  import type { MemberDoc } from '@daylight/shared';
  import PairBoardForm, { type PairResult } from '../ui/organisms/PairBoardForm.svelte';
  import PhotoLibrary from '../ui/organisms/PhotoLibrary.svelte';
  import { doneText, errorText, progressText, room } from '../app/photo-library-logic';
  import { toUploadable } from '../app/photo-convert';
  import { settingsEditWrites, writeSettingsEdit } from '../app/complete';
  import { db, fns } from '../app/firebase';
  import { FirebaseError } from 'firebase/app';
  import { httpsCallable } from 'firebase/functions';
  import { pairingCode } from '../app/format';
  import { install, promptInstall } from '../app/install.svelte';
  import { localDate, type Member } from '../app/home-logic';
  import { watch } from '../app/listen';
  import { DEFAULT_TIME_ZONE, live } from '../app/live.svelte';
  import { session } from '../app/session.svelte';
  import { motion, panel, setMotionOff, slidePill } from '../app/motion.svelte';
  import {
    PAUSES,
    clockLabel,
    editsSince,
    formatWindow,
    pauseEnd,
    settingsView,
    stepTime,
    type Edit,
  } from '../app/settings-logic';

  let members = $state.raw<(Member & Pick<MemberDoc, 'syncedAt'>)[]>([]);
  let edits = $state.raw<Edit[]>([]);
  const view = $derived(settingsView(live.settings, members, edits));
  /** The weather zip's own message: not 5 digits (checked here), or Functions found no place. */
  let zipError = $state<'' | 'format' | 'missing'>('');
  let stopZip = (): void => undefined;
  let zipRun = 0; // only the newest save may report back

  let now = $state(Date.now());
  const tz = $derived(live.settings?.timezone ?? DEFAULT_TIME_ZONE);
  const paused = $derived(view.pausedUntil > now);

  const tables: Record<Table, string> = {
    Family: 'members',
    Chores: 'chores',
    Routines: 'routines',
    Inventory: 'inventory',
    Rewards: 'rewards',
  };
  let household = $state<Record<Table, Row[]>>({
    Family: [],
    Chores: [],
    Routines: [],
    Inventory: [],
    Rewards: [],
  });
  let householdError = $state(false);
  const saveHousehold = httpsCallable<Record<string, unknown>, HouseholdResult>(
    fns,
    'householdSettings',
  );
  const progressRef = doc(db, 'householdSetup/progress');
  let progress = $state.raw<SetupProgress>({});
  let setupOpen = $state(false);
  let step = $state(0);
  let setupAnchor: HTMLElement | undefined = $state();
  let calendarEvents = $state.raw<{ title: string; startMs: number; endMs: number }[]>([]);
  const familyCalendar = $derived(live.settings?.calendarIds?.family ?? '');
  const nextEvent = $derived(
    calendarEvents.filter((event) => event.endMs > now).sort((a, b) => a.startMs - b.startMs)[0]
      ?.title ?? '',
  );
  $effect(() => {
    if (session.layout !== 'phone') return;
    return onSnapshot(
      progressRef,
      (snapshot) => {
        progress = (snapshot.data() as SetupProgress | undefined) ?? {};
      },
      () => undefined,
    );
  });
  $effect(() => {
    calendarEvents = [];
    if (!setupOpen || step !== 1 || !familyCalendar) return;
    return watch(
      'ml:onboarding-calendar',
      query(collection(db, 'events'), where('calendarId', '==', familyCalendar)),
      (events: { title: string; startMs: number; endMs: number }[]) => (calendarEvents = events),
    );
  });

  function openSetup(data: SetupProgress) {
    step = Math.min(setupSteps.length - 1, Math.max(0, data.step ?? 0));
    setupOpen = true;
    void tickUI().then(() => setupAnchor?.focus());
  }

  async function moveSetup(next: number, finished = false) {
    await saveHousehold({ action: 'setupProgress', step: next, finished });
    progress = { ...progress, step: next, finished: finished || progress.finished };
    step = next;
    if (finished) setupOpen = false;
    else void tickUI().then(() => setupAnchor?.focus());
  }

  const householdSubs = Object.entries(tables).map(([table, name]) =>
    onSnapshot(
      collection(db, name),
      (snapshot) => {
        household[table as Table] = snapshot.docs.map((item) => ({ ...item.data(), id: item.id }));
      },
      () => {
        householdError = true;
      },
    ),
  );

  const subs = [
    watch<Member & Pick<MemberDoc, 'syncedAt'>>(
      'ml:members',
      query(collection(db, 'members'), where('active', '==', true)),
      (r) => (members = r),
    ),
    watch<Edit>(
      'ml:settingsEdits',
      query(collection(db, 'settingsEdits'), where('at', '>=', editsSince())),
      (r) => (edits = r),
    ),
  ];
  const tick = setInterval(() => (now = Date.now()), 10_000);
  onDestroy(() => {
    subs.forEach((u) => u());
    householdSubs.forEach((u) => u());
    stopZip();
    zipRun = -1;
    clearInterval(tick);
  });

  /** Pause until `pause` ends, or with none, end the pause now ("Resume now"). */
  function pause(p?: (typeof PAUSES)[number]): void {
    now = Date.now();
    const until = p ? pauseEnd(p, now, tz, view.sleep.start) : now;
    writeSettingsEdit({
      target: 'settings',
      key: 'screensaver_paused_until',
      value: new Date(until).toISOString(),
    });
  }

  function setFlag(
    key: 'screensaver_enabled' | 'screensaver_overlay' | 'screensaver_shuffle',
    on: boolean,
  ): void {
    writeSettingsEdit({ target: 'settings', key, value: on ? 'TRUE' : 'FALSE' });
  }

  function stepMinutes(by: number): void {
    const value = Math.min(60, Math.max(0, view.saverMinutes + by));
    if (value !== view.saverMinutes)
      writeSettingsEdit({
        target: 'settings',
        key: 'screensaver_minutes',
        value: String(value),
      });
  }

  /** Who else already has `color` (pending edits included): one color per person. */
  function ownerOf(color: string, memberId: string): string | null {
    return view.people.find((p) => p.memberId !== memberId && p.color === color)?.name ?? null;
  }

  function setColor(memberId: string, color: string, current: string): void {
    if (color === current || ownerOf(color, memberId)) return;
    writeSettingsEdit({ target: 'member', memberId, key: 'color', value: color });
  }

  function stepSleep(end: 'start' | 'end', minutes: number): void {
    const w = { ...view.sleep };
    w[end] = stepTime(w[end], minutes);
    // Start and end can't meet: an empty window would never dim.
    if (w.start === w.end) w[end] = stepTime(w[end], minutes);
    writeSettingsEdit({ target: 'settings', key: 'sleep_window', value: formatWindow(w) });
  }

  function saveWeather(field: HTMLInputElement): void {
    const value = field.value.trim();
    stopZip();
    const run = ++zipRun;
    zipError = /^\d{5}$/.test(value) ? '' : 'format';
    if (zipError) return;
    // Functions geocodes the zip; a miss marks this edit `zip_not_found` and keeps the old place.
    void writeSettingsEdit({ target: 'settings', key: 'weather_location', value }).then((ref) => {
      if (!ref || run !== zipRun) return;
      stopZip = onSnapshot(ref, (s) => {
        const state = s.get('writeState');
        if (state === 'pending') return;
        if (s.get('error') === 'zip_not_found') zipError = 'missing';
        else if (state === 'error') settingsEditWrites.fail('weather_location');
        else field.value = '';
        stopZip();
      });
    });
  }

  function setWeekStart(day: 'sun' | 'mon'): void {
    if (day === view.weekStart) return;
    writeSettingsEdit({ target: 'settings', key: 'week_start', value: day });
  }

  // T-55, phone only: screensaver photos. Each file goes to Storage `uploads/{uid}/{id}`, then
  // addPhoto optimizes it (TinyPNG) into `photos/list`. One at a time, so the status is honest.
  let photos = $state.raw<{ id: string; url: string }[]>([]);
  let photoProgress = $state<string | null>(null);
  let photoResult = $state<{ ok: boolean; text: string } | null>(null);
  $effect(() =>
    session.layout !== 'phone'
      ? undefined
      : onSnapshot(
          doc(db, 'photos', 'list'),
          (s) => (photos = (s.get('photos') as typeof photos | undefined) ?? []),
          () => undefined,
        ),
  );

  const failText = (error: unknown): string =>
    error instanceof FirebaseError ? errorText(error.code, error.message) : errorText('', '');

  async function addPhotos(files: File[]): Promise<void> {
    const take = files.slice(0, room(photos.length, files.length));
    const uid = session.uid;
    if (!uid) return;
    photoResult = null;
    let added = 0;
    const failed: string[] = [];
    // Loaded on first use, so the board's bundle never carries the Storage SDK.
    const [{ storage }, { ref, uploadBytes }] = await Promise.all([
      import('../app/storage'),
      import('firebase/storage'),
    ]);
    for (const [i, file] of take.entries()) {
      try {
        const path = `uploads/${uid}/${crypto.randomUUID()}`;
        photoProgress = progressText('uploading', i + 1, take.length);
        const blob = await toUploadable(file);
        await uploadBytes(ref(storage, path), blob, { contentType: blob.type });
        photoProgress = progressText('optimizing', i + 1, take.length);
        await httpsCallable<{ path: string }, unknown>(fns, 'addPhoto')({ path });
        added++;
      } catch (error) {
        failed.push(failText(error));
      }
    }
    photoProgress = null;
    const skipped = files.length - take.length;
    photoResult = { ok: !failed.length && !skipped, text: doneText(added, failed, skipped) };
  }

  async function deletePhoto(id: string): Promise<void> {
    try {
      await httpsCallable<{ id: string }, unknown>(fns, 'deletePhoto')({ id });
      photoResult = { ok: true, text: 'Deleted.' };
    } catch (error) {
      photoResult = { ok: false, text: failText(error) };
    }
  }

  const PAIR_MESSAGES: Record<string, string> = {
    'functions/not-found': 'No board shows that code. Check it on the board and try again.',
    'functions/invalid-argument': 'The code is 6 letters and numbers.',
    'functions/already-exists': 'Reload the board and enter its new code.',
    'functions/permission-denied': 'Only an adult on your family’s list can pair a board.',
  };

  /** The callable finds the board by its pairing code and writes the paired device. */
  async function pairBoard(code: string): Promise<PairResult> {
    try {
      const paired = await httpsCallable<
        { code: string },
        { paired: string; firstBoard?: boolean }
      >(
        fns,
        'pairBoard',
      )({ code });
      // A failed progress lookup never makes pairing fail. Settings still has a manual entry.
      if (paired.data.firstBoard) {
        const saved = await getDocFromServer(progressRef).catch(() => null);
        const data = (saved?.data() as SetupProgress | undefined) ?? progress;
        if (!data.finished) openSetup(data);
      }
      return { ok: true, text: 'Paired. The board opens in a moment.' };
    } catch (error) {
      const key = error instanceof FirebaseError ? error.code : '';
      return { ok: false, text: PAIR_MESSAGES[key] ?? 'Couldn’t reach Daylight. Try again.' };
    }
  }
</script>

{#snippet householdEditor(fixedSection?: HouseholdSection)}
  <HouseholdSettings
    rows={household}
    {fixedSection}
    today={localDate(now, tz)}
    {familyCalendar}
    rewardsVisible={live.settings?.showRewardsInChores !== false}
    loadError={householdError}
    newId={(table) => doc(collection(db, tables[table])).id}
    invoke={async (change) => (await saveHousehold(change)).data}
  />
{/snippet}

<ScreenStack
  class={`app-settings ${session.layout === 'board' ? 'app-settings-board scroll' : ''}`}
  spacing="phone"
>
  {#if session.layout === 'phone'}
    {#if setupOpen}
      <div class="setup-focus" bind:this={setupAnchor} tabindex="-1">
        <HouseholdOnboarding
          {step}
          timezone={tz}
          {nextEvent}
          saved={progress.meals}
          onmove={moveSetup}
          onsave={async (change) => (await saveHousehold(change)).data}
          onclose={() => (setupOpen = false)}
          editor={householdEditor}
        />
      </div>
    {:else}
      <Card element="section" variant="phone">
        <Button
          type="button"
          phone
          onclick={() => openSetup(progress.finished ? { ...progress, step: 0 } : progress)}
        >
          {progress.finished
            ? 'Review household setup'
            : progress.step
              ? 'Resume household setup'
              : 'Start household setup'}
        </Button>
      </Card>
    {/if}
  {/if}
  <SettingsPanel
    {view}
    {paused}
    {zipError}
    {ownerOf}
    {setColor}
    {stepSleep}
    {pause}
    {setFlag}
    {stepMinutes}
    {setWeekStart}
    layout={session.layout}
    pairCode={pairingCode(session.uid ?? '')}
    pauseLabel={paused ? clockLabel(view.pausedUntil, tz) : ''}
    motionOff={motion.off}
    installMode={install.mode}
    enter={panel}
    slide={slidePill}
    failed={(key) => settingsEditWrites.failed(key)}
    onweather={saveWeather}
    onclearzip={() => (zipError = '')}
    ontest={() => (session.saverTest = true)}
    onmotion={setMotionOff}
    oninstall={promptInstall}
  />
  {#if !setupOpen}{@render householdEditor()}{/if}
  {#if session.layout === 'phone'}
    <!-- T-51: its own card after Settings (no card inside a card). -->
    <PairBoardForm onpair={pairBoard} />
    <PhotoLibrary
      {photos}
      progress={photoProgress}
      result={photoResult}
      onadd={addPhotos}
      ondelete={deletePhoto}
    />
    <!-- The phone has no adult-menu tabs, so Release notes is reached from here. -->
    <CardLink href="/adult/releases" onclick={link}>Release notes</CardLink>
  {/if}
</ScreenStack>

<style>
  .setup-focus {
    flex: none;
  }
  :global(.app-settings) {
    --screen-phone-gap: var(--gap);
  }
  :global(.app-settings-board) {
    overflow-y: auto;
  }
  :global(.app-settings > .card.settings) {
    flex: none;
    overflow-y: visible;
  }
</style>
