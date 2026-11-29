// Motion tiers (DESIGN.md Motion, ported from Fluid Functionalism's springs). The CSS side
// lives in styles.css as --m-* tokens; this file holds what CSS can't do on Chrome 111:
// the slow tier's spring (CSS linear() easing needs Chrome 113), sheet exits that outlive
// their {#if}, and the tab/segment pill that slides between options.
// Only transform and opacity ever move. Reduced motion keeps the fades and drops the travel.
import { Spring } from 'svelte/motion';
import type { TransitionConfig } from 'svelte/transition';

/** Enter and exit durations (ms), one tier quicker on the way out, never the enter spring. */
export const TIERS = {
  fast: { enter: 80, exit: 60 },
  moderate: { enter: 160, exit: 120 },
  slow: { enter: 240, exit: 160 },
} as const;

/** The no-overshoot enter curve (--ease-enter) and the exit curve (--ease-exit). */
export const EASE_ENTER = 'cubic-bezier(0.23, 1, 0.32, 1)';
const easeEnter = (t: number): number => 1 - Math.pow(1 - t, 4); // close to EASE_ENTER, for JS-driven css()
const easeExit = (t: number): number => t * t; // ease-in on the way out (t runs 1 → 0 in an outro)

/* FF slow = Motion spring { duration: 0.24, bounce: 0.12 }. Svelte's Spring steps in 60 fps
   frames (v' = v·(1 − damping) + stiffness·Δ), so the constants were fit by simulation:
   0.24 / 0.66 settles to 0.1% in ~233 ms with a 0.7% overshoot, FF's small bounce. */
export const SLOW_SPRING = { stiffness: 0.24, damping: 0.66, precision: 0.001 };

