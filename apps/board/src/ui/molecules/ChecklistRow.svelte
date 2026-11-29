<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { TransitionConfig } from 'svelte/transition';
  import Checkbox from '../atoms/Checkbox.svelte';

  interface Props {
    title: string;
    checked: boolean;
    justChecked?: boolean;
    color?: string;
    density?: 'regular' | 'chore' | 'compact' | 'kid' | 'phone';
    checkSide?: 'start' | 'end';
    summary?: boolean;
    before?: Snippet;
    details?: Snippet;
    after?: Snippet;
    ontoggle?: () => void;
    onleave?: (node: HTMLButtonElement) => TransitionConfig;
  }

  let {
    title,
    checked,
    justChecked = false,
    color,
    density = 'regular',
    checkSide = 'start',
    summary = false,
    before,
    details,
    after,
    ontoggle,
    onleave,
  }: Props = $props();

  const phone = $derived(density === 'phone');
  const checkSize = $derived(phone ? 'phone' : density === 'regular' ? 'regular' : 'kid');

  function leave(node: HTMLButtonElement): TransitionConfig {
    return onleave?.(node) ?? { duration: 0 };
  }
</script>

{#snippet indicator()}
  <Checkbox {checked} {color} size={checkSize} />
{/snippet}

{#if summary}
  <div class="p-row">
    {@render before?.()}
    <span class="row-title">{title}</span>
    {@render after?.()}
  </div>
{:else}
  <button
    type="button"
    class={[phone ? 'p-row' : 'row', { done: checked, 'just-done': justChecked }]}
    data-density={density}
    aria-pressed={checked}
    onclick={ontoggle}
    out:leave|global
  >
    {#if checkSide === 'start'}{@render indicator()}{/if}
    {@render before?.()}
    <span class="row-title"
      >{#if phone}{title}{:else}<span class="row-name">{title}</span
        >{/if}{@render details?.()}</span
    >
    {@render after?.()}
    {#if checkSide === 'end'}{@render indicator()}{/if}
  </button>
{/if}

<style>
  .row,
  .p-row {
    --press: var(--press-wide);
    display: flex;
    align-items: center;
    gap: var(--checklist-gap);
    min-height: var(--row);
    padding: var(--checklist-padding) 0;
    border-top: var(--checklist-divider) solid var(--hairline);
    font-size: var(--t-m);
    font-weight: 700;
    width: 100%;
    text-align: left;
  }

  .p-row {
    gap: var(--checklist-phone-gap);
    min-height: var(--p-row);
    padding: var(--s-1) 0;
    border-top-width: var(--checklist-phone-divider);
    font-size: var(--p-s);
  }

  .row:first-child,
  .p-row:first-of-type {
    border-top: 0;
  }

  /* Group headings and previous-completion summaries are rendered by the owning section. */
  :global(.group-label) + .row,
  :global(.summary) + .row {
    border-top: 0;
  }

  .row[data-density='chore'],
  .row[data-density='compact'],
  .row[data-density='kid'] {
    min-height: var(--checklist-chore-height);
    font-size: var(--t-l);
    gap: var(--s-3);
  }

  .row[data-density='compact'] {
    font-size: var(--t-m);
  }

  .row[data-density='kid'] {
    min-height: var(--checklist-kid-height);
    font-size: var(--t-xl);
  }

  .row[data-density='chore'] .row-name,
  .row[data-density='compact'] .row-name,
  .row[data-density='kid'] .row-name {
    overflow-wrap: break-word;
  }

  .row-title {
    flex: 1;
    min-width: 0;
  }

  .done .row-title {
    color: var(--ink-2);
  }

  .row.done .row-name {
    text-decoration: line-through;
    /* stylelint-disable-next-line plugin/no-unsupported-browser-features -- Chrome 111 supports text-decoration-thickness. */
    text-decoration-thickness: var(--checklist-strike);
  }

  .p-row.done .row-title {
    text-decoration: line-through;
  }
  /* Row snippets supply the phone detail and trailing metadata nodes. */
  .p-row :global(.ev-sub) {
    display: flex;
    align-items: center;
    gap: var(--text-group-bottom);
    font-size: var(--p-xs);
    font-weight: 600;
  }

  .p-row :global(.meta) {
    --icon-size: var(--p-m);
    font-size: var(--p-xs);
    font-weight: 700;
    color: var(--ink-2);
    display: inline-flex;
    align-items: center;
    gap: var(--seg-inset);
    text-align: right;
  }
</style>
