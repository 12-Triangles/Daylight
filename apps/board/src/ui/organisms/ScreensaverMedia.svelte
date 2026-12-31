<script module lang="ts">
  /** Slideshow position, kept across wakes so a busy day still reaches the older photos. */
  let pos = 0;
  /** The same for Shuffle: the photos still to come, and the last one shown. */
  let deck: Deck | null = null;
  let last: string | undefined;
</script>

<script lang="ts">
  import { onDestroy } from 'svelte';
  import { deal, nextPage, PAGE_EVERY_MS, type Deck, type Page } from '../../app/saver-logic';

  interface Props {
    /** `width`/`height`, when the list has them, spare decoding a portrait photo to learn it
     *  can't be paired. */
    photos: readonly { id: string; url: string; width?: number; height?: number }[];
    /** Random order instead of the list's. */
    shuffle?: boolean;
    /** Each page as it shows, so the overlay's rays can count down to the next. */
    onturn?: () => void;
  }

  let { photos, shuffle = false, onturn }: Props = $props();

  /** A page as shown, holding the very image elements that were decoded for it, so what fades
   *  in is already decoded and nothing else keeps a bitmap alive. */
  type Shown = { key: number; page: Page; els: HTMLImageElement[] };
  let cur = $state.raw<Shown | null>(null);
  let prev = $state.raw<Shown | null>(null);
  let turns = 0;
  let next: ReturnType<typeof setTimeout> | undefined;
  let gone = false;
  /** This turn's decodes, by photo index. */
  let decoded: HTMLImageElement[] = [];

  /** Decode before showing, so a fade never starts on an empty frame; dead links and formats
   *  the board can't draw resolve to null and are skipped. */
  function load(i: number) {
    const url = photos[i]?.url;
    if (!url) return Promise.resolve(null);
    const im = new Image();
    im.decoding = 'async';
    im.alt = '';
    im.className = 'saver-img';
    im.src = url;
    return im.decode().then(
      () => ((decoded[i] = im), { w: im.naturalWidth, h: im.naturalHeight }),
      () => null,
    );
  }
  const hint = (i: number) => {
    const p = photos[i];
    return p?.width && p.height ? { w: p.width, h: p.height } : null;
  };
  const same = (a: Page, b: Page) =>
    a.photos.length === b.photos.length && a.photos.every((p, k) => p.i === b.photos[k]?.i);

  /** The next page in random order; its photo indexes are into `photos`, like nextPage's. */
  async function shuffledPage(): Promise<Page | null> {
    const ids = photos.map((p) => p.id);
    const d = (deck = deal(deck, ids, last));
    const at = d.ids.map((id) => ids.indexOf(id));
    const page = await nextPage(
      at.length,
      0,
      (k) => load(at[k] ?? -1),
      (k) => hint(at[k] ?? -1),
    );
    const first = page?.photos[0];
    if (gone || !page || !first) return null;
    const used = first.i + page.photos.length; // photos that couldn't load are used up too
    last = d.ids[used - 1];
    deck = { of: d.of, ids: d.ids.slice(used) };
    return { ...page, photos: page.photos.map((p) => ({ ...p, i: at[p.i] ?? -1 })) };
  }

  async function turn() {
    const len = photos.length;
    decoded = [];
    const inOrder = !shuffle;
    const page = !len
      ? null
      : inOrder
        ? await nextPage(len, pos % len, load, hint)
        : await shuffledPage();
    if (gone) return;
    if (page) {
      if (inOrder) pos = page.next;
      // One page holding every photo (say, two landscapes): leave it up, no fade to itself,
      // and no countdown to a turn that never comes.
      if (!cur || !same(cur.page, page)) {
        const els = page.photos.map((p) => decoded[p.i]).filter((e) => !!e);
        prev = cur;
        cur = { key: ++turns, page, els };
        if (!animates()) prev = null; // no fade to wait for
        onturn?.();
      }
    }
    decoded = []; // decodes not on the page (a passed-over partner) are let go
    next = setTimeout(turn, PAGE_EVERY_MS);
  }

  /** Whether the crossfade will run (not OS reduced motion; Settings' Reduce motion doesn't
   *  apply to the screensaver). */
  const animates = () => !matchMedia('(prefers-reduced-motion: reduce)').matches;

  /** Puts a page's own decoded element in its cell. */
  const show = (im: HTMLImageElement | undefined) => (cell: HTMLElement) => {
    if (im) cell.append(im);
  };

  void turn();
  onDestroy(() => {
    gone = true;
    clearTimeout(next);
  });
</script>

<!-- Keyed by turn, so the outgoing page keeps its DOM (and its rastered photos) under the
       fade. The old page goes when the new one's fade ends: --photo-fade is the one timing. -->
{#each [prev, cur].filter((x) => !!x) as shown (shown.key)}
  <div
    class="saver-page"
    class:fade={shown === cur}
    onanimationend={() => shown === cur && (prev = null)}
  >
    {#each shown.page.photos as p, k (p.i)}
      <div
        class="saver-cell"
        style:--ratio={p.w / p.h}
        style:flex-grow={p.h / p.w}
        {@attach show(shown.els[k])}
      ></div>
    {/each}
  </div>
{/each}

<style>
  /* An album page: one portrait photo, or two landscape ones stacked, never cropped. Opaque,
     so the incoming page covers the old one as it fades in. */
  .saver-page {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: var(--gap);
    padding: var(--gutter);
    background: var(--frame);
    container-type: size;
  }

  /* Each cell grows in proportion to its photo's height at full width, but never past it, so
     a pair sits together with one gap instead of drifting apart in two half-pages. */
  .saver-cell {
    flex: 1 1 0;
    min-height: 0;
    max-height: calc(100cqw / var(--ratio));
    display: flex;
    align-items: center;
    justify-content: center;
    container-type: size;
  }

  /* The largest box of the photo's own shape that fits the cell, so the rounded corners sit
     on the photo (object-fit would round the letterbox instead). Scales up small photos. */
  .saver-cell :global(.saver-img) {
    display: block;
    width: min(100cqw, 100cqh * var(--ratio));
    height: min(100cqh, 100cqw / var(--ratio));
    border-radius: var(--r-card);
  }

  /* The crossfade is the only motion on a photo: opacity, on the compositor. */
  .saver-page.fade {
    animation: photo-in var(--photo-fade) var(--ease-enter);
  }

  @keyframes photo-in {
    from {
      opacity: 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .saver-page.fade {
      animation: none;
    }
  }
</style>
