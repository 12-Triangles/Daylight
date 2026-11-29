<script lang="ts">
  import type { Release } from '@daylight/shared';

  interface Props {
    releases: readonly Release[];
    /** The running build's version, marked "This board" in the list. */
    current?: string;
  }

  let { releases, current }: Props = $props();
</script>

{#each releases as r (r.version)}
  <section class="release">
    <h2 class="release-version">
      Version {r.version}{#if r.version === current}&ensp;·&ensp;This board{/if}
    </h2>
    <ul>
      {#each r.notes as note, i (i)}
        <li>{note}</li>
      {/each}
    </ul>
  </section>
{/each}

<style>
  .release-version {
    font-size: var(--t-s);
    font-weight: 800;
    color: var(--ink-2);
  }

  .release ul {
    margin: var(--s-1) 0 0;
    padding-left: var(--s-4);
    font-size: var(--t-m);
    font-weight: 700;
    display: flex;
    flex-direction: column;
    gap: var(--s-1);
  }
</style>
