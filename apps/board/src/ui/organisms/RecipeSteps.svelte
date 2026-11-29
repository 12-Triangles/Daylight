<script lang="ts">
  import Card from '../atoms/Card.svelte';
  import Text from '../atoms/Text.svelte';
  interface Props {
    steps: readonly string[];
    cooking?: boolean;
    place?: number | null;
    onselect?: (index: number) => void;
  }

  let { steps, cooking = false, place = null, onselect }: Props = $props();
  const heading = $derived(cooking ? 'h2' : 'h3');
</script>

<Card element="div" class="scroll" variant={cooking ? 'board' : 'plain'}>
  <Text element={heading} variant="card-title">Steps</Text>
  {#if steps.length}
    <ol class={cooking ? 'cook-steps' : 'steps'}>
      {#each steps as step, index (index)}
        <li>
          {#if cooking}
            <!-- The color and number disc mark the current place. -->
            <button
              type="button"
              class={['cook-step', { past: place !== null && index < place }]}
              aria-pressed={place === index}
              onclick={() => onselect?.(index)}
              ><span class="cook-num">{index + 1}</span><span>{step}</span></button
            >
          {:else}
            {step}
          {/if}
        </li>
      {/each}
    </ol>
  {:else}
    <Text element="p" variant="meta">No steps written down.</Text>
  {/if}
</Card>

<style>
  .steps {
    padding-left: var(--recipe-step-indent);
    display: flex;
    flex-direction: column;
    gap: var(--s-3);
    font-size: var(--t-m);
    font-weight: 600;
    line-height: 1.35;
  }

  .steps li::marker {
    font-weight: 800;
  }

  .cook-steps {
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: var(--cook-step-gap);
  }

  /* a step: number disc + text at 48px; the marked one is filled ink (form + color) */
  .cook-step {
    --press: var(--press-wide);
    width: 100%;
    display: flex;
    align-items: flex-start;
    gap: var(--s-3);
    padding: var(--s-3);
    border-radius: var(--r-chip);
    text-align: left;
    font-size: var(--t-xl);
    font-weight: 700;
    line-height: 1.3;
    color: var(--ink);
  }

  .cook-num {
    flex: none;
    width: var(--hit);
    height: var(--hit);
    border-radius: 50%;
    background: var(--ground);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: var(--t-l);
    font-weight: 800;
    font-variant-numeric: tabular-nums;
  }

  .cook-step.past {
    color: var(--ink-2);
  }

  .cook-step[aria-pressed='true'] {
    background: var(--ink);
    color: var(--on-ink);
  }

  .cook-step[aria-pressed='true'] .cook-num {
    background: var(--on-ink);
    color: var(--ink);
  }
</style>
