<script lang="ts">
  // Phone Settings → Screensaver photos (T-55). The page uploads and deletes; this card shows
  // the list, the queue's progress and the result.
  import { Check, CircleAlert, Image, Plus, Trash2 } from 'lucide';
  import { onDestroy } from 'svelte';
  import { ACCEPT, MAX_PHOTOS, countText } from '../../app/photo-library-logic';
  import Button from '../atoms/Button.svelte';
  import Card from '../atoms/Card.svelte';
  import Icon from '../atoms/Icon.svelte';
  import IconButton from '../atoms/IconButton.svelte';
  import Text from '../atoms/Text.svelte';
  import CardHeader from '../molecules/CardHeader.svelte';
  import FieldGroup from '../molecules/FieldGroup.svelte';

  interface Props {
    photos: readonly { id: string; url: string }[];
    /** Progress while a run is going ("Optimizing 2 of 5…"); null when idle. */
    progress: string | null;
    /** What the last run or delete came to; null before the first. */
    result: { ok: boolean; text: string } | null;
    onadd: (files: File[]) => void;
    ondelete: (id: string) => void;
  }

  let { photos, progress, result, onadd, ondelete }: Props = $props();
  let input = $state<HTMLInputElement>();
  /** The photo whose delete was tapped once. DESIGN.md allows no confirm dialog, so a
   *  second tap on the same disc deletes; it disarms after a few seconds. */
  let armed = $state<string | null>(null);
  let disarm: ReturnType<typeof setTimeout> | undefined;
  onDestroy(() => clearTimeout(disarm));

  function picked(): void {
    const files = [...(input?.files ?? [])];
    if (input) input.value = ''; // the same photo can be picked again after a failure
    if (files.length) onadd(files);
  }

  function tapDelete(id: string): void {
    clearTimeout(disarm);
    if (armed === id) {
      armed = null;
      ondelete(id);
      return;
    }
    armed = id;
    disarm = setTimeout(() => (armed = null), 4000);
  }
</script>

<Card element="section" variant="phone" aria-labelledby="photos-title">
  <CardHeader phone>
    <Text element="h2" variant="phone-title" id="photos-title"
      ><Icon icon={Image} />Screensaver photos</Text
    >
    <Text element="span" variant="phone-body">{countText(photos.length)}</Text>
  </CardHeader>
  <Text element="p" variant="phone-body">
    The board shows these when its screensaver is set to Photos.
  </Text>
  <input
    bind:this={input}
    class="p-photo-input"
    type="file"
    accept={ACCEPT}
    multiple
    tabindex="-1"
    aria-hidden="true"
    onchange={picked}
  />
  <FieldGroup element="div" phone offset>
    <Button
      phone
      class="p-photo-add"
      disabled={!!progress || photos.length >= MAX_PHOTOS}
      onclick={() => input?.click()}><Icon icon={Plus} />Add photos</Button
    >
  </FieldGroup>
  <!-- Always mounted, so the first "Uploading…" is announced. -->
  <Text element="p" variant="phone-body" role="status">
    {#if progress}{progress}{:else if result}<Icon
        icon={result.ok ? Check : CircleAlert}
      />{result.text}{/if}
  </Text>
  {#if photos.length}
    <ul class="p-photo-grid">
      {#each photos as photo (photo.id)}
        <li>
          <img src={photo.url} alt="" loading="lazy" decoding="async" />
          <IconButton
            variant="phone"
            icon={Trash2}
            class="p-photo-delete"
            data-armed={armed === photo.id}
            aria-label={armed === photo.id ? 'Tap again to delete' : 'Delete photo'}
            onclick={() => tapDelete(photo.id)}
          />
        </li>
      {/each}
    </ul>
  {/if}
</Card>

<style>
  .p-photo-input {
    display: none;
  }

  :global(.p-photo-add) {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: var(--s-1);
  }

  :global(.p-photo-add:disabled) {
    opacity: 0.5;
  }

  .p-photo-grid {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: var(--s-1);
    margin: var(--s-2) 0 0;
    padding: 0;
    list-style: none;
  }

  .p-photo-grid li {
    position: relative;
    aspect-ratio: 1;
    border-radius: var(--p-r-chip);
    overflow: hidden;
    background: var(--frame);
  }

  .p-photo-grid img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  /* Ink on a light disc so it reads over any photo. */
  :global(.p-photo-delete) {
    position: absolute;
    top: var(--s-1);
    right: var(--s-1);
    background: var(--surface);
    color: var(--ink);
    box-shadow: var(--shadow-card);
  }

  /* Armed: filled, like a pressed state (DESIGN.md: state by form and color together). */
  :global(.p-photo-delete[data-armed='true']) {
    background: var(--ink);
    color: var(--on-ink);
  }
</style>
