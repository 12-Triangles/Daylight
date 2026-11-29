<script lang="ts">
  // Release notes (adult menu): every release in Remote Config `releases`, newest first, with
  // the running build marked. Same list update.svelte.ts already polls for the Update sheet.
  import Card from '../ui/atoms/Card.svelte';
  import Text from '../ui/atoms/Text.svelte';
  import ReleaseList from '../ui/molecules/ReleaseList.svelte';
  import ScreenStack from '../ui/templates/ScreenStack.svelte';
  import { session } from '../app/session.svelte';
  import { update } from '../app/update.svelte';

  const phone = session.layout === 'phone';
</script>

<ScreenStack class="app-releases" spacing={phone ? 'phone' : 'default'}>
  <Card
    element="section"
    variant={phone ? 'phone' : 'board'}
    class="releases scroll"
    aria-labelledby={phone ? undefined : 'releases-title'}
    aria-label={phone ? 'Release notes' : undefined}
  >
    <!-- On the phone the adult menu already shows the "Release notes" headline. -->
    {#if !phone}<Text element="h1" variant="headline" id="releases-title">Release notes</Text>{/if}
    <Text element="p" variant={phone ? 'phone-body' : 'meta'}>
      This board runs version {update.current}.
    </Text>
    {#if update.releases.length}
      <ReleaseList releases={update.releases} current={update.current} />
    {:else}
      <Text element="p" variant={phone ? 'phone-body' : 'meta'}>No release notes yet.</Text>
    {/if}
  </Card>
</ScreenStack>

<style>
  :global(.releases) {
    display: flex;
    flex-direction: column;
    gap: var(--s-4);
  }
</style>
