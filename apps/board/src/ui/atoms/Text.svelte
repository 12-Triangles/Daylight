<script lang="ts">
  import type { HTMLAttributes } from 'svelte/elements';

  const classes = {
    headline: 'headline',
    'card-title': 'card-title',
    meta: 'card-meta',
    group: 'group-label',
    'kid-group': 'group-label',
    'aisle-group': 'group-label',
    'phone-title': 'p-title',
    'phone-headline': 'p-headline',
    'phone-body': 'p-body',
    status: 'row-sub',
    'kid-status': 'row-sub',
    'strong-status': 'row-sub',
  } as const;

  interface Props extends HTMLAttributes<HTMLElement> {
    element: 'h1' | 'h2' | 'h3' | 'h4' | 'p' | 'span';
    variant: keyof typeof classes;
  }

  let { element, variant, class: cls, children, ...rest }: Props = $props();
</script>

<svelte:element this={element} {...rest} class={[classes[variant], cls]} data-text={variant}>
  {@render children?.()}
</svelte:element>

<style>
  :where(.card-title) {
    font-size: var(--t-l);
    font-weight: 800;
    line-height: 1.1;
    margin-bottom: var(--text-card-title-space-override, var(--text-card-title-space));
  }

  :where(.card-meta) {
    font-size: var(--t-xs);
    font-weight: 700;
    color: var(--ink-2);
  }

  /* Counts wait for the list’s first snapshot. */
  :where(.card-meta.sr-hidden) {
    visibility: hidden;
  }

  :where(.headline) {
    margin-bottom: var(--headline-space, 0);
    font-size: var(--t-xl);
    font-weight: 800;
    line-height: 1.1;
  }

  :where(.p-title) {
    display: var(--phone-title-layout, block);
    align-items: center;
    gap: var(--s-1);
    font-size: var(--p-m);
    font-weight: 800;
    margin-bottom: var(--phone-title-space, var(--s-1));
  }

  :where(.p-headline) {
    font-size: var(--p-xl);
    font-weight: 800;
    line-height: 1.1;
  }

  :where(.p-body) {
    font-size: var(--p-s);
    font-weight: 700;
    color: var(--ink-2);
    line-height: 1.35;
  }

  /* An inline Icon atom owns its SVG scope. Align it to phone body copy. */
  :where(.p-body) :global(.icon) {
    vertical-align: var(--inline-icon-align);
  }

  :where(.group-label) {
    font-size: var(--t-xs);
    font-weight: 800;
    color: var(--ink-2);
    padding: var(--text-group-top-override, var(--text-group-top)) 0 var(--text-group-bottom);
  }

  :where(.group-label:first-child) {
    padding-top: var(--text-group-top-override, 0);
  }

  [data-text='kid-group'] {
    font-size: var(--t-l);
    color: var(--ink);
    padding: var(--s-4) 0 var(--s-1);
  }

  [data-text='aisle-group'] {
    font-size: var(--t-s);
    color: var(--ink);
    padding-top: var(--s-3);
  }
  :where(.row-sub) {
    display: flex;
    align-items: center;
    gap: var(--s-1);
    font-size: var(--t-xs);
    font-weight: 700;
    color: var(--ink-2);
  }

  [data-text='kid-status'] {
    font-size: var(--t-m);
  }

  [data-text='strong-status'] {
    font-size: var(--t-s);
  }
</style>
