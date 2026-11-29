// The Chore Day module: one place that loads a day's members, chores, routines and
// completions for Home, Chores, Kid mode and Phone Today, and owns the chore tap (who may
// tap, the completion write, and the failed / just-done row state). Screens keep their own
// view math (home-logic choreCard, chores-logic kidColumn / weekStrip) over these rows.
// Before this, each screen opened its own listeners, and kid mode's drifted: it queried
// `assignee == id`, so shared chores (`*`, `a,b`) never loaded there.
import { collection, query, where } from 'firebase/firestore';
import { SvelteSet } from 'svelte/reactivity';
import { startOfWeek } from './calendar-logic';
import { mayTap, type ChoreItem, type ChoreTap, type RoutineItem } from './chores-logic';
import { writeCompletion } from './complete';
import { db } from './firebase';
import { addDays, localDate, type Completion, type Member } from './home-logic';
import { watch } from './listen';
import { DEFAULT_TIME_ZONE, live } from './live.svelte';

export class ChoreDay {
  /** Active members, by `sort`. */
  members = $state.raw<Member[]>([]);
  chores = $state.raw<ChoreItem[]>([]);
  routines = $state.raw<RoutineItem[]>([]);
  /** Today's completions, or this week's (today included) when made with `week`. */
  completions = $state.raw<Completion[]>([]);
  /** First snapshots in: never claim "empty" or "no one" while still loading. */
  membersLoaded = $state(false);
  choresLoaded = $state(false);
  now = $state(Date.now());
  tz = $derived(live.settings?.timezone ?? DEFAULT_TIME_ZONE);
  today = $derived(localDate(this.now, this.tz));
  weekFirst = $derived(startOfWeek(this.today, live.settings?.weekStart ?? 'sun'));
  todayCompletions = $derived(this.completions.filter((c) => c.date === this.today));
  /** Writes the server refused (rules, a lost shared race); offline writes queue, not fail. */
  failed = new SvelteSet<string>();
  /** Rows tapped this session: they play the check-draw and stay in view once done. */
  justDone = new SvelteSet<string>();

  /** Make it while a screen initialises: its listeners stop when the screen unmounts. */
  constructor({ week = false }: { week?: boolean } = {}) {
    $effect(() => {
      const t = setInterval(() => (this.now = Date.now()), 30_000); // part of day rolls over
      return () => clearInterval(t);
    });

    $effect(() => {
      const subs = [
        watch<Member>(
          'ml:members',
          query(collection(db, 'members'), where('active', '==', true)),
          (r) => {
            this.members = r.sort((a, b) => a.sort - b.sort);
            this.membersLoaded = true;
          },
        ),
        watch<ChoreItem>(
          'ml:chores',
          query(collection(db, 'chores'), where('active', '==', true)),
          (r) => {
            this.chores = r;
            this.choresLoaded = true;
          },
        ),
        watch<RoutineItem>(
          'ml:routines',
          query(collection(db, 'routines'), where('active', '==', true)),
          (r) => (this.routines = r),
        ),
      ];
      return () => subs.forEach((u) => u());
    });

    // Taps and failed writes are per day; a screen can stay open across midnight.
    $effect(() => {
      void this.today;
      this.justDone.clear();
      this.failed.clear();
    });

    // Re-subscribes when the day (or, with `week`, the week) rolls over.
    $effect(() => {
      if (!week) {
        const date = this.today;
        return watch<Completion>(
          'ml:completions',
          query(collection(db, 'completions'), where('date', '==', date)),
          (r) => (this.completions = r),
          { scope: date },
        );
      }
      const first = this.weekFirst;
      return watch<Completion>(
        'ml:chores:completions',
        query(
          collection(db, 'completions'),
          where('date', '>=', first),
          where('date', '<=', addDays(first, 6)),
        ),
        (r) => (this.completions = r),
        { scope: first },
      );
    });
  }

  /**
   * A tap on a chore or routine row. 'already' when it's a shared chore someone else did
   * (only the doer may undo; rules refuse anyone else). Otherwise resolves true once saved
   * (or queued offline) and false when the server refuses, with the row marked failed.
   */
  toggle(r: ChoreTap): 'already' | Promise<boolean> {
    if (!mayTap(r)) return 'already';
    this.failed.delete(r.key);
    if (r.done) this.justDone.delete(r.key);
    else this.justDone.add(r.key);
    return writeCompletion(this.today, r, this.todayCompletions).then(
      () => true,
      () => {
        this.failed.add(r.key);
        return false;
      },
    );
  }
}
