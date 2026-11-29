<script lang="ts">
  import markDark from '../../../../../brand/daylight/over-the-hill/masters/mark.svg';
  import markLight from '../../../../../brand/daylight/over-the-hill/masters/mark-reversed.svg';
  import { LockOpen } from 'lucide';
  import Icon from '../atoms/Icon.svelte';

  interface Props {
    unlocked: boolean;
    onclick?: () => void;
  }

  let { unlocked, onclick }: Props = $props();
</script>

{#if unlocked}
  <button class="adult-pill" type="button" aria-label="Adult mode on. Lock" {onclick}>
    <Icon icon={LockOpen} />Lock
  </button>
{:else}
  <!-- The Daylight D is the way into the adult menu. -->
  <button class="mark-btn" type="button" aria-label="Adult menu" {onclick}>
    <img class="mark mark-dark" src={markDark} alt="" />
    <img class="mark mark-light" src={markLight} alt="" />
  </button>
{/if}

<style>
  .mark-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: var(--btn-height);
    height: var(--btn-height);
    border-radius: var(--r-pill);
  }

  .mark {
    width: var(--s-6);
    height: var(--s-6);
  }

  /* Charcoal D by day, cream at night. */
  .mark-light,
  :global([data-theme='night']) .mark-dark {
    display: none;
  }

  :global([data-theme='night']) .mark-light {
    display: block;
  }

  .adult-pill {
    white-space: nowrap;
    display: inline-flex;
    align-items: center;
    gap: var(--gap-col);
    height: var(--btn-height);
    padding: 0 var(--seg-option-inset);
    border-radius: var(--r-pill);
    background: var(--ink);
    color: var(--on-ink);
    font-size: var(--t-s);
    font-weight: 800;
    --icon-size: var(--t-m);
  }
</style>
