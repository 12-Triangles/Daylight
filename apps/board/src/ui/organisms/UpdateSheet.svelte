<script lang="ts">
  import type { Release } from '@daylight/shared';
  import Button from '../atoms/Button.svelte';
  import SheetHeading from '../atoms/SheetHeading.svelte';
  import ReleaseList from '../molecules/ReleaseList.svelte';
  import SheetActions from '../molecules/SheetActions.svelte';

  interface Props {
    releases: readonly Release[];
    onskip: () => void;
    onapply: () => void;
  }

  let { releases, onskip, onapply }: Props = $props();
</script>

<SheetHeading id="update-title">Update available</SheetHeading>
<!-- svelte-ignore a11y_no_noninteractive_tabindex (Chrome 111 needs a focus target for keyboard scrolling.) -->
<div class="update-notes" tabindex="0" role="region" aria-label="Release notes">
  <ReleaseList {releases} />
</div>
<SheetActions full>
  <Button type="button" onclick={onskip}>Skip</Button>
  <Button type="button" appearance="primary" onclick={onapply}>Update</Button>
</SheetActions>

<style>
  .update-notes {
    width: 100%;
    max-height: var(--update-notes-height, 50vh);
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: var(--s-4);
  }

  .update-notes:focus-visible {
    outline: 4px solid var(--accent);
    outline-offset: 3px;
  }
</style>
