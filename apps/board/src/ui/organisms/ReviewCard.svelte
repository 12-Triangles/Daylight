<script lang="ts">
  import FieldGroup from '../molecules/FieldGroup.svelte';
  import Card from '../atoms/Card.svelte';
  import {
    ArrowRight,
    CalendarDays,
    Camera,
    Check,
    CircleAlert,
    FileText,
    Mail,
    RefreshCw,
    ShieldCheck,
    Sparkles,
  } from 'lucide';
  import type { Action } from 'svelte/action';
  import type { Form } from '../../app/event-logic';
  import { colorOf, type Member } from '../../app/home-logic';
  import type { FieldRow, ReviewItem, SourceKind, cardState } from '../../app/review-logic';
  import Avatar from '../atoms/Avatar.svelte';
  import Badge from '../atoms/Badge.svelte';
  import Button from '../atoms/Button.svelte';
  import Icon from '../atoms/Icon.svelte';
  import Text from '../atoms/Text.svelte';
  import TextField from '../atoms/TextField.svelte';
  import EventFields from './EventFields.svelte';

  interface Props {
    card: {
      item: Pick<ReviewItem, 'id' | 'sourceSnippet' | 'decision' | 'applyError'>;
      rows: FieldRow[];
      title: string;
      source: { kind: SourceKind; text: string };
      sure: string;
      state: ReturnType<typeof cardState>;
      note: boolean;
      editable: boolean;
    };
    members: readonly (Member & { id: string })[];
    people: ReadonlyMap<string, Member>;
    edit: { form?: Form; title?: string } | null;
    canSave: boolean;
    failed: boolean;
    phone?: boolean;
    slide?: Action<HTMLDivElement, unknown>;
    onform: (patch: Partial<Form>) => void;
    onitem: (title: string) => void;
    onapprove: () => void;
    oncancel: () => void;
    onedit: () => void;
    onreject: () => void;
  }

  let {
    card,
    members,
    people,
    edit,
    canSave,
    failed,
    phone = false,
    slide,
    onform,
    onitem,
    onapprove,
    oncancel,
    onedit,
    onreject,
  }: Props = $props();

  const SOURCE_ICONS: Record<SourceKind, typeof Mail> = {
    email: Mail,
    file: FileText,
    photo: Camera,
    calendar: CalendarDays,
    check: ShieldCheck,
    other: Sparkles,
  };
</script>

