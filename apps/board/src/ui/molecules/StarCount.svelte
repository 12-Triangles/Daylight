<script lang="ts">
  import { Star } from 'lucide';
  import Icon from '../atoms/Icon.svelte';

  interface Props {
    value: number;
    variant?: 'total' | 'kid-total' | 'row' | 'compact-row' | 'kid-row' | 'reward';
    ticking?: boolean;
  }

  let { value, variant = 'total', ticking = false }: Props = $props();
  const total = $derived(variant === 'total' || variant === 'kid-total');
</script>

<span
  class={[total ? 'stars' : 'plus', { 'km-stars': variant === 'kid-total', tick: ticking }]}
  data-variant={variant}
>
  <Icon icon={Star} />{variant === 'kid-row' ? '+' : ''}{value}<span class="sr-only"
    >{' '}stars</span
  >
</span>

<style>
  .stars,
  .plus {
    display: inline-flex;
    align-items: center;
    font-weight: 800;
  }

  .stars {
    --icon-size: var(--s-5);

    gap: var(--stars-total-gap);
    font-size: var(--t-l);
  }

  .stars[data-variant='kid-total'] {
    --icon-size: var(--t-xl);

    gap: var(--s-2);
    font-size: var(--t-xxl);
  }

  .plus {
    flex: none;
    gap: var(--seg-inset);
    font-size: var(--t-xs);
    color: var(--ink-2);
  }

  .plus[data-variant='compact-row'] {
    display: flex;
  }

  .plus[data-variant='kid-row'] {
    font-size: var(--t-l);
    color: var(--ink);
  }

  .plus[data-variant='reward'] {
    font-size: var(--t-s);
  }

  .stars.tick {
    animation: tick var(--m-slow) var(--ease-enter);
  }

  @keyframes tick {
    50% {
      transform: scale(1.15);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .stars.tick {
      animation: none;
    }
  }
</style>