export function reducedMotion(): boolean {
  return matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/* Settings' "Reduce motion" switch: per device (localStorage), and stronger than the OS
   preference above: nothing moves or fades. CSS obeys the `no-motion` class on <html>
   (styles.css); the JS helpers below check motion.off. Not an `ml:` key: listen.ts wipes those. */
const MOTION_OFF = 'daylight.motion.off';

function readMotionOff(): boolean {
  try {
    return localStorage.getItem(MOTION_OFF) === '1';
  } catch {
    return false; // private mode: motion stays on
  }
}

export const motion = $state({ off: readMotionOff() });
document.documentElement.classList.toggle('no-motion', motion.off);

export function setMotionOff(off: boolean): void {
  motion.off = off;
  document.documentElement.classList.toggle('no-motion', off);
  try {
    localStorage.setItem(MOTION_OFF, off ? '1' : '0');
  } catch {
    // private mode: holds until reload
  }
}

/** Sheets and dialogs enter on the slow spring: the scrim fades in, the sheet fades and grows
 *  from 97% (FF Dialog). Call from the component's script; style the elements with the result. */
export function sheetEnter(): { readonly scrim: string; readonly sheet: string } {
  const reduced = reducedMotion();
  const shown = new Spring(motion.off ? 1 : 0, SLOW_SPRING);
  shown.target = 1;
  return {
    get scrim() {
      return `opacity: ${Math.min(shown.current, 1)}`;
    },
    get sheet() {
      const v = shown.current;
      return reduced
        ? `opacity: ${Math.min(v, 1)}`
        : `opacity: ${Math.min(v, 1)}; transform: scale(${0.97 + 0.03 * v})`;
    },
  };
}

/** While an element leaves it takes no taps and is hidden from assistive tech, so it never
 *  doubles the element that replaced it (two dialogs, two rows). If the {#if} reopens mid-exit,
 *  Svelte cancels the outro and keeps the element, calling tick(1, 0): that undoes the block,
 *  so a sheet that's shown again isn't left dead. */
function whileLeaving(node: Element): (t: number) => void {
  const el = node as HTMLElement;
  const block = (on: boolean): void => {
    el.style.pointerEvents = on ? 'none' : '';
    el.inert = on;
    if (on) el.setAttribute('aria-hidden', 'true');
    else el.removeAttribute('aria-hidden');
  };
  block(true);
  // The first frame of an outro also reports t = 1, so only a return to 1 after the exit has
  // moved (Svelte's cancel) unblocks.
  let moved = false;
  return (t) => {
    if (t < 1) moved = true;
    else if (moved) block(false);
  };
}

/** Sheet exit (use with |global so it plays when the parent's {#if} closes it): the slow
 *  tier's 160 ms tween back to 97% and transparent (see whileLeaving). */
export function sheetExit(
  node: Element,
  { scale = true }: { scale?: boolean } = {},
): TransitionConfig {
  const tick = whileLeaving(node);
  if (motion.off) return { duration: 0, tick };
  const move = scale && !reducedMotion();
  return {
    duration: TIERS.slow.exit,
    tick,
    easing: easeExit,
    css: (t) => (move ? `opacity: ${t}; transform: scale(${0.97 + 0.03 * t})` : `opacity: ${t}`),
  };
}

/** Panels on the moderate tier, rising or lifting 12px (reduced motion: fade only).
 *  in: content arriving (the picked meal's detail), 160 ms.
 *  out: a banner, card or row leaving, 120 ms (see whileLeaving). */
export function panel(
  node: Element,
  _params: unknown,
  { direction }: { direction: 'in' | 'out' | 'both' },
): TransitionConfig {
  if (motion.off)
    return direction === 'in' ? { duration: 0 } : { duration: 0, tick: whileLeaving(node) };
  const move = !reducedMotion();
  if (direction === 'in') {
    return {
      duration: TIERS.moderate.enter,
      easing: easeEnter,
      css: (t) =>
        move ? `opacity: ${t}; transform: translateY(${(1 - t) * 12}px)` : `opacity: ${t}`,
    };
  }
  const tick = whileLeaving(node);
  return {
    duration: TIERS.moderate.exit,
    tick,
    easing: easeExit,
    css: (t) =>
      move ? `opacity: ${t}; transform: translateY(${(t - 1) * 12}px)` : `opacity: ${t}`,
  };
}

const SELECTED = ':scope > [aria-current="page"], :scope > [aria-pressed="true"]';

/** FF Tabs on transform only: each option draws its selected fill as ::before (styles.css).
 *  When the selection changes, the new fill starts at the old option's place and width
 *  (FLIP: translateX + scaleX from the left edge) and settles to none on the moderate tier.
 *  Reduced motion: the new fill fades in on the fast tier instead. Pass the selected value so
 *  Svelte calls update after each change. offsetLeft/offsetWidth are layout px, so the board's
 *  --fit scale doesn't skew the numbers. */
export function slidePill(
  node: HTMLElement,
  selected: unknown,
): { update: (selected: unknown) => void } {
  let key = selected;
  let last = node.querySelector<HTMLElement>(SELECTED);
  return {
    update(selected) {
      if (selected === key) return;
      key = selected;
      const next = node.querySelector<HTMLElement>(SELECTED);
      if (last && next && last !== next && last.isConnected && !motion.off) {
        const frames = reducedMotion()
          ? [{ opacity: 0 }, { opacity: 1 }]
          : [
              {
                transform: `translateX(${last.offsetLeft - next.offsetLeft}px) scaleX(${last.offsetWidth / next.offsetWidth})`,
              },
              { transform: 'none' },
            ];
        const tier = reducedMotion() ? TIERS.fast : TIERS.moderate;
        next.animate(frames, {
          duration: tier.enter,
          easing: EASE_ENTER,
          pseudoElement: '::before',
        });
      }
      last = next;
    },
  };
}

/** A block that appears or collapses (the timer strip, the phone's banner slot) would push
 *  everything after it by its whole height at once. Instead, the following siblings glide from
 *  where they were (FLIP, transform only): moderate enter when it grows, moderate exit when it
 *  collapses. ResizeObserver runs after layout and before paint, so nothing flickers.
 *  offsetHeight is layout px, so the board's --fit scale doesn't skew it. Reduced motion: none. */
export function pushFollowing(node: HTMLElement): { destroy: () => void } {
  let h = node.offsetHeight;
  const ro = new ResizeObserver(() => {
    const d = node.offsetHeight - h;
    h += d;
    if (!d || motion.off || reducedMotion()) return;
    const grow = d > 0;
    for (let el = node.nextElementSibling; el; el = el.nextElementSibling)
      el.animate([{ transform: `translateY(${-d}px)` }, { transform: 'none' }], {
        duration: grow ? TIERS.moderate.enter : TIERS.moderate.exit,
        easing: grow ? EASE_ENTER : 'cubic-bezier(0.4, 0, 1, 1)',
      });
  });
  ro.observe(node);
  return { destroy: () => ro.disconnect() };
}
