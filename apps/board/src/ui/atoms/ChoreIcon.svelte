<script lang="ts">
  import type { IconNode } from 'lucide';
  import type { HTMLAttributes } from 'svelte/elements';
  import Icon from './Icon.svelte';

  interface Props extends HTMLAttributes<HTMLSpanElement> {
    color: string;
    icon: IconNode;
    kid?: boolean;
  }

  let { color, icon, kid = false, class: cls, ...rest }: Props = $props();
</script>

<span aria-hidden="true" {...rest} class={['ic', 'tint-' + color, cls]} data-kid={kid}>
  <Icon {icon} />
</span>

<style>
  .ic {
    width: var(--chore-icon-size);
    height: var(--chore-icon-size);
    border-radius: 50%;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: none;
    font-size: var(--chore-icon-glyph);
    color: var(--ink);
  }

  .ic[data-kid='true'] {
    width: var(--kid-chore-icon-size);
    height: var(--kid-chore-icon-size);
    font-size: var(--kid-chore-icon-glyph);
  }
</style>