{#snippet avatars(ids: string[])}
  {#each ids as id (id)}
    {@const m = people.get(id)}
    {#if m}
      <span class="rv-person"
        ><Avatar color={colorOf(m.color)} initial={m.name.charAt(0)} size="small" />{m.name}</span
      >
    {/if}
  {:else}
    No one
  {/each}
{/snippet}

<Card element="section" class="review" aria-labelledby="rv-{card.item.id}" data-phone={phone}>
  <div class="rv-top">
    <Badge class="kida-badge" icon={Sparkles}>KIDA</Badge>
    <span class="rv-source"><Icon icon={SOURCE_ICONS[card.source.kind]} />{card.source.text}</span>
  </div>
  <Text element="h2" variant="card-title" id="rv-{card.item.id}">{card.title}</Text>
  {#if card.item.sourceSnippet}
    <blockquote class="rv-quote">{card.item.sourceSnippet}</blockquote>
  {/if}

  {#if edit?.form}
    {@const draft = edit.form}
    <div class="ev-form rv-edit">
      <EventFields form={draft} {members} {slide} onchange={onform} />
    </div>
  {:else if edit}
    <FieldGroup element="div" flush class="rv-edit">
      <TextField
        aria-label="Item"
        autocomplete="off"
        maxlength={200}
        value={edit.title}
        oninput={(event) => onitem(event.currentTarget.value)}
      />
    </FieldGroup>
  {:else if card.rows.length}
    <dl class="rv-fields">
      {#each card.rows as r (r.label)}
        <div class="rv-field">
          <dt>{r.label}</dt>
          <dd>
            {#if r.before !== undefined}
              <!-- old, then "→ new" kept together so a wrap never strands the arrow -->
              <del>{r.before || 'None'}</del><span class="rv-new"
                ><Icon icon={ArrowRight} /><span class="sr-only">{' changes to '}</span
                >{#if r.members}{@render avatars(r.members)}{:else}{r.value}{/if}</span
              >
            {:else if r.members}{@render avatars(r.members)}{:else}{r.value}{/if}
          </dd>
        </div>
      {/each}
    </dl>
  {/if}
  {#if card.state === 'applying'}
    <Text element="p" variant="status" class="rv-status">
      <Icon icon={RefreshCw} />{card.item.decision?.action === 'reject'
        ? 'Rejecting…'
        : card.note
          ? 'Clearing…'
          : 'Approving…'}
    </Text>
  {:else if card.state === 'done'}
    <Text element="p" variant="status" class="rv-status">
      <Icon icon={Check} />{card.item.decision?.action === 'reject'
        ? 'Rejected'
        : card.note
          ? 'Cleared'
          : 'Approved'}
    </Text>
  {:else}
    {#if card.state === 'error'}
      <Text element="p" variant="status" class="rv-status" role="alert">
        <Icon icon={CircleAlert} />Couldn’t apply{card.item.applyError
          ? `: ${card.item.applyError}`
          : ''}. Try again or edit it.
      </Text>
    {:else if failed}
      <Text element="p" variant="status" class="rv-status" role="alert">
        <Icon icon={CircleAlert} />Not saved. Try again.
      </Text>
    {/if}
    <div class="rv-actions">
      {#if edit}
        <!-- Approve keeps its slot, so a double tap on Edit can't land on it -->
        <Button type="button" appearance="primary" disabled={!canSave} onclick={onapprove}
          >Approve</Button
        >
        <Button type="button" class="rv-reject" onclick={oncancel}>Cancel</Button>
      {:else}
        <!-- a note (kind other, e.g. a check) only needs acknowledging -->
        <Button type="button" appearance="primary" onclick={onapprove}
          >{card.note ? 'Got it' : 'Approve'}</Button
        >
        {#if card.editable}
          <Button type="button" onclick={onedit}>Edit</Button>
        {/if}
        {#if !card.note}
          <!-- the doubt sits next to the decision; checks say who noticed in the source line -->
          <Text element="span" variant="meta" class="rv-sure">{card.sure}</Text>
          <Button type="button" class="rv-reject" onclick={onreject}>Reject</Button>
        {/if}
      {/if}
    </div>
  {/if}
</Card>

<style>
  /* The layout belongs to this section, and Card renders its surface in its own scope. */
  /* ---------- Review (T-27, DESIGN.md Review card) ---------- */
  :global(.card.review) {
    --text-card-title-space-override: 0;
    flex: none;
    display: flex;
    flex-direction: column;
    gap: var(--s-2);
  }

  .rv-top {
    display: flex;
    align-items: center;
    gap: var(--s-2);
  }

  .rv-source {
    display: inline-flex;
    align-items: center;
    gap: var(--s-1);
    font-size: var(--t-xs);
    font-weight: 700;
    color: var(--ink-2);
  }

  /* the source quote: ground block, at most 3 lines */
  .rv-quote {
    background: var(--ground);
    border-radius: var(--r-chip);
    padding: var(--s-2) var(--s-3);
    font-size: var(--t-s);
    font-weight: 600;
    color: var(--ink-2);
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 3;
    overflow: hidden;
  }

  .rv-fields {
    display: flex;
    flex-direction: column;
    gap: var(--s-1);
  }

  .rv-field {
    display: grid;
    grid-template-columns: var(--review-label-width) minmax(0, 1fr);
    align-items: center;
    min-height: var(--hit);
  }

  .rv-field dt {
    font-size: var(--t-xs);
    font-weight: 800;
    color: var(--ink-2);
  }

  .rv-field dd {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--s-1) var(--s-2);
    font-size: var(--t-s);
    font-weight: 700;
  }

  .rv-field del {
    color: var(--ink-2);
  }

  .rv-new {
    --icon-ink: var(--ink-2);
    display: inline-flex;
    align-items: center;
    gap: var(--s-2);
    white-space: nowrap;
  }

  .rv-person {
    display: inline-flex;
    align-items: center;
    gap: var(--gap-col);
  }

  .rv-actions {
    --btn-disabled-opacity: var(--review-disabled-opacity);
    --btn-disabled-cursor: default;
    display: flex;
    gap: var(--s-2);
    padding-top: var(--s-1);
  }

  /* Button and Text render the controls in their own scopes. Confidence leads Reject. */
  .rv-actions > :global(.rv-reject),
  .rv-actions > :global(.rv-sure) {
    margin-left: auto;
  }

  .rv-actions > :global(.rv-sure) {
    align-self: center;
  }

  .rv-actions > :global(.rv-sure + .rv-reject) {
    margin-left: 0;
  }

  /* Inline event editing is also available in the Review card. */
  .rv-edit.ev-form {
    display: flex;
    flex-direction: column;
    gap: var(--s-2);
  }

  :global(.card.review[data-phone='true']) .rv-field {
    grid-template-columns: var(--review-phone-label-width) minmax(0, 1fr);
  }

  :global(.card.review[data-phone='true']) .rv-new {
    display: inline;
    white-space: normal;
  }

  /* The arrow is an Icon atom, rendered in its own scope. */
  :global(.card.review[data-phone='true']) .rv-new > :global(.icon) {
    margin: 0 var(--s-1);
    vertical-align: var(--inline-icon-align);
  }

  :global(.card.review[data-phone='true']) .rv-actions {
    flex-wrap: wrap;
  }

  /* A ground-colored border keeps padding outside the line clamp. */
  :global(.card.review[data-phone='true']) .rv-quote {
    padding: 0 var(--s-2);
    border: var(--gap-col) solid var(--ground);
    border-left: 0;
    border-right: 0;
  }
</style>
