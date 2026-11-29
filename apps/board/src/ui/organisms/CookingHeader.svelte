<script lang="ts">
  import { Minimize2, Timer } from 'lucide';
  import Button from '../atoms/Button.svelte';
  import Icon from '../atoms/Icon.svelte';
  import Switch from '../atoms/Switch.svelte';
  import Text from '../atoms/Text.svelte';

  interface Props {
    title: string;
    keepOn: boolean;
    done?: HTMLButtonElement;
    onkeep: (on: boolean) => void;
    ontimer: () => void;
    ondone: () => void;
  }

  let { title, keepOn, done = $bindable(), onkeep, ontimer, ondone }: Props = $props();
</script>

<header class="cooking-head">
  <Text element="h1" variant="headline" id="cooking-title" class="cooking-title">{title}</Text>
  <span class="cooking-keep">
    <span id="cooking-keep-label">Keep screen on</span>
    <Switch checked={keepOn} onchange={onkeep} aria-labelledby="cooking-keep-label" />
  </span>
  <Button type="button" appearance="surface" onclick={ontimer}><Icon icon={Timer} />Timer</Button>
  <Button type="button" appearance="primary" bind:element={done} onclick={ondone}
    ><Icon icon={Minimize2} />Done</Button
  >
</header>

<style>
  .cooking-head {
    display: flex;
    align-items: center;
    gap: var(--gap-col);
  }

  /* Text supplies the actual heading node inside the toolbar. */
  .cooking-head :global(.cooking-title) {
    flex: 1;
    min-width: 0;
    overflow-wrap: break-word;
  }

  .cooking-keep {
    display: inline-flex;
    align-items: center;
    gap: var(--s-2);
    margin-right: var(--s-2);
    font-size: var(--t-s);
    font-weight: 800;
  }
</style>
