<script module lang="ts">
  import type { IconNode } from 'lucide';
  import type { HTMLAnchorAttributes } from 'svelte/elements';

  export type FollowLink = NonNullable<HTMLAnchorAttributes['onclick']>;
  export interface TabOption {
    path: string;
    label: string;
    icon?: IconNode;
    count?: number;
  }
</script>

<script lang="ts">
  import Icon from '../atoms/Icon.svelte';

  interface Props {
    option: TabOption;
    current: boolean;
    phone?: boolean;
    follow?: FollowLink;
  }

  let { option, current, phone = false, follow }: Props = $props();
</script>

<a
  class={phone ? 'phone-tab' : 'tab'}
  href={option.path}
  aria-current={current ? 'page' : undefined}
  onclick={follow}
  >{#if option.icon}<Icon icon={option.icon} />{/if}{option.label}{#if option.count}<span
      class="badge-count">{option.count}<span class="sr-only">{' waiting'}</span></span
    >{/if}</a
>

<style>
  a {
    position: relative;
    color: var(--ink-2);
    font-weight: 700;
    align-items: center;
    transition:
      transform var(--m-fast-exit) var(--ease-exit),
      opacity var(--m-fast-exit) var(--ease-exit);
  }

  a:active {
    opacity: 0.72;
    transform: scale(var(--press));
    transition-duration: var(--m-fast);
    transition-timing-function: var(--ease-enter);
  }

  .tab {
    height: var(--btn-height);
    padding: 0 var(--s-3);
    border-radius: var(--r-pill);
    font-size: var(--t-l);
    display: inline-flex;
  }

  .tab[aria-current='page'] {
    color: var(--on-ink);
  }

  .tab[aria-current='page']::before {
    content: '';
    position: absolute;
    inset: 0;
    z-index: -1;
    border-radius: inherit;
    background: var(--ink);
    transform-origin: left center;
  }

  .phone-tab {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: var(--phone-tab-gap);
    min-height: var(--phone-tab-height);
    font-size: var(--p-xs);
    --icon-size: var(--phone-tab-icon);
  }

  .phone-tab[aria-current='page'] {
    color: var(--ink);
    font-weight: 800;
  }

  .badge-count {
    position: absolute;
    top: 0;
    left: 54%;
    min-width: var(--phone-tab-count);
    height: var(--phone-tab-count);
    padding: 0 var(--seg-inset);
    border-radius: var(--r-pill);
    background: var(--ink);
    color: var(--on-ink);
    font-size: var(--p-xs);
    font-weight: 800;
    line-height: var(--phone-tab-count);
    text-align: center;
  }
</style>
