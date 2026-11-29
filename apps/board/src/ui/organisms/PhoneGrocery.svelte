<script lang="ts">
  import FieldGroup from '../molecules/FieldGroup.svelte';
  import { CircleAlert, Plus } from 'lucide';
  import type { HTMLAnchorAttributes } from 'svelte/elements';
  import type { Item, groceryCard } from '../../app/home-logic';
  import Card from '../atoms/Card.svelte';
  import CardLink from '../atoms/CardLink.svelte';
  import Icon from '../atoms/Icon.svelte';
  import IconButton from '../atoms/IconButton.svelte';
  import Text from '../atoms/Text.svelte';
  import TextField from '../atoms/TextField.svelte';
  import CardHeader from '../molecules/CardHeader.svelte';
  import ChecklistRow from '../molecules/ChecklistRow.svelte';

  interface Props {
    grocery: ReturnType<typeof groceryCard>;
    loaded: boolean;
    canAdd: boolean;
    addFailed: boolean;
    failed: (item: Item) => boolean;
    onadd: (field: HTMLInputElement) => void;
    ontoggle: (item: Item) => void;
    follow?: HTMLAnchorAttributes['onclick'];
  }

  let { grocery, loaded, canAdd, addFailed, failed, onadd, ontoggle, follow }: Props = $props();
  let input = $state<HTMLInputElement>();

  function submit(event: SubmitEvent): void {
    event.preventDefault();
    if (input) onadd(input);
  }
</script>

<Card element="section" variant="phone" aria-labelledby="p-grocery-title">
  <CardHeader phone>
    <Text element="h2" variant="phone-title" id="p-grocery-title">Grocery</Text>
    {#if loaded}
      <CardLink href="/lists" onclick={follow}
        >{grocery.count} {grocery.count === 1 ? 'item' : 'items'}</CardLink
      >
    {/if}
  </CardHeader>
  {#if canAdd}
    <FieldGroup element="form" phone onsubmit={submit}>
      <TextField
        variant="phone"
        bind:element={input}
        autocomplete="off"
        enterkeyhint="done"
        maxlength={200}
        placeholder="Add to Grocery"
        aria-label="Add to Grocery"
      />
      <IconButton variant="phone-add" type="submit" icon={Plus} aria-label="Add" />
    </FieldGroup>
    {#if addFailed}
      <Text element="p" variant="phone-body" role="status"
        ><Icon icon={CircleAlert} />Not saved yet. Try again.</Text
      >
    {/if}
  {/if}
  {#each grocery.aisles as a (a.label)}
    {#each a.items as i (i.id)}
      <ChecklistRow
        title={i.title}
        checked={i.checked}
        density="phone"
        ontoggle={() => ontoggle(i)}
      >
        {#snippet details()}
          {#if failed(i)}<span class="ev-sub"><Icon icon={CircleAlert} />Not saved yet</span>{/if}
        {/snippet}
        {#snippet after()}
          <span class="meta">{a.label}</span>
        {/snippet}
      </ChecklistRow>
    {/each}
  {:else}
    {#if loaded}
      <Text element="p" variant="phone-body">Grocery is empty.</Text>
    {/if}
  {/each}
</Card>
