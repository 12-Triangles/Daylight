<script lang="ts">
  interface Props {
    onwake: () => void;
  }

  let { onwake }: Props = $props();
</script>

<div class="night-dim" aria-hidden="true" onclick={onwake}></div>

<style>
  .night-dim {
    position: fixed;
    inset: 0;
    z-index: 3; /* above the PIN sheet's scrim */
    background: var(--night-dim);
    animation: night-in var(--night-dim-fade) ease-out;
  }

  @keyframes night-in {
    from {
      opacity: 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .night-dim {
      animation: none;
    }
  }
</style>
