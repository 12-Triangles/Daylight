<script lang="ts">
  import { Lock } from 'lucide';
  import Avatar from '../atoms/Avatar.svelte';
  import IconButton from '../atoms/IconButton.svelte';
  import StarCount from '../molecules/StarCount.svelte';

  interface Props {
    name?: string;
    color: string;
    stars: number;
    ticking: boolean;
    loaded: boolean;
    onexit: () => void;
  }

  let { name, color, stars, ticking, loaded, onexit }: Props = $props();
</script>

{#if name !== undefined}
  <Avatar {color} initial={name.charAt(0)} size="kid" />
  <h1 class="km-name">{name}</h1>
  <StarCount value={stars} variant="kid-total" {ticking} />
{:else}
  <h1 class="km-name">{loaded ? 'No one here' : ''}</h1>
{/if}
<IconButton icon={Lock} class="km-exit" aria-label="Exit kid mode" onclick={onexit} />

<style>
  .km-name {
    flex: 1;
    font-size: var(--t-xxl);
    font-weight: 800;
    line-height: 1.1;
  }
</style>
