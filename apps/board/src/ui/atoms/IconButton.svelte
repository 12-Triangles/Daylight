<script lang="ts">
  import type { IconNode } from 'lucide';
  import type { HTMLAnchorAttributes, HTMLAttributes } from 'svelte/elements';
  import Icon from './Icon.svelte';

  interface Props extends HTMLAttributes<HTMLElement> {
    icon: IconNode;
    variant?: 'board' | 'phone' | 'phone-add';
    href?: string;
    onlink?: HTMLAnchorAttributes['onclick'];
    type?: 'button' | 'submit';
    disabled?: boolean;
    'aria-label': string;
  }

  let {
    icon,
    variant = 'board',
    href,
    onlink,
    type = 'button',
    disabled,
    class: cls,
    ...rest
  }: Props = $props();
  const classes = $derived([
    variant === 'board' ? 'icon-btn' : variant === 'phone' ? 'p-icon-btn' : 'p-add-btn',
    cls,
  ]);
</script>

{#if href}
  <a {...rest} class={classes} {href} onclick={onlink}><Icon {icon} /></a>
{:else}
  <button {...rest} class={classes} {type} {disabled}><Icon {icon} /></button>
{/if}

<style>
  .icon-btn,
  .p-icon-btn,
  .p-add-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--ink-2);
  }

  .icon-btn {
    width: var(--btn-height);
    height: var(--btn-height);
    border-radius: var(--r-pill);
    font-size: var(--s-5);
    background: var(--ground);
  }

  .p-icon-btn,
  .p-add-btn {
    width: var(--p-hit);
    height: var(--p-hit);
    border-radius: 50%;
    font-size: var(--p-l);
  }

  .p-icon-btn[aria-current='page'] {
    color: var(--ink);
    background: var(--ground);
  }

  .p-add-btn {
    width: var(--p-field-height);
    height: var(--p-field-height);
    background: var(--ink);
    color: var(--on-ink);
    flex: none;
  }

  a {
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
</style>
