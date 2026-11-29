import { SvelteSet } from 'svelte/reactivity';

/**
 * Which keys of one kind of device write failed, for the "Not saved yet" row (candidate 5).
 * Two failure channels fold into `failed`: the server refusing the write (rules, offline
 * rejection) and Functions marking the doc's write-back `writeState: 'error'`.
 */
export class WriteStatus {
  #failed = new SvelteSet<string>();

  /** Runs a write for `key`: clears its last failure, records a refusal, never rejects. */
  track<T>(key: string, write: Promise<T>): Promise<T | false> {
    this.#failed.delete(key);
    return write.catch(() => {
      this.#failed.add(key);
      return false as const;
    });
  }

  failed(key: string, writeState?: string): boolean {
    return writeState === 'error' || this.#failed.has(key);
  }

  /** A failure seen outside the write itself (e.g. a write-back error on a watched doc). */
  fail(key: string): void {
    this.#failed.add(key);
  }

  forget(key: string): void {
    this.#failed.delete(key);
  }

  clear(): void {
    this.#failed.clear();
  }
}
