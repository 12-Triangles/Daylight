<script lang="ts">
  import KidHeader from '../ui/organisms/KidHeader.svelte';
  import ChoreColumn from '../ui/organisms/ChoreColumn.svelte';
  import ChoreList from '../ui/organisms/ChoreList.svelte';
  import KidShell from '../ui/templates/KidShell.svelte';
  import KidTimer from '../ui/organisms/KidTimer.svelte';
  // Kid mode (T-30, DESIGN.md Kid mode): one kid, bigger. Their routine for the part of day,
  // today's chores (tap to complete, like Chores), a big star count, and a visual timer.
  // No tabs, no lock pill, no KIDA. An adult enters from Chores and exits with the PIN.
  import { collection, documentId, query, where } from 'firebase/firestore';
  import { onDestroy } from 'svelte';
  import { SvelteSet } from 'svelte/reactivity';
  import { ChoreDay } from '../app/chore-day.svelte';
  import { kidColumn, type KidRow } from '../app/chores-logic';
  import { db } from '../app/firebase';
  import { colorOf } from '../app/home-logic';
  import { choreIcon } from '../app/icons';
  import { watch } from '../app/listen';
  import { starsByTask, starsShown, type Balance, type Redemption } from '../app/rewards-logic';
  import { navigate } from '../app/router.svelte';
  import { screenOwner } from '../app/screen.svelte';
  import { session } from '../app/session.svelte';
  import { slidePill } from '../app/motion.svelte';
  import {
    clockOf,
    leftShare,
    newTimer,
    pauseTimer,
    startTimer,
    timeLeft,
    type Timer,
  } from '../app/timer-logic';

  let { memberId }: { memberId: string } = $props();
  // The shell keys this component by memberId, so reading it once is right.
  // svelte-ignore state_referenced_locally
  const id = memberId;

  // Every active member's chores and today's completions, not just this kid's: a shared
  // chore (`*`, `a,b`) is on their list too, and its "Done by" needs the doer's name.
  const day = new ChoreDay();
  /** The timer's clock; the chore rows run on `day.now`. */
  let now = $state(Date.now());

  const kid = $derived(day.members.find((m) => m.memberId === id) ?? null);
  let balance = $state.raw<Balance | undefined>(undefined);
  let redemptions = $state.raw<Redemption[]>([]);
  /** Shared rows just tapped by someone who isn't the doer: "Already done by {name}". */
  const already = new SvelteSet<string>();
  // Chores' moments (DESIGN.md Completion moment): the star total ticks on a tap, and the
  // column turning "All done" after a tap bursts once.
  let ticking = $state(false);
  let bursting = $state(false);
  let tappedAt = 0;
  let wasDone: boolean | undefined;

  let minutes = $state(10);
  let timer = $state.raw<Timer>(newTimer(10));
  const left = $derived(timeLeft(timer, now));
  const running = $derived(timer.endsAt !== null && left > 0);
  const over = $derived(timer.endsAt !== null && left === 0);

  const col = $derived(
    kid
      ? kidColumn(
          kid,
          day.members,
          day.chores,
          day.routines,
          day.completions,
          day.now,
          day.tz,
          day.justDone,
        )
      : null,
  );
  const color = $derived(colorOf(kid?.color));
  const stars = $derived(
    starsShown(
      balance,
      id,
      day.completions,
      starsByTask([...day.chores, ...day.routines]),
      redemptions,
    ),
  );

  // The timer ticks four times a second while it runs.
  $effect(() => {
    if (!running) return;
    const t = setInterval(() => (now = Date.now()), 250);
    return () => clearInterval(t);
  });

  const subs = [
    watch<Balance>(
      `ml:kid:${id}:balance`,
      query(collection(db, 'starBalances'), where(documentId(), '==', id)),
      (r) => (balance = r[0]),
    ),
    watch<Redemption>(
      'ml:redemptions',
      query(
        collection(db, 'rewardRedemptions'),
        where('at', '>=', new Date(Date.now() - 7 * 86_400_000).toISOString()),
      ),
      (r) => (redemptions = r),
    ),
  ];
  onDestroy(() => subs.forEach((u) => u()));

  // A running timer holds the screensaver off, so a countdown never disappears under photos.
  $effect(() => (running ? screenOwner.claim('kid-timer') : undefined));

  $effect(() => {
    const done = col?.allDone ?? false;
    if (wasDone === false && done && Date.now() - tappedAt < 5000) {
      bursting = true;
      setTimeout(() => (bursting = false), 1200);
    }
    wasDone = done;
  });

  function toggle(r: KidRow): void {
    const saved = day.toggle(r);
    if (saved === 'already') {
      // Someone else did this shared chore; only they can undo it.
      already.add(r.key);
      setTimeout(() => already.delete(r.key), 3000);
      return;
    }
    tappedAt = Date.now();
    if (r.stars) {
      ticking = true;
      setTimeout(() => (ticking = false), 300);
    }
  }

  function setMinutes(m: number): void {
    minutes = m;
    timer = newTimer(m);
  }
  function startPause(): void {
    const t = Date.now();
    timer = over
      ? startTimer(newTimer(minutes), t)
      : running
        ? pauseTimer(timer, t)
        : startTimer(timer, t);
    now = t;
  }

  /** The PIN, then back to the board, locked again. */
  function exit(): void {
    session.asAdult(() => {
      session.lock();
      navigate('/chores');
    });
  }

  function notice(row: KidRow): { text: string; failed?: boolean } | undefined {
    if (already.has(row.key) && row.shared?.by) return { text: `Already done by ${row.shared.by}` };
    if (day.failed.has(row.key)) return { text: 'Not saved yet', failed: true };
    if (row.shared?.by) return { text: `Done by ${row.shared.by}` };
    return row.sub ? { text: row.sub } : undefined;
  }
</script>

<KidShell showBody={!!col}>
  {#snippet header()}
    <KidHeader
      name={kid?.name}
      {color}
      {stars}
      {ticking}
      loaded={day.membersLoaded}
      onexit={exit}
    />
  {/snippet}

  {#snippet body()}
    {#if col}
      <ChoreColumn label="To do" solo>
        <ChoreList
          column={col}
          {color}
          {bursting}
          layout="kid"
          justDone={day.justDone}
          iconFor={choreIcon}
          {notice}
          ontoggle={toggle}
        />
      </ChoreColumn>

      <KidTimer
        {color}
        {minutes}
        {running}
        {over}
        time={clockOf(left)}
        share={over ? 1 : leftShare(timer, now)}
        resetDisabled={!running && left === timer.totalMs}
        slide={slidePill}
        onminutes={setMinutes}
        onstartpause={startPause}
        onreset={() => setMinutes(minutes)}
      />
    {/if}
  {/snippet}
</KidShell>
