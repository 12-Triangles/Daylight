<script lang="ts">
  import markDark from '../../../../../brand/daylight/over-the-hill/masters/mark.svg';
  import markLight from '../../../../../brand/daylight/over-the-hill/masters/mark-reversed.svg';
  import { RefreshCw, Settings } from 'lucide';
  import type { Action } from 'svelte/action';
  import Badge from '../atoms/Badge.svelte';
  import IconButton from '../atoms/IconButton.svelte';
  import AdultLockButton from '../molecules/AdultLockButton.svelte';
  import ClockButton from '../molecules/ClockButton.svelte';
  import Tab, { type FollowLink, type TabOption } from '../molecules/Tab.svelte';
  import WeatherReadout, { type WeatherDisplay } from '../molecules/WeatherReadout.svelte';

  interface Props {
    phone?: boolean;
    options?: readonly TabOption[];
    settingsPath?: string;
    selected: string;
    date: string;
    clock?: string;
    lag?: string | null;
    weather?: WeatherDisplay | null;
    unlocked?: boolean;
    inert?: boolean;
    follow?: FollowLink;
    slide?: Action<HTMLElement, unknown>;
    ontimer?: () => void;
    onlock?: () => void;
  }

  let {
    phone = false,
    options = [],
    settingsPath,
    selected,
    date,
    clock = '',
    lag,
    weather,
    unlocked = false,
    inert = false,
    follow,
    slide = () => {},
    ontimer,
    onlock,
  }: Props = $props();
</script>

<header class={phone ? 'p-top' : 'topbar'} {inert}>
  {#if phone}
    <!-- The Daylight D; on the board it opens the adult menu. -->
    <img class="brand-mark mark-dark" src={markDark} alt="Daylight" />
    <img class="brand-mark mark-light" src={markLight} alt="Daylight" />
    <span class="p-top-date">{date}</span>
    {#if weather}<WeatherReadout {weather} variant="phone" />{/if}
    {#if settingsPath}<IconButton
        icon={Settings}
        variant="phone"
        href={settingsPath}
        aria-label="Settings"
        aria-current={selected === settingsPath ? 'page' : undefined}
        onlink={follow}
      />{/if}
  {:else}
    <nav class="tabs" aria-label="Screens" use:slide={selected}>
      {#each options as option (option.path)}
        <Tab {option} current={option.path === selected} {follow} />
      {/each}
    </nav>
    <div class="topbar-right">
      {#if lag}
        <Badge scale="lag" class="lag" icon={RefreshCw}
          ><span class="sr-only">{'Updated '}</span>{lag}<span class="sr-only">{' ago'}</span
          ></Badge
        >
      {/if}
      {#if weather}<WeatherReadout {weather} />{/if}
      <!-- The date steps aside when both the lag badge and the Lock pill need the gutter. -->
      <ClockButton {clock} {date} showDate={!(lag && unlocked)} onclick={ontimer} />
      <AdultLockButton {unlocked} onclick={onlock} />
    </div>
  {/if}
</header>

<style>
  header {
    display: flex;
    align-items: center;
    gap: var(--gap-col);
    background: var(--surface);
    box-shadow: var(--shadow-bar);
    position: relative;
  }

  .brand-mark {
    width: var(--s-4);
    height: var(--s-4);
    flex: none;
  }

  .mark-light,
  :global([data-theme='night']) .mark-dark {
    display: none;
  }

  :global([data-theme='night']) .mark-light {
    display: block;
  }

  .topbar {
    padding: var(--s-3) var(--gutter);
    z-index: 1;
  }

  .tabs {
    display: flex;
    /* The selected fill slides under every label. */
    isolation: isolate;
  }

  .topbar-right {
    margin-left: auto;
    display: flex;
    align-items: center;
    gap: var(--gap-col);
  }

  .p-top {
    min-height: calc(var(--phone-top-height) + env(safe-area-inset-top));
    padding: env(safe-area-inset-top) var(--phone-top-inset) 0 var(--s-2);
  }

  .p-top-date {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: var(--p-s);
    font-weight: 800;
    font-variant-numeric: tabular-nums;
  }
</style>
