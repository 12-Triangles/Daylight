<script lang="ts">
  import DaylightLoader from '../atoms/DaylightLoader.svelte';
  import FieldGroup from '../molecules/FieldGroup.svelte';
  import Card from '../atoms/Card.svelte';
  import CardHeader from '../molecules/CardHeader.svelte';
  import Text from '../atoms/Text.svelte';
  import { ChevronDown, CircleAlert, Plus } from 'lucide';
  import type { Snippet } from 'svelte';
  import type { Item } from '../../app/home-logic';
  import type { ListView } from '../../app/lists-logic';
  import Button from '../atoms/Button.svelte';
  import Icon from '../atoms/Icon.svelte';
  import TextField from '../atoms/TextField.svelte';

  interface Props {
    title: string;
    grocery: boolean;
    view: ListView;
    loaded: boolean;
    unavailable?: boolean;
    addFailed: boolean;
    showChecked: boolean;
    row: Snippet<[Item]>;
    onadd: (field: HTMLInputElement) => void;
    ontogglechecked: () => void;
  }

  let {
    title,
    grocery,
    view,
    loaded,
    unavailable = false,
    addFailed,
    showChecked,
    row,
    onadd,
    ontogglechecked,
  }: Props = $props();
  let input = $state<HTMLInputElement>();

  function submit(event: SubmitEvent): void {
    event.preventDefault();
    if (input) onadd(input);
  }
</script>

<Card element="section" class="list-card" aria-labelledby="list-title">
  <CardHeader>
    <Text element="h1" variant="headline" id="list-title">{title}</Text>
    <Text element="span" variant="meta" class={{ 'sr-hidden': !loaded }}
      >{view.toGet}
      {grocery ? 'to get' : 'to do'} ·
      {view.checked.length} checked</Text
    >
  </CardHeader>
  <FieldGroup element="form" onsubmit={submit}>
    <TextField
      bind:element={input}
      autocomplete="off"
      enterkeyhint="done"
      maxlength={200}
      placeholder="Add to {title}"
      aria-label="Add to {title}"
    />
    <Button type="submit" appearance="primary"><Icon icon={Plus} />Add</Button>
  </FieldGroup>
  {#if addFailed}
    <Text element="p" variant="status" class="add-error" role="status">
      <Icon icon={CircleAlert} />Not saved yet. Try again.
    </Text>
  {/if}
  <div class="aisles scroll">
    {#each view.columns as col, n (n)}
      <div>
        {#each col as g (g.label)}
          <div class="aisle">
            {#if g.label}
              <Text element="h2" variant="aisle-group">{g.label}</Text>
            {/if}
            {#each g.items as i (i.id)}
              {@render row(i)}
            {/each}
          </div>
        {/each}
      </div>
    {/each}
    {#if !loaded}
      {#if unavailable}<p>List items are unavailable.</p>{:else}<DaylightLoader
          label="Loading items…"
        />{/if}
    {:else if !view.toGet}
      <Text element="p" variant="meta" class="list-empty">
        {#if view.checked.length}
          All checked.
        {:else}
          {title} is empty. Add something above or from your phone.
        {/if}
      </Text>
    {/if}
  </div>
  {#if view.checked.length}
    <button
      type="button"
      class="checked-toggle"
      aria-expanded={showChecked}
      onclick={ontogglechecked}
    >
      <Icon icon={ChevronDown} class={showChecked ? 'open' : undefined} />Checked ·
      {view.checked.length}
    </button>
    {#if showChecked}
      <div class="checked scroll">
        {#each view.checked as i (i.id)}
          {@render row(i)}
        {/each}
      </div>
    {/if}
  {/if}
</Card>

<style>
  /* The layout belongs to this section, and Card renders its surface in its own scope. */
  :global(.card.list-card) {
    flex: var(--list-panel-flex, 1);
    display: flex;
    flex-direction: column;
  }

  /* The Text atom renders the form error inside the card. */
  :global(.card.list-card > .add-error) {
    margin-bottom: var(--s-2);
  }

  /* aisle groups in two columns (grid, not multi-column: Chrome 111 stylelint) */
  .aisles {
    display: grid;
    grid-template-columns: repeat(var(--list-columns, 2), minmax(0, 1fr));
    gap: 0 var(--list-column-gap);
    align-items: start;
    align-content: start;
    flex: 1;
    min-height: 0;
  }

  .aisle {
    padding-bottom: var(--list-aisle-space);
  }

  /* The Text atom renders the empty message as a direct grid item. */
  .aisles > :global(.list-empty) {
    grid-column: 1 / -1;
    padding-top: var(--s-3);
  }

  .checked-toggle {
    display: flex;
    align-items: center;
    --press: var(--press-wide);
    --icon-size: var(--t-m);

    gap: var(--list-toggle-gap);
    height: var(--row);
    width: 100%;
    border-top: var(--list-toggle-divider) solid var(--hairline);
    font-size: var(--t-s);
    font-weight: 800;
    color: var(--ink-2);
  }

  /* The chevron is the Icon atom's SVG, so it is outside this component's scope. */
  .checked-toggle :global(.icon) {
    transition: transform var(--m-moderate-exit) var(--ease-exit);
  }

  .checked-toggle :global(.icon.open) {
    transform: rotate(180deg);
    transition-duration: var(--m-moderate);
    transition-timing-function: var(--ease-enter);
  }

  @media (prefers-reduced-motion: reduce) {
    .checked-toggle :global(.icon) {
      transition: none;
    }
  }

  .checked {
    max-height: var(--list-checked-max, var(--list-checked-board-max));
  }
</style>
