<script lang="ts">
  import logo from '../../../../brand/daylight/over-the-hill/masters/horizontal.svg';
  import Text from '../ui/atoms/Text.svelte';
  import GateTemplate from '../ui/templates/GateTemplate.svelte';
  import Button from '../ui/atoms/Button.svelte';
  // Phone before sign-in, or signed in with an account that isn't on the adult list.
  import { session } from '../app/session.svelte';

  let error = $state(false);

  async function signIn(): Promise<void> {
    error = false;
    await session.signInWithGoogle().catch(() => (error = true));
  }

  async function other(): Promise<void> {
    await session.signOut();
    await signIn();
  }
</script>

<GateTemplate layout="phone">
  {#snippet heading()}<img src={logo} alt="Daylight" width="210" height="55" />{/snippet}
  {#snippet message()}
    {#if session.access === 'not-allowed'}
      That Google account isn’t on your family’s list. Ask the adult who set up Daylight to add it
      in Settings.
    {:else}
      Sign in with the Google account your family added to Daylight.
    {/if}
  {/snippet}
  {#snippet detail()}
    {#if session.access === 'not-allowed'}
      <Button phone type="button" onclick={other}>Use another account</Button>
    {:else}
      <Button phone type="button" onclick={signIn}>Sign in with Google</Button>
    {/if}
  {/snippet}
  {#snippet status()}
    {#if error}
      <Text element="p" variant="phone-body" role="alert">Sign-in didn’t finish. Try again.</Text>
    {/if}
  {/snippet}
</GateTemplate>
