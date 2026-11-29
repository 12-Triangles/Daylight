<script lang="ts">
  import Text from '../atoms/Text.svelte';
  import { CircleAlert, type IconNode } from 'lucide';
  import type { Reward } from '../../app/rewards-logic';
  import Button from '../atoms/Button.svelte';
  import ChoreIcon from '../atoms/ChoreIcon.svelte';
  import Icon from '../atoms/Icon.svelte';
  import ChoreMessage from '../molecules/ChoreMessage.svelte';
  import StarCount from '../molecules/StarCount.svelte';

  interface Props {
    rewards: readonly Reward[];
    color: string;
    stars: number;
    last?: { title: string } | { failed: string };
    compact?: boolean;
    busy?: boolean;
    iconFor: (name: string) => IconNode;
    onredeem: (reward: Reward) => void;
  }

  let {
    rewards,
    color,
    stars,
    last,
    compact = false,
    busy = false,
    iconFor,
    onredeem,
  }: Props = $props();
</script>

<div class="kid-body scroll" data-rewards data-compact={compact}>
  {#if last && 'title' in last}
    <ChoreMessage complete>Redeemed {last.title}</ChoreMessage>
  {/if}
  {#each rewards as r (r.rewardId)}
    {@const short = r.starCost - stars}
    <div class="row reward">
      <ChoreIcon {color} icon={iconFor(r.icon ?? '')} />
      <span class="row-title"
        ><span class="row-name">{r.title}</span>
        {#if last && 'failed' in last && last.failed === r.rewardId}
          <Text element="span" variant="status" role="alert"
            ><Icon icon={CircleAlert} />Not redeemed. Try again.</Text
          >
        {:else if short > 0}
          <Text element="span" variant="status">{short} more {short === 1 ? 'star' : 'stars'}</Text>
        {/if}
      </span>
      <StarCount value={r.starCost} variant="reward" />
      {#if short <= 0}
        <Button
          type="button"
          appearance="primary"
          disabled={busy}
          aria-label="Redeem {r.title} for {r.starCost} stars"
          onclick={() => onredeem(r)}>Redeem</Button
        >
      {/if}
    </div>
  {:else}
    <ChoreMessage {color}
      >No rewards yet. Add them in the Rewards tab of the Daylight sheet.</ChoreMessage
    >
  {/each}
  <!-- always mounted, so the announcement isn't lost; last, so the first row keeps no rule -->
  <p class="sr-only" role="status">{last && 'title' in last ? `Redeemed ${last.title}` : ''}</p>
</div>

<style>
  .kid-body {
    padding: var(--s-1) var(--s-4) var(--s-3);
    flex: 1;
    min-height: 0;
  }

  .kid-body[data-compact='true'] {
    padding-inline: var(--s-2);
  }

  .row.reward {
    display: grid;
    grid-template-columns: var(--chore-icon-size) minmax(0, 1fr) auto calc(var(--row) + var(--s-5));
    align-items: center;
    gap: var(--s-3);
    min-height: var(--checklist-chore-height);
    padding: var(--gap-col) 0;
    border-top: var(--chore-note-rule) solid var(--hairline);
    font-size: var(--t-l);
    font-weight: 700;
    width: 100%;
    text-align: left;
  }

  .kid-body[data-compact='true'] .row.reward {
    font-size: var(--t-m);
  }

  /* The first reward starts without a divider, including after the summary paragraph. */
  .row.reward:first-of-type {
    border-top: 0;
  }

  .row-title {
    flex: 1;
    min-width: 0;
  }

  .row-name {
    overflow-wrap: break-word;
  }

  /* The Button atom owns the action in the last grid column. */
  .reward :global(.btn) {
    --btn-disabled-opacity: var(--reward-disabled-opacity);
    --btn-disabled-cursor: default;

    width: 100%;
    padding: 0;
  }
</style>
