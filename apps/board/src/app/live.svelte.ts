// Firestore listeners for shell-wide data: board settings, current weather, sync status.
// They start once the session is allowed in; Firestore's offline cache serves them on reload.
import { collection, doc, onSnapshot } from 'firebase/firestore';
import type { BoardSettingsDoc, SyncStatusDoc, WeatherCurrentDoc } from '@daylight/shared';
import { db } from './firebase';
import { session } from './session.svelte';

export const DEFAULT_TIME_ZONE = 'America/Chicago'; // until settings/board arrives
export const DEFAULT_IDLE_SECONDS = 120;
const LAG_JOBS = ['calendars', 'sheets', 'tasks'];

class Live {
  settings = $state.raw<Partial<BoardSettingsDoc> | null>(null);
  weather = $state.raw<WeatherCurrentDoc | null>(null);
  /** Oldest `lastSuccessAt` across the frequent sync jobs (epoch ms), for the lag badge. */
  oldestSync = $state<number | null>(null);

  constructor() {
    // Module-level, so the effect needs its own root; it lives as long as the page.
    $effect.root(() => {
      $effect(() => {
        if (session.access !== 'ready') return;
        // T-44: screens paint from saved rows with no marker, so the lag badge stays quiet
        // until the server answers. With no server snapshot in 10 s, show what the cache says.
        let fromServer = false;
        let late = false;
        let oldest: number | null = null;
        const show = (): void => {
          if (fromServer || late) this.oldestSync = oldest;
        };
        const lateTimer = setTimeout(() => {
          late = true;
          show();
        }, 10_000);
        const subs = [
          onSnapshot(doc(db, 'settings/board'), (s) => (this.settings = s.data() ?? null), noop),
          onSnapshot(
            doc(db, 'weather/current'),
            (s) => (this.weather = (s.data() as WeatherCurrentDoc | undefined) ?? null),
            noop,
          ),
          onSnapshot(
            collection(db, 'syncStatus'),
            { includeMetadataChanges: true }, // or a server answer matching the cache never fires
            (s) => {
              // Only the every-few-minutes syncs: weather is hourly and write-back runs on demand,
              // so their age says nothing about whether the board is current.
              const times = s.docs
                .filter((d) => LAG_JOBS.includes(d.id))
                .flatMap(
                  (d) => (d.data() as Partial<SyncStatusDoc>).lastSuccessAt?.toMillis() ?? [],
                );
              oldest = times.length ? Math.min(...times) : null;
              fromServer ||= !s.metadata.fromCache;
              show();
            },
            noop,
          ),
        ];
        return () => {
          clearTimeout(lateTimer);
          subs.forEach((unsub) => unsub());
        };
      });
    });
  }
}

export const live = new Live();

// A denied or failed listener leaves the last value in place; the shell shows what it has.
function noop(): void {
  /* intentionally quiet: DESIGN.md says errors are never dialogs */
}
