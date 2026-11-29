<script lang="ts">
  import { Gift } from 'lucide';
  import type { Snippet } from 'svelte';
  import Avatar from '../atoms/Avatar.svelte';
  import Button from '../atoms/Button.svelte';
  import Card from '../atoms/Card.svelte';
  import Icon from '../atoms/Icon.svelte';
  import StarCount from '../molecules/StarCount.svelte';

  interface Props {
    person?: { id: string; name: string; color: string; stars: number; ticking: boolean };
    label?: string;
    solo?: boolean;
    compact?: boolean;
    rewardsOpen?: boolean;
    onenter?: () => void;
    onrewards?: () => void;
    children: Snippet;
  }

  let {
    person,
    label,
    solo = false,
    compact = false,
    rewardsOpen = false,
    onenter,
    onrewards,
    children,
  }: Props = $props();
</script>

<Card
  element="section"
  class={['kid', { 'km-list': solo }]}
  aria-labelledby={person ? `kid-${person.id}` : undefined}
  aria-label={label}
>
  {#if person}
    <div class="kid-head" data-compact={compact}>
      {#if onenter}
        <Avatar
          element="button"
          size="large"
          color={person.color}
          initial={person.name.charAt(0)}
          class="kid-enter"
          aria-label="Kid mode for {person.name}"
          onclick={onenter}
        />
      {:else}
        <Avatar color={person.color} initial={person.name.charAt(0)} size="large" />
      {/if}
      <h2 class="kid-name" id="kid-{person.id}">{person.name}</h2>
      <StarCount value={person.stars} ticking={person.ticking} />
      {#if onrewards}
        <Button type="button" class="rewards-toggle" aria-pressed={rewardsOpen} onclick={onrewards}
          ><Icon icon={Gift} />Rewards</Button
        >
      {/if}
    </div>
  {/if}
  {@render children()}
</Card>

<style>
  /* Card renders the chore column's surface in its own scope. */
  :global(.card.kid) {
    display: flex;
    flex-direction: column;
    padding: 0;
    overflow: hidden;
  }

  :global(.card.kid.km-list) {
    flex: 1;
    min-height: 0;
  }

  .kid-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--chore-column-heading-gap);
    padding: var(--gutter) var(--s-4);
  }

  .kid-head[data-compact='true'] {
    padding-inline: var(--s-2);
  }

  .kid-name {
    flex: 1;
    font-size: var(--t-xl);
    font-weight: 800;
  }

  /* Keep compact headings at two rows so the chore bodies start level. */
  .kid-head[data-compact='true'] .kid-name {
    flex-basis: calc(100% - var(--avatar-large) - var(--chore-column-heading-gap));
  }

  /* The selected Rewards control belongs to the Button atom's scope. */
  .kid-head :global(.rewards-toggle[aria-pressed='true']) {
    background: var(--ink);
    color: var(--on-ink);
  }
</style>
