<script lang="ts">
  import type { Snippet } from 'svelte';

  interface Props {
    title: string;
    color: string;
    time?: string;
    subtitle?: string;
    past?: boolean;
    pending?: boolean;
    mode?: 'day' | 'month' | 'button' | 'agenda' | 'grid';
    split?: boolean;
    short?: boolean;
    hideTime?: boolean;
    style?: string;
    badges?: Snippet;
    onopen?: () => void;
  }

  let {
    title,
    color,
    time,
    subtitle,
    past = false,
    pending = false,
    mode = 'day',
    split = false,
    short = false,
    hideTime = false,
    style,
    badges,
    onopen,
  }: Props = $props();

  const element = $derived(
    mode === 'month' ? 'span' : mode === 'grid' || mode === 'button' ? 'button' : 'div',
  );
  const fill = $derived(`var(--${color}${past && color !== 'family' ? '-tint' : ''})`);
</script>

<!-- svelte-ignore a11y_no_static_element_interactions (Only the native button receives a click handler.) -->
<svelte:element
  this={element}
  type={element === 'button' ? 'button' : undefined}
  class={['ev', { past, pending, split, 'ev-month': mode === 'month', 'ev-line': short }]}
  data-chip={mode}
  onclick={element === 'button' ? onopen : undefined}
  {style}
  style:--event-fill={fill}
>
  {#if time !== undefined}<span class={['ev-time', hideTime && 'sr-only']}
      >{time}{#if mode === 'grid'}{' '}{/if}</span
    >{/if}<span class="ev-title"
    >{title}{#if subtitle}<span class="ev-sub">{subtitle}</span>{/if}</span
  >{@render badges?.()}
</svelte:element>

<style>
  .ev {
    flex: none;
    border-radius: var(--r-chip);
    padding: var(--event-inset) var(--event-inset) var(--event-bottom);
    color: var(--ink);
    background: var(--event-fill);
    hyphens: auto;
  }

  button.ev {
    display: block;
    width: 100%;
    min-height: var(--hit);
    text-align: left;
    flex-wrap: var(--event-button-wrap, nowrap);
  }

  .ev-time {
    display: block;
    font-size: var(--t-xs);
    font-weight: 600;
    line-height: 1.2;
  }

  .ev-title {
    display: block;
    font-size: var(--t-s);
    font-weight: 800;
    line-height: 1.18;
    overflow-wrap: break-word;
  }

  .ev-sub {
    display: flex;
    align-items: center;
    gap: var(--badge-compact-gap);
    font-size: var(--p-xs);
    font-weight: 600;
  }

  .ev.past .ev-title {
    color: var(--ink-2);
    font-weight: 700;
  }

  .ev.past .ev-time {
    color: var(--ink-2);
  }

  .ev.pending {
    outline: var(--event-pending-ring) dashed var(--ink-2);
    outline-offset: calc(-1 * var(--event-pending-ring));
  }

  .ev.ev-month {
    display: block;
    padding: var(--event-tight) var(--event-small-inset);
  }

  .ev.ev-month .ev-time,
  .ev.ev-month .ev-title {
    font-size: var(--t-xs);
    line-height: 1.15;
  }

  .ev.ev-month .ev-title {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .ev[data-chip='grid'] {
    position: absolute;
    width: auto; /* the lane layout supplies the width */
    overflow: hidden;
  }

  .ev.ev-line {
    display: flex;
    align-items: center;
    gap: var(--event-tight);
    padding: var(--s-1) var(--event-small-inset);
    white-space: nowrap;
    overflow: hidden;
    font-size: var(--t-m);
    font-weight: 700;
  }

  .ev.ev-line .ev-time,
  .ev.ev-line .ev-title {
    display: inline;
    font-size: var(--t-xs);
    line-height: 1.2;
  }

  .ev.ev-line .ev-title {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .ev.split {
    padding: var(--event-small-inset) var(--event-tight);
  }

  .ev.split .ev-title {
    font-size: var(--t-xs);
    font-weight: 700;
    overflow-wrap: normal;
    hyphens: manual;
  }

  .ev[data-chip='agenda'] {
    border-radius: var(--p-r-chip);
    padding: var(--event-small-inset) var(--event-inset);
    min-height: var(--event-phone-height);
    display: flex;
    align-items: center;
    gap: var(--event-small-inset);
  }

  .ev[data-chip='agenda'] .ev-title {
    flex: 1;
    min-width: 0;
    font-size: var(--p-s);
    font-weight: 700;
  }
</style>
