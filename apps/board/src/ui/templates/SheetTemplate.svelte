<script lang="ts">
  import { onMount, type Snippet } from 'svelte';
  import type { TransitionConfig } from 'svelte/transition';

  interface Props {
    variant: 'pin' | 'event' | 'timer' | 'update';
    labelledby: string;
    phone?: boolean;
    focus?: string;
    enter: () => { readonly scrim: string; readonly sheet: string };
    leave: (node: Element, options?: { scale?: boolean }) => TransitionConfig;
    onactivate?: () => () => void;
    onkeydown?: (event: KeyboardEvent) => void;
    element?: HTMLDivElement;
    children: Snippet;
  }

  let {
    variant,
    labelledby,
    phone = false,
    focus,
    enter,
    leave,
    onactivate,
    onkeydown,
    element = $bindable(),
    children,
  }: Props = $props();

  // The entrance spring starts once per mounted sheet.
  // svelte-ignore state_referenced_locally
  const style = enter();
  onMount(() => {
    if (!focus && !onactivate) return undefined;
    const opener = document.activeElement as HTMLElement | null;
    const release = onactivate?.();
    // Unprompted sheets focus their frame so Enter cannot trigger the primary action.
    const target =
      focus === 'self' ? element : focus ? element?.querySelector<HTMLElement>(focus) : undefined;
    target?.focus();
    return () => {
      release?.();
      if (focus) setTimeout(() => opener?.focus());
    };
  });
</script>

<svelte:document {onkeydown} />

<div class="scrim" style={style.scrim} out:leave|global={{ scale: false }}>
  <div
    class={['sheet', variant !== 'pin' && `${variant}-sheet`]}
    data-sheet={variant}
    data-phone={phone}
    style={style.sheet}
    out:leave|global
    role="dialog"
    aria-modal="true"
    aria-labelledby={labelledby}
    tabindex={focus === 'self' ? -1 : undefined}
    bind:this={element}
  >
    {@render children()}
  </div>
</div>

<style>
  .scrim {
    position: fixed;
    inset: 0;
    z-index: 2;
    background: var(--scrim);
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .sheet {
    width: var(--sheet-width);
    background: var(--surface);
    border-radius: var(--r-card);
    box-shadow: var(--shadow-sheet);
    padding: var(--sheet-inset) var(--sheet-inset) var(--s-6);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--sheet-gap);
  }

  .sheet[data-sheet='event'] {
    width: var(--event-sheet-width);
    max-height: calc(100dvh - 2 * var(--s-6));
    overflow-y: auto;
    align-items: stretch;
    gap: 0;
  }

  .sheet[data-phone='true'] {
    --sheet-actions-wrap: wrap;
    width: calc(100vw - 2 * var(--s-2));
    padding: var(--s-2);
  }

  .sheet[data-sheet='event'][data-phone='true'] {
    max-height: calc(100dvh - 2 * var(--s-2));
  }

  .sheet[data-sheet='update'][data-phone='true'] {
    gap: var(--s-2);
    --update-notes-height: 50dvh;
  }
</style>
