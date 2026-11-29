<script lang="ts">
  interface Props {
    disabled?: boolean;
    onpress: (digit: string) => void;
    oncancel: () => void;
    ondelete: () => void;
  }

  let { disabled = false, onpress, oncancel, ondelete }: Props = $props();
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
</script>

<div class="keys">
  {#each keys as key (key)}
    <button class="key" type="button" {disabled} onclick={() => onpress(key)}>{key}</button>
  {/each}
  <button class="key text" type="button" onclick={oncancel}>Cancel</button>
  <button class="key" type="button" {disabled} onclick={() => onpress('0')}>0</button>
  <button class="key text" type="button" {disabled} onclick={ondelete}>Delete</button>
</div>

<style>
  .keys {
    display: grid;
    grid-template-columns: repeat(3, var(--pin-key-size));
    gap: var(--s-3);
  }

  .key {
    width: var(--pin-key-size);
    height: var(--pin-key-size);
    border-radius: 50%;
    background: var(--ground);
    font-size: var(--t-xl);
    font-weight: 800;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .key.text {
    background: none;
    font-size: var(--t-s);
    color: var(--ink-2);
  }
</style>
