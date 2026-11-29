<script module lang="ts">
  export interface PairResult {
    ok: boolean;
    text: string;
  }
</script>

<script lang="ts">
  import FieldGroup from '../molecules/FieldGroup.svelte';
  import Card from '../atoms/Card.svelte';
  import CardHeader from '../molecules/CardHeader.svelte';
  import Text from '../atoms/Text.svelte';
  import { CircleAlert, Check, Link } from 'lucide';
  import Button from '../atoms/Button.svelte';
  import Icon from '../atoms/Icon.svelte';
  import TextField from '../atoms/TextField.svelte';

  interface Props {
    onpair: (code: string) => Promise<PairResult>;
  }

  let { onpair }: Props = $props();
  let code = $state('');
  let busy = $state(false);
  let result = $state<PairResult | null>(null);

  async function pair(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    busy = true;
    result = null;
    try {
      result = await onpair(code);
      if (result.ok) code = '';
    } finally {
      busy = false;
    }
  }
</script>

<Card element="section" variant="phone" aria-labelledby="pair-title">
  <CardHeader phone>
    <Text element="h2" variant="phone-title" id="pair-title"><Icon icon={Link} />Pair a board</Text>
  </CardHeader>
  <Text element="p" variant="phone-body">Enter the code a new board shows.</Text>
  <FieldGroup element="form" phone offset class="p-pair" onsubmit={pair}>
    <TextField
      variant="code"
      bind:value={code}
      autocomplete="off"
      autocapitalize="characters"
      spellcheck="false"
      maxlength={8}
      placeholder="Code"
      aria-label="Board code"
    />
    <Button type="submit" phone disabled={busy || code.trim().length < 6}>Pair</Button>
  </FieldGroup>
  {#if result}
    <Text element="p" variant="phone-body" role="status">
      <Icon icon={result.ok ? Check : CircleAlert} />{result.text}
    </Text>
  {/if}
</Card>

<style>
  /* Button owns the native control. This form keeps its action beside the code. */
  :global(.p-pair .p-btn) {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: none;
  }

  :global(.p-pair .p-btn:disabled) {
    opacity: 0.5;
  }
</style>
