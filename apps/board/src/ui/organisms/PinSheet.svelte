<script lang="ts">
  import DaylightLoader from '../atoms/DaylightLoader.svelte';
  import PinDot from '../atoms/PinDot.svelte';
  import SheetHeading from '../atoms/SheetHeading.svelte';
  import PinKeypad from '../molecules/PinKeypad.svelte';
  import SheetStatus from '../molecules/SheetStatus.svelte';
  // The keypad speaks to its owner only after four digits have been entered.
  import { CircleAlert } from 'lucide';

  type UnlockResult = 'ok' | 'wrong' | 'locked' | 'offline';
  interface Props {
    onclosed: (unlocked: boolean) => void;
    onunlock: (pin: string) => Promise<UnlockResult>;
  }

  let { onclosed, onunlock }: Props = $props();

  const PIN_LENGTH = 4; // shortcut: fixed at 4 like the mock; read a pin length from settings if PINs grow
  const MESSAGES: Record<Exclude<UnlockResult, 'ok'>, string> = {
    wrong: 'Wrong PIN. Try again.',
    locked: 'Too many tries. Try again in 15 minutes.',
    offline: 'Can’t check the PIN right now. Try again.',
  };
  const slots = Array.from({ length: PIN_LENGTH }, (_, i) => i);

  let digits = $state('');
  let message = $state<string | null>(null);
  let shake = $state(false);
  let busy = $state(false);

  function onKey(e: KeyboardEvent): void {
    if (/^\d$/.test(e.key)) void press(e.key);
    else if (e.key === 'Backspace') back();
    else if (e.key === 'Escape') close(false);
  }

  /** Closing clears the sheet: if it's reopened while still leaving (its exit animation),
   *  Svelte shows this same instance again, so it must start empty. */
  function close(unlocked: boolean): void {
    digits = '';
    message = null;
    shake = false;
    onclosed(unlocked);
  }

  function back(): void {
    if (!busy) digits = digits.slice(0, -1);
  }

  async function press(k: string): Promise<void> {
    if (busy || digits.length >= PIN_LENGTH) return;
    message = null;
    const pin = digits + k;
    digits = pin;
    if (pin.length < PIN_LENGTH) return;
    busy = true;
    const result = await onunlock(pin);
    busy = false;
    if (result === 'ok') {
      close(true);
      return;
    }
    digits = '';
    message = MESSAGES[result];
    shake = result === 'wrong';
  }
</script>

<svelte:document onkeydown={onKey} />

<SheetHeading id="pin-title">Enter PIN</SheetHeading>
<div
  class={['dots', { wrong: shake }]}
  onanimationend={() => (shake = false)}
  role="img"
  aria-label="{digits.length} of 4 digits entered"
>
  {#each slots as i (i)}
    <PinDot filled={i < digits.length} />
  {/each}
</div>
<SheetStatus text={message} icon={CircleAlert} />
{#if busy}
  <div class="checking"><DaylightLoader label="Checking PIN…" /></div>
{:else}
  <PinKeypad onpress={press} oncancel={() => close(false)} ondelete={back} />
{/if}

<style>
  /* Holds the keypad's footprint so the sheet doesn't resize while the PIN is checked. */
  .checking {
    width: calc(3 * var(--pin-key-size) + 2 * var(--s-3));
    height: calc(4 * var(--pin-key-size) + 3 * var(--s-3));
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .dots {
    display: flex;
    gap: var(--gap);
  }

  @keyframes shake {
    0%,
    100% {
      transform: none;
    }

    25% {
      transform: translateX(calc(-1 * var(--gap-col)));
    }

    75% {
      transform: translateX(var(--gap-col));
    }
  }

  .dots.wrong {
    animation: shake var(--m-slow) ease-out 1;
  }

  @media (prefers-reduced-motion: reduce) {
    .dots.wrong {
      animation: none;
    }
  }
</style>
