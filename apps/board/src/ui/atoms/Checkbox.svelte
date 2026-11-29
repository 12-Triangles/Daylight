<script lang="ts">
  import { Check } from 'lucide';
  import type { HTMLAttributes } from 'svelte/elements';
  import Icon from './Icon.svelte';

  interface Props extends HTMLAttributes<HTMLSpanElement> {
    checked: boolean;
    color?: string;
    size?: 'regular' | 'kid' | 'phone';
  }

  let { checked, color = 'neutral', size = 'regular', class: cls, ...rest }: Props = $props();
</script>

<span
  {...rest}
  class={['box', color, cls]}
  data-checked={checked}
  data-size={size}
  style:--checkbox-fill="var(--{color === 'neutral' ? 'family' : color})"
>
  <Icon icon={Check} stroke-width={3} />
</span>

<style>
  .box {
    width: var(--checkbox-size, var(--hit));
    height: var(--checkbox-size, var(--hit));
    margin: var(--checkbox-margin, 0);
    border-radius: 50%;
    border: var(--checkbox-ring) solid var(--ink-2);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: none;
    color: var(--ink);
    font-size: var(--checkbox-icon, var(--t-l));
  }

  .box[data-size='kid'] {
    width: var(--checkbox-kid-size);
    height: var(--checkbox-kid-size);
    font-size: var(--checkbox-kid-icon);
  }

  .box[data-size='phone'] {
    width: var(--checkbox-phone-size);
    height: var(--checkbox-phone-size);
    border-width: var(--checkbox-phone-ring);
    font-size: var(--p-s);
  }

  .box[data-checked='true'] {
    --mark-opacity: 1;
    --mark-scale: none;
    --mark-duration: var(--m-fast);
    --mark-ease: var(--ease-enter);
    border-color: transparent;
    background: var(--checkbox-fill);
  }

  .box[data-size='phone'][data-checked='true'] {
    border-color: var(--checkbox-fill);
  }

  /* The mark is rendered by Icon. Scope its transition to this indicator. */
  .box :global(.icon) {
    opacity: var(--mark-opacity, 0);
    transform: var(--mark-scale, scale(0.6));
    transition:
      opacity var(--mark-duration, var(--m-fast-exit)) var(--mark-ease, var(--ease-exit)),
      transform var(--mark-duration, var(--m-fast-exit)) var(--mark-ease, var(--ease-exit));
  }

  @media (prefers-reduced-motion: reduce) {
    .box {
      --mark-scale: none;
    }
  }
</style>
