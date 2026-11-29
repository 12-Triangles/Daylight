<script lang="ts">
  import { dtf } from '../app/format';
  import ChoreColumns from '../ui/templates/ChoreColumns.svelte';
  import ChoreColumn from '../ui/organisms/ChoreColumn.svelte';
  import ChoreWeek from '../ui/organisms/ChoreWeek.svelte';
  import RewardCatalog from '../ui/organisms/RewardCatalog.svelte';
  import Card from '../ui/atoms/Card.svelte';
  import Text from '../ui/atoms/Text.svelte';
  import ChoreList from '../ui/organisms/ChoreList.svelte';
  import ScreenStack from '../ui/templates/ScreenStack.svelte';
  // Chores (T-23): one column per kid, plus each adult with a chore or routine today (T-50):
  // routine for the current part of day, then today's chores, star totals, tap to complete
  // with the check-draw moment and an "All done" star burst, and a "This week" strip per
  // person. Kid-facing: rows are 128px. A shared chore is in every assignee's column; the
  // first tap does it for all of them, and only the doer can undo it.
  // Rewards (T-26) and kid mode are kids only: each kid's header toggles their column to the
  // reward catalog; redeeming needs adult mode (the PIN sheet first when locked).
  import { collection, query, where } from 'firebase/firestore';
  import { onDestroy, untrack } from 'svelte';
  import { SvelteMap, SvelteSet } from 'svelte/reactivity';
  import { ChoreDay } from '../app/chore-day.svelte';
  import { kidColumn, showsColumn, weekStrip, type KidRow } from '../app/chores-logic';
  import { writeRedemption } from '../app/complete';
  import { db } from '../app/firebase';
  import { addDays, colorOf } from '../app/home-logic';
  import { choreIcon } from '../app/icons';
  import { watch } from '../app/listen';
  import {
    kidRewards,
    starsByTask,
    starsShown,
    type Balance,
    type Redemption,
    type Reward,
  } from '../app/rewards-logic';
  import { navigate } from '../app/router.svelte';
  import { live } from '../app/live.svelte';
  import { session } from '../app/session.svelte';

  const BURST_MS = 1200;

  /** This week's completions, for the "This week" strip. */
  const day = new ChoreDay({ week: true });

  let balances = $state.raw<Record<string, Balance>>({});
  let rewards = $state.raw<Reward[]>([]);
  let redemptions = $state.raw<Redemption[]>([]);
  /** Kids whose column shows Rewards instead of chores. */
  const rewardsVisible = $derived(live.settings?.showRewardsInChores !== false);
  const showRewards = new SvelteSet<string>();
  /** Per kid: the reward just redeemed, or a failed one (cleared on the next try). */
  const redeemed = new SvelteMap<string, { title: string } | { failed: string }>();
  /** Kids with a redemption just tapped, so a second tap can't land before the stars drop. */
  const redeeming = new SvelteSet<string>();

  /** Shared rows just tapped by someone who isn't the doer: "Already done by {name}". */
  const already = new SvelteSet<string>();
  /** The always-mounted live region's text, so "Already done by" is announced. */
  let announce = $state('');
  // One-shot CSS animations in flight, by kid (see flash).
  const ticking = new SvelteSet<string>();
  const bursting = new SvelteSet<string>();
  /** Last tap per kid (epoch ms): the burst needs a recent tap, not a part-of-day rollover. */
  const tappedAt: Record<string, number> = {};

  const starsOf = $derived(starsByTask([...day.chores, ...day.routines]));

  const columns = $derived(
    day.members
      .map((kid) => ({
        kid,
        col: kidColumn(
          kid,
          day.members,
          day.chores,
          day.routines,
          day.completions,
          day.now,
          day.tz,
          day.justDone,
        ),
      }))
      .filter(({ kid, col }) => showsColumn(kid, col))
      .map(({ kid, col }) => ({
        col,
        isKid: kid.isKid,
        color: colorOf(kid.color),
        stars: starsShown(
          balances[kid.memberId],
          kid.memberId,
          day.completions,
          starsOf,
          redemptions,
        ),
        rewards: kidRewards(rewards, kid.memberId),
        week: weekStrip(
          kid,
          day.members,
          day.weekFirst,
          day.chores,
          day.routines,
          day.completions,
          day.today,
        ),
      })),
  );

  // Three or more columns are too narrow for kid-size rows (DESIGN.md Kid size, compact).
  const compact = $derived(columns.length >= 3);

  const weekDays = $derived(
    Array.from({ length: 7 }, (_, i) => {
      const date = addDays(day.weekFirst, i);
      const label = dtf({ weekday: 'short', timeZone: 'UTC' }).format(
        new Date(`${date}T12:00:00Z`),
      );
      return { date, label, today: date === day.today };
    }),
  );

  const subs = [
    watch<Balance>(
      'ml:balances',
      collection(db, 'starBalances'),
      (r) => (balances = Object.fromEntries(r.map((b) => [b.id, b]))),
    ),
    watch<Reward>(
      'ml:rewards',
      query(collection(db, 'rewards'), where('active', '==', true)),
      (r) => (rewards = r),
    ),
    // A week back covers any redemption a balance can still be behind on.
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

  // "Already done by" is per day, like the module's tap state.
  $effect(() => {
    void day.today;
    already.clear();
  });

  // The one authored moment: a kid's column turning "All done" after a tap bursts once.
  const wasDone: Record<string, boolean> = {};
  $effect(() => {
    for (const { col } of columns) {
      const before = wasDone[col.memberId];
      wasDone[col.memberId] = col.allDone;
      if (before === false && col.allDone && Date.now() - (tappedAt[col.memberId] ?? 0) < 5000) {
        untrack(() => flash(bursting, col.memberId, BURST_MS));
      }
    }
  });

  function toggle(r: KidRow): void {
    const saved = day.toggle(r);
    // Someone else did this shared chore: say so; only they can undo it.
    if (saved === 'already') {
      sayAlready(r.key, r.shared?.by);
      return;
    }
    tappedAt[r.memberId] = Date.now();
    if (r.stars) flash(ticking, r.memberId, 300);
    // A shared claim is refused when another tap got there first; the listener then shows
    // who, so the row says "Already done by" instead of "Not saved yet".
    void saved.then((ok) => !ok && r.shared && sayAlready(r.key, null));
  }

  /** Shows "Already done by" on the row for 3s and announces it (the name, once known). */
  function sayAlready(key: string, by: string | null | undefined): void {
    flash(already, key, 3000);
    announce = by ? `Already done by ${by}` : '';
    setTimeout(() => (announce = ''), 3000);
  }

  function toggleRewards(memberId: string): void {
    if (showRewards.has(memberId)) showRewards.delete(memberId);
    else showRewards.add(memberId);
    redeemed.delete(memberId);
  }

  /**
   * Behind the PIN. The stars come off and "Redeemed" shows as soon as the write is queued
   * (starsShown reads the local doc), so an offline board still answers; a rules refusal
   * swaps in the failure line.
   */
  function redeem(memberId: string, r: Reward): void {
    session.asAdult(() => {
      if (redeeming.has(memberId)) return;
      flash(redeeming, memberId, 1500);
      redeemed.set(memberId, { title: r.title });
      writeRedemption(memberId, r.rewardId, r.starCost).catch(() =>
        redeemed.set(memberId, { failed: r.rewardId }),
      );
    });
  }

  function enterKidMode(memberId: string): void {
    session.asAdult(() => {
      session.lock();
      navigate(`/kid/${memberId}`);
    });
  }

  /** Holds `key` in a set for `ms`, to run a one-shot CSS animation. */
  function flash(set: Set<string>, key: string, ms: number): void {
    set.add(key);
    setTimeout(() => set.delete(key), ms);
  }

  function notice(row: KidRow): { text: string; failed?: boolean } | undefined {
    if (already.has(row.key) && row.shared?.by && row.shared.doneBy !== row.memberId)
      return { text: `Already done by ${row.shared.by}` };
    if (day.failed.has(row.key) && !(row.shared?.doneBy && row.shared.doneBy !== row.memberId))
      return { text: 'Not saved yet', failed: true };
    if (row.shared?.by) return { text: `Done by ${row.shared.by}` };
    return row.sub ? { text: row.sub } : undefined;
  }
</script>

<ScreenStack class="app-chores">
  <ChoreColumns count={columns.length} {compact}>
    {#each columns as k (k.col.memberId)}
      <ChoreColumn
        person={{
          id: k.col.memberId,
          name: k.col.name,
          color: k.color,
          stars: k.stars,
          ticking: ticking.has(k.col.memberId),
        }}
        {compact}
        rewardsOpen={rewardsVisible && showRewards.has(k.col.memberId)}
        onenter={k.isKid ? () => enterKidMode(k.col.memberId) : undefined}
        onrewards={rewardsVisible && k.isKid ? () => toggleRewards(k.col.memberId) : undefined}
      >
        {#if rewardsVisible && k.isKid && showRewards.has(k.col.memberId)}
          <RewardCatalog
            rewards={k.rewards}
            color={k.color}
            stars={k.stars}
            last={redeemed.get(k.col.memberId)}
            busy={redeeming.has(k.col.memberId)}
            {compact}
            iconFor={choreIcon}
            onredeem={(reward) => redeem(k.col.memberId, reward)}
          />
        {:else}
          <ChoreList
            column={k.col}
            color={k.color}
            bursting={bursting.has(k.col.memberId)}
            layout={compact ? 'compact' : 'column'}
            justDone={day.justDone}
            iconFor={choreIcon}
            {notice}
            ontoggle={toggle}
          />
        {/if}
      </ChoreColumn>
    {:else}
      <Card element="section" empty>
        <Text element="h1" variant="headline">Chores</Text>
        <Text element="p" variant="meta">
          No one on the board yet. Add the family in the Family tab of the Daylight sheet.
        </Text>
      </Card>
    {/each}
  </ChoreColumns>

  <p class="sr-only announcement" role="status">{announce}</p>

  {#if columns.length}
    <ChoreWeek
      days={weekDays}
      people={columns.map((entry) => ({
        id: entry.col.memberId,
        name: entry.col.name,
        color: entry.color,
        week: entry.week,
      }))}
    />
  {/if}
</ScreenStack>

<style>
  /* The live region matches the sub-line size for the text gate. */
  .announcement {
    font-size: var(--t-xs);
  }
</style>
