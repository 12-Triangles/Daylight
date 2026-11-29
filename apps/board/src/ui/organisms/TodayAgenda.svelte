<script lang="ts">
  import { Sparkles } from 'lucide';
  import type { HTMLAnchorAttributes } from 'svelte/elements';
  import type { Chip } from '../../app/home-logic';
  import Badge from '../atoms/Badge.svelte';
  import Card from '../atoms/Card.svelte';
  import CardLink from '../atoms/CardLink.svelte';
  import Text from '../atoms/Text.svelte';
  import CardHeader from '../molecules/CardHeader.svelte';
  import EventChip from '../molecules/EventChip.svelte';

  interface Props {
    events: readonly Chip[];
    nowAt: number;
    clock: string;
    subtitle: (id: string) => string;
    kida: (id: string) => boolean;
    follow?: HTMLAnchorAttributes['onclick'];
  }

  let { events, nowAt, clock, subtitle, kida, follow }: Props = $props();
</script>

<Card element="section" variant="phone" aria-labelledby="today-title">
  <CardHeader phone>
    <Text element="h2" variant="phone-title" id="today-title">Today</Text>
    <CardLink href="/calendar" onclick={follow}>Week</CardLink>
  </CardHeader>
  <div class="agenda">
    {#each events as c, n (c.id)}
      {#if n === nowAt}
        <div class="now-mark" aria-hidden="true">
          <span>{clock}</span><i></i>
        </div>
      {/if}
      {@const s = subtitle(c.id)}
      <div class="ag">
        <span class="ag-time">{c.time}</span>
        <EventChip mode="agenda" title={c.title} subtitle={s} color={c.color} past={c.past}>
          {#snippet badges()}
            {#if kida(c.id)}
              <Badge tone="surface" scale="compact" class="kida" icon={Sparkles}>KIDA</Badge>
            {/if}
          {/snippet}
        </EventChip>
      </div>
    {:else}
      <Text element="p" variant="phone-body">Nothing planned today.</Text>
    {/each}
  </div>
</Card>

<style>
  .agenda {
    display: flex;
    flex-direction: column;
    gap: var(--s-1);
  }

  .ag {
    display: grid;
    grid-template-columns: var(--schedule-phone-time-width) minmax(0, 1fr);
    gap: var(--schedule-weather-gap);
    align-items: start;
  }

  .ag-time {
    font-size: var(--p-xs);
    font-weight: 700;
    color: var(--ink-2);
    padding-top: var(--gap-col);
    text-align: right;
  }

  .now-mark {
    display: grid;
    grid-template-columns: var(--schedule-phone-time-width) minmax(0, 1fr);
    gap: var(--schedule-weather-gap);
    align-items: center;
  }

  .now-mark span {
    font-size: var(--p-xs);
    font-weight: 800;
    color: var(--accent);
    text-align: right;
  }

  .now-mark i {
    height: var(--phone-now-line);
    background: var(--accent);
    border-radius: var(--phone-now-radius);
  }
</style>
