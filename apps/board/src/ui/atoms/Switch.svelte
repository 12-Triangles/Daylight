<script lang="ts">
  // FF Switch (DESIGN.md Switch): a pill track whose thumb travels on the moderate tier and
  // stretches toward its travel while a finger is down. Label it with aria-label or
  // aria-labelledby; the row's visible text is the usual label.
  import type { HTMLButtonAttributes } from 'svelte/elements';

  interface Props extends Omit<HTMLButtonAttributes, 'onchange' | 'onclick' | 'children'> {
    checked: boolean;
    onchange: (checked: boolean) => void;
  }

  let { checked, disabled = false, onchange, class: cls, ...rest }: Props = $props();
</script>

<button
  {...rest}
  type="button"
  class={['switch', cls]}
  role="switch"
  aria-checked={checked}
  {disabled}
  onclick={() => onchange(!checked)}><span class="switch-thumb"></span></button
>

<style>
  /* ---------- switch (DESIGN.md Switch, FF Switch) ----------
   Track and thumb scale with --hit (64px board, 44px phone). The thumb travels on transform
   (moderate tier) and, pressed, stretches 15% toward where it would go instead of the whole
   control shrinking. Off: ground track, white thumb. On: ink track. */
  .switch {
    --press: 1;
    position: relative;
    flex: none;
    width: calc(var(--hit) * 1.75);
    height: var(--hit);
    border-radius: var(--r-pill);
    background: var(--ground);
    box-shadow: inset 0 0 0 3px var(--hairline);
  }

  .switch[aria-checked='true'] {
    background: var(--ink);
    box-shadow: none;
  }

  .switch:disabled {
    opacity: 0.4;
  }

  .switch-thumb {
    position: absolute;
    top: 6px;
    left: 6px;
    width: calc(var(--hit) - 12px);
    height: calc(var(--hit) - 12px);
    border-radius: 50%;
    background: var(--surface);
    box-shadow: var(--shadow-card);
    transform-origin: left center;
    transition: transform var(--m-moderate-exit) var(--ease-exit);
  }

  .switch[aria-checked='true'] .switch-thumb {
    transform: translateX(calc(var(--hit) * 0.75));
    transform-origin: right center;
    transition-duration: var(--m-moderate);
    transition-timing-function: var(--ease-enter);
  }

  .switch:not(:disabled):active .switch-thumb {
    transform: scaleX(1.15);
    transition-duration: var(--m-fast);
  }

  .switch[aria-checked='true']:not(:disabled):active .switch-thumb {
    transform: translateX(calc(var(--hit) * 0.75)) scaleX(1.15);
  }

  @media (prefers-reduced-motion: reduce) {
    .switch-thumb,
    .switch[aria-checked='true'] .switch-thumb {
      transition: none;
    }

    .switch:not(:disabled):active .switch-thumb {
      transform: none;
    }

    .switch[aria-checked='true']:not(:disabled):active .switch-thumb {
      transform: translateX(calc(var(--hit) * 0.75));
    }
  }
</style>
