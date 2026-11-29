<script lang="ts">
  import { Check } from 'lucide';
  import { colorOf, type Member } from '../../app/home-logic';
  import type { kidSummary } from '../../app/phone-logic';
  import Avatar from '../atoms/Avatar.svelte';
  import Card from '../atoms/Card.svelte';
  import Icon from '../atoms/Icon.svelte';
  import Text from '../atoms/Text.svelte';
  import CardHeader from '../molecules/CardHeader.svelte';
  import ChecklistRow from '../molecules/ChecklistRow.svelte';

  interface Props {
    kids: readonly { kid: Member; summary: ReturnType<typeof kidSummary> }[];
  }

  let { kids }: Props = $props();
</script>

<Card element="section" variant="phone" aria-labelledby="p-chores-title">
  <CardHeader phone
    ><Text element="h2" variant="phone-title" id="p-chores-title">Chores</Text></CardHeader
  >
  {#each kids as { kid, summary } (kid.memberId)}
    <ChecklistRow title={kid.name} checked={false} summary>
      {#snippet before()}
        <Avatar color={colorOf(kid.color)} initial={kid.name.charAt(0)} size="phone" />
      {/snippet}
      {#snippet after()}
        <span class="meta"
          >{#if summary.done}<Icon icon={Check} />{/if}{summary.text}</span
        >
      {/snippet}
    </ChecklistRow>
  {/each}
</Card>
