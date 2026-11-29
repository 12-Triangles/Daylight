// Screen Owner (architecture review item 7): screens claim the board's screen while a person is
// using it; the shell asks screen-logic.ts what that means for the saver, idle return and update.
import { SvelteSet } from 'svelte/reactivity';
import type { Claim } from './screen-logic';

const claims = new SvelteSet<Claim>();

export const screenOwner = {
  /** Who holds the screen now (reactive). */
  claims: claims as ReadonlySet<Claim>,
  /** Hold the screen; call the returned function to let go. One owner per kind at a time. */
  claim(c: Claim): () => void {
    claims.add(c);
    return () => claims.delete(c);
  },
};
