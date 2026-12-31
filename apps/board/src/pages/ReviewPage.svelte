<script lang="ts">
  import Card from '../ui/atoms/Card.svelte';
  import ReviewCard from '../ui/organisms/ReviewCard.svelte';
  import { session } from '../app/session.svelte';
  import Text from '../ui/atoms/Text.svelte';
  import ScreenStack from '../ui/templates/ScreenStack.svelte';
  // Review (T-27, DESIGN.md Review card): KIDA's pending ImportQueue proposals, newest first.
  // Approve / Edit / Reject write a `decision` on the item; Functions applies it to Google and
  // the next Sheets sync marks it decided, which drops the card. Edit is inline (Two Sheets
  // Rule) for events, event changes and list items.
  import { collection, documentId, query, where } from 'firebase/firestore';
  import { onDestroy } from 'svelte';
  import { slidePill } from '../app/motion.svelte';
  import { decisionWrites, writeDecision } from '../app/complete';
  import { formFrom, type CalEvent, type Form } from '../app/event-logic';
  import { db } from '../app/firebase';
  import type { Member } from '../app/home-logic';
  import { watch } from '../app/listen';
  import { DEFAULT_TIME_ZONE, live } from '../app/live.svelte';
  import {
    cardState,
    confidenceText,
    EDITABLE,
    editedEvent,
    eventDocId,
    eventRows,
    eventView,
    plainRows,
    reviewTitle,
    sourceLine,
    type EventFieldsDoc,
    type FieldRow,
    type ReviewItem,
  } from '../app/review-logic';

  const tz = $derived(live.settings?.timezone ?? DEFAULT_TIME_ZONE);
  let now = $state(Date.now());
  let items = $state.raw<ReviewItem[]>([]);
  let members = $state.raw<(Member & { id: string })[]>([]);
  let targets = $state.raw<(CalEvent & { id: string })[]>([]);
  /** Items whose decision write the rules refused (e.g. adult mode ran out). */
  /** The one card being edited, with its draft. */
  let editing = $state<{ id: string; form?: Form; title?: string } | null>(null);

  const who = $derived(new Map(members.map((m) => [m.memberId, m.name])));
  const people = $derived(new Map(members.map((m) => [m.memberId, m])));
  const byId = $derived(new Map(targets.map((e) => [e.id, e])));
  const targetIds = $derived(
    [...new Set(items.map((i) => eventDocId(i.targetRef)).filter((x): x is string => !!x))].sort(),
  );
  const targetKey = $derived(targetIds.join('|'));

  const cards = $derived(
    [...items]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((item) => {
        const target = byId.get(eventDocId(item.targetRef) ?? '') ?? null;
        const before: EventFieldsDoc | null = item.kind === 'event_change' ? target : null;
        const isEvent = item.kind === 'event' || item.kind === 'event_change';
        const view = isEvent ? eventView(item.extracted, before, tz) : null;
        const rows: FieldRow[] = view
          ? eventRows(view, before, tz, who)
          : plainRows(item.extracted, item.kind, who);
        return {
          item,
          view,
          rows,
          title: reviewTitle(item, before),
          source: sourceLine(item, now),
          sure: confidenceText(item),
          state: cardState(item),
          note: item.kind === 'other',
          // A change to an event that isn't on the board (yet) can't be edited sensibly.
          editable: EDITABLE.has(item.kind) && (item.kind !== 'event_change' || !!before),
        };
      }),
  );

  const tick = setInterval(() => (now = Date.now()), 60_000);
  const subs = [
    watch<Omit<ReviewItem, 'id'>>(
      'ml:importQueue',
      query(collection(db, 'importQueue'), where('status', '==', 'pending')),
      (r) => (items = r),
    ),
    watch<Member>(
      'ml:members',
      query(collection(db, 'members'), where('active', '==', true)),
      (r) => (members = r.sort((a, b) => a.sort - b.sort)),
    ),
  ];
  onDestroy(() => {
    clearInterval(tick);
    subs.forEach((u) => u());
  });
  // The events that changes target, for before → after. shortcut: one `in` query caps at 30
  // ids; split it if Review ever holds more than 30 pending changes.
  $effect(() => {
    const ids = targetKey ? targetKey.split('|').slice(0, 30) : [];
    if (!ids.length) return undefined;
    return watch<CalEvent>(
      'ml:review:targets',
      query(collection(db, 'events'), where(documentId(), 'in', ids)),
      (r) => (targets = r),
      { scope: targetKey },
    );
  });

  function startEdit(c: (typeof cards)[number]): void {
    decisionWrites.forget(c.item.id);
    if (c.view) {
      const e = { ...c.view, calendarId: '', eventId: '', countdown: false } as CalEvent;
      editing = { id: c.item.id, form: formFrom(e, tz) };
    } else {
      editing = { id: c.item.id, title: String(c.item.extracted['title'] ?? '') };
    }
  }

  function decide(id: string, action: 'approve' | 'reject', edited?: Record<string, unknown>) {
    if (editing?.id === id) editing = null;
    void writeDecision(id, action, edited);
  }

  function approveEdit(): void {
    const e = editing;
    if (!e) return;
    const edited = e.form
      ? editedEvent($state.snapshot(e.form), tz)
      : { title: (e.title ?? '').trim() };
    decide(e.id, 'approve', edited);
  }

  const canSave = $derived(
    !!editing && (editing.form ? !!editing.form.title.trim() : !!editing.title?.trim()),
  );
</script>

<ScreenStack class="review-list scroll">
  {#each cards as c (c.item.id)}
    {@const id = c.item.id}
    {@const edit = editing?.id === id ? editing : null}
    <ReviewCard
      card={c}
      {members}
      {people}
      {edit}
      {canSave}
      phone={session.layout === 'phone'}
      failed={decisionWrites.failed(id)}
      slide={slidePill}
      onform={(patch) => edit?.form && Object.assign(edit.form, patch)}
      onitem={(title) => {
        if (edit) edit.title = title;
      }}
      onapprove={edit ? approveEdit : () => decide(id, 'approve')}
      oncancel={() => (editing = null)}
      onedit={() => startEdit(c)}
      onreject={() => decide(id, 'reject')}
    />
  {:else}
    <Card element="section" empty>
      <Text element="h1" variant="headline">Nothing to review</Text>
      <Text element="p" variant="meta">
        When KIDA isn’t sure about something, or it would change something a person added, it waits
        here for you.
      </Text>
    </Card>
  {/each}
</ScreenStack>
