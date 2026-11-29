<script lang="ts">
  interface Props {
    color: string;
    time: string;
    share: number;
    over?: boolean;
  }

  let { color, time, share, over = false }: Props = $props();

  const radius = 200;
  const circumference = 2 * Math.PI * radius;
</script>

<div class="km-ring">
  <svg viewBox="0 0 480 480" aria-hidden="true">
    <circle class="km-track" cx="240" cy="240" r={radius} />
    <circle
      class="km-left"
      cx="240"
      cy="240"
      r={radius}
      style:stroke="var(--{color})"
      stroke-dasharray={circumference}
      stroke-dashoffset={circumference * (1 - share)}
    />
  </svg>
  <span class={['km-time', { over }]} role="timer">{over ? 'Time’s up!' : time}</span>
</div>

<style>
  .km-ring {
    position: relative;
    width: var(--kid-dial-size);
    height: var(--kid-dial-size);
  }

  .km-ring svg {
    width: 100%;
    height: 100%;
    transform: rotate(-90deg); /* The ring empties from 12 o'clock. */
  }

  .km-ring circle {
    fill: none;
    stroke-width: var(--kid-dial-stroke);
  }

  .km-track {
    stroke: var(--ground);
  }

  .km-left {
    stroke-linecap: round;
    transition: stroke-dashoffset var(--kid-dial-tick) linear;
  }

  .km-time {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: var(--t-xxl);
    font-weight: 800;
  }

  .km-time.over {
    font-size: var(--t-xl);
  }

  @media (prefers-reduced-motion: reduce) {
    .km-left {
      transition: none;
    }
  }
</style>
