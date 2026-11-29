<script lang="ts">
  import { pairingCode } from '../app/format';
  import { session } from '../app/session.svelte';
  import GateTemplate from '../ui/templates/GateTemplate.svelte';
</script>

<GateTemplate layout="board" headingId="pair-title">
  {#snippet heading()}Pair this board{/snippet}
  {#snippet message()}
    An adult pairs it from Daylight on their phone: Today, then Pair a board, with this code.
  {/snippet}
  {#snippet detail()}
    <span class="sr-only">Pairing code:{' '}</span>{pairingCode(session.uid ?? '')}
  {/snippet}
</GateTemplate>
