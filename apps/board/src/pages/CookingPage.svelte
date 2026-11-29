<script lang="ts">
  import CookingHeader from '../ui/organisms/CookingHeader.svelte';
  import CookingTemplate from '../ui/templates/CookingTemplate.svelte';
  import SplitPanels from '../ui/templates/SplitPanels.svelte';
  import IngredientList from '../ui/organisms/IngredientList.svelte';
  import RecipeSteps from '../ui/organisms/RecipeSteps.svelte';
  // The Cooking view (T-48, DESIGN.md Cooking view): a recipe at kitchen distance, opened by
  // Expand on Meals. Ingredients left, numbered steps in large type right; tapping a step marks
  // your place. Keep screen on (on each time it opens) claims the screen while this is open, so
  // no screensaver and no idle return (screen-logic.ts). The shell draws it under the timer strip, in place of the
  // top bar and screen, so the Timer button here is the way into the timer sheet.
  import { onMount } from 'svelte';
  import { sheetEnter, sheetExit } from '../app/motion.svelte';
  import { screenOwner } from '../app/screen.svelte';
  import { session } from '../app/session.svelte';

  let {
    recipe,
    inert = false,
    ontimer,
    ongone,
  }: {
    recipe: NonNullable<typeof session.cooking>;
    inert?: boolean;
    ontimer: () => void;
    /** After the exit has played, so the screen comes back only once this has left. */
    ongone: () => void;
  } = $props();

  /** The step you're on; null until one is tapped. */
  let place = $state<number | null>(null);
  /** Keep screen on: this mounts fresh on every open, so it starts on each time. */
  let keepOn = $state(true);
  $effect(() => (keepOn ? screenOwner.claim('cooking') : undefined));
  let done = $state<HTMLButtonElement>();
  const enter = sheetEnter();

  onMount(() => {
    const opener = document.activeElement as HTMLElement | null;
    done?.focus();
    return () => setTimeout(() => opener?.focus());
  });
</script>

<CookingTemplate {inert} style={enter.sheet} leave={sheetExit} {ongone}>
  {#snippet header()}
    <CookingHeader
      title={recipe.name}
      {keepOn}
      {ontimer}
      bind:done
      onkeep={(on) => (keepOn = on)}
      ondone={() => (session.cooking = null)}
    />
  {/snippet}
  {#snippet body()}
    <SplitPanels layout="recipe">
      {#snippet first()}
        <IngredientList ingredients={recipe.ingredients} cooking />
      {/snippet}
      {#snippet second()}
        <RecipeSteps
          steps={recipe.steps}
          cooking
          {place}
          onselect={(index) => (place = place === index ? null : index)}
        />
      {/snippet}
    </SplitPanels>
  {/snippet}
</CookingTemplate>
