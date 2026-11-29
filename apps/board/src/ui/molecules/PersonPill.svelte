<script lang="ts">
  import Avatar from '../atoms/Avatar.svelte';

  interface Props {
    name: string;
    color: string;
    pressed: boolean;
    ontoggle: () => void;
  }

  let { name, color, pressed, ontoggle }: Props = $props();
</script>

<button
  type="button"
  class="person-pill"
  aria-pressed={pressed}
  onclick={ontoggle}
  style:--person-pill-fill={color === 'family' ? undefined : `var(--${color}-tint)`}
>
  <Avatar {color} initial={name.charAt(0)} />{name}
</button>

<style>
  .person-pill {
    display: inline-flex;
    align-items: center;
    gap: var(--person-pill-gap);
    height: var(--person-pill-height);
    padding: 0 var(--person-pill-right) 0 var(--person-pill-left);
    border-radius: var(--r-pill);
    font-size: var(--t-s);
    font-weight: 800;
    color: var(--ink);
    background: var(--person-pill-fill);
    flex: var(--person-pill-flex);
  }

  .person-pill[aria-pressed='false'] {
    background: var(--surface);
    color: var(--ink-2);
    box-shadow: inset 0 0 0 3px var(--hairline);
  }
</style>
