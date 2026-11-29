<script lang="ts">
  import Text from '../atoms/Text.svelte';
  import { Plus } from 'lucide';
  import Button from '../atoms/Button.svelte';
  import Icon from '../atoms/Icon.svelte';

  interface Props {
    entries: readonly { id: string; title: string; when: string }[];
    onopen: (id: string) => void;
    onadd: () => void;
  }

  let { entries, onopen, onadd }: Props = $props();
</script>

<section class="day rows-slot" aria-labelledby="countdowns-title">
  <Text element="h2" variant="card-title" id="countdowns-title">Countdowns</Text>
  {#each entries as entry (entry.id)}
    <button type="button" class="countdown" onclick={() => onopen(entry.id)}>
      <span class="ev-title">{entry.title}</span><Text element="span" variant="meta"
        >{entry.when}</Text
      >
    </button>
  {:else}
    <Text element="p" variant="meta">Nothing to count down to yet.</Text>
  {/each}
  <Button appearance="primary" class="slot-add" onclick={onadd}
    ><Icon icon={Plus} />Add event</Button
  >
</section>

<style>
  .rows-slot {
    background: var(--surface);
    border-radius: var(--r-card);
    box-shadow: var(--shadow-card);
    display: flex;
    flex-direction: column;
    min-height: 0;
    padding: var(--s-3) var(--day-padding-block);
    gap: var(--gap-col);
  }

  .countdown {
    display: flex;
    flex-direction: column;
    min-height: var(--hit);
    padding: var(--checklist-padding) 0;
    border-top: var(--checklist-divider) solid var(--hairline);
    text-align: left;
  }

  .ev-title {
    display: block;
    font-size: var(--t-s);
    font-weight: 800;
    line-height: 1.18;
    overflow-wrap: break-word;
  }

  /* The add button is a separate component and fills the last part of this column. */
  .rows-slot :global(.slot-add) {
    margin-top: auto;
  }
</style>
