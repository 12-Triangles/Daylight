<script lang="ts">
  import { Minus, Plus } from 'lucide';
  import Button from '../atoms/Button.svelte';
  import Icon from '../atoms/Icon.svelte';

  interface Props {
    value: string;
    lessLabel: string;
    moreLabel: string;
    onless: () => void;
    onmore: () => void;
    lessDisabled?: boolean;
    moreDisabled?: boolean;
    announceValue?: boolean;
    prominent?: boolean;
    eventField?: boolean;
  }

  let {
    value,
    lessLabel,
    moreLabel,
    onless,
    onmore,
    lessDisabled = false,
    moreDisabled = false,
    announceValue = false,
    prominent = false,
    eventField = false,
  }: Props = $props();
</script>

<div class="stepper" data-event-field={eventField}>
  <Button round aria-label={lessLabel} disabled={lessDisabled} onclick={onless}>
    <Icon icon={Minus} />
  </Button>
  <span
    class={['stepper-value', prominent && 'timer-minutes']}
    aria-live={announceValue ? 'polite' : undefined}>{value}</span
  >
  <Button round aria-label={moreLabel} disabled={moreDisabled} onclick={onmore}>
    <Icon icon={Plus} />
  </Button>
</div>

<style>
  div:where(.stepper) {
    display: flex;
    align-items: center;
    gap: var(--stepper-gap, var(--s-2));
    margin-left: var(--stepper-margin-left);
    --btn-disabled-opacity: 0.4;
    --btn-disabled-cursor: default;
  }

  span:where(.stepper-value) {
    min-width: var(--stepper-value-width);
    text-align: center;
    font-size: var(--t-m);
    font-weight: 800;
  }

  .stepper[data-event-field='true'] {
    flex: var(--event-stepper-flex);
    min-width: var(--event-stepper-min-width);
  }

  .stepper[data-event-field='true'] .stepper-value {
    min-width: var(--event-stepper-value-width);
    flex: var(--event-stepper-flex);
  }

  span:where(.timer-minutes) {
    min-width: var(--stepper-timer-value-width);
    font-size: var(--t-xxl);
  }
</style>
