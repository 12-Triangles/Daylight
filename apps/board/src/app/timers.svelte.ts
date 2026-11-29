// The board's kitchen timers (T-47) as shared state: the top-bar strip, the timer sheet and
// the shell's screensaver check all read this one list. Every change is written to
// localStorage at once, so a reload (or a Fully Kiosk restart) picks the timers back up.
import { addTimer, loadTimers, saveTimers, TIMERS_KEY, type ClockTimer } from './clock-timers';
import { pauseTimer, startTimer } from './timer-logic';

function read(): ClockTimer[] {
  try {
    return loadTimers(localStorage.getItem(TIMERS_KEY));
  } catch {
    return []; // storage blocked: timers still work, they just don't survive a reload
  }
}

class Timers {
  list = $state.raw<ClockTimer[]>(read());

  private set(next: ClockTimer[]): void {
    this.list = next;
    try {
      localStorage.setItem(TIMERS_KEY, saveTimers(next));
    } catch {
      // storage full or blocked: keep running in memory
    }
  }

  private map(id: string, f: (t: ClockTimer) => ClockTimer): void {
    this.set(this.list.map((t) => (t.id === id ? f(t) : t)));
  }

  add(minutes: number, label: string): void {
    unlockAudio(); // the Start tap is the gesture Chrome needs before a chime can play
    this.set(addTimer(this.list, minutes, label, Date.now()));
  }

  pause(id: string): void {
    this.map(id, (t) => ({ ...t, ...pauseTimer(t, Date.now()) }));
  }

  resume(id: string): void {
    this.map(id, (t) => ({ ...t, ...startTimer(t, Date.now()) }));
  }

  /** Cancel, or tap a ringing timer away. */
  remove(id: string): void {
    this.set(this.list.filter((t) => t.id !== id));
  }
}

export const timers = new Timers();

let audio: AudioContext | null = null;

/** Arms the chime; any tap on the board will do (a reload leaves Chrome's audio suspended). */
export function unlockAudio(): void {
  try {
    audio ??= new AudioContext();
    void audio.resume();
  } catch {
    audio = null; // no Web Audio: the card still flashes
  }
}

/** Eighth note at 105 BPM in 4/4. */
const EIGHTH_S = 60 / 105 / 2;

/** The chime phrase: [Hz, start, length, peak volume], start and length in eighth notes.
 *  An F3–A3–D4 chord held under the melody D4, C5, C5, C5, then B4 tied over the bar
 *  with a G3–B3–D4 chord under it. */
const PHRASE: [number, number, number, number][] = [
  [174.61, 0, 3, 0.05], // F3 ┐
  [220.0, 0, 3, 0.05], //  A3 ├ chord, tied through the third eighth
  [293.66, 0, 3, 0.08], // D4 ┘ (also the melody's first note)
  [523.25, 1, 1, 0.12], // C5
  [523.25, 2, 1, 0.12], // C5
  [523.25, 3, 1, 0.12], // C5
  [493.88, 4, 3, 0.12], // B4, tied over the barline
  [196.0, 4, 3, 0.05], //  G3 ┐
  [246.94, 4, 3, 0.05], // B3 ├ G chord under the B4, resolving the phrase
  [293.66, 4, 3, 0.05], // D4 ┘
];

/** One soft play of PHRASE, made with Web Audio so there's no sound file to ship.
 *  After a reload Chrome keeps the context suspended until the next tap on the board. */
export function chime(): void {
  unlockAudio();
  const ctx = audio;
  if (!ctx) return;
  const at = ctx.currentTime;
  // Low peak volume and a short fade-in: noticeable across the kitchen without startling.
  for (const [hz, beat, length, peak] of PHRASE) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    const start = at + beat * EIGHTH_S;
    const end = start + length * EIGHTH_S;
    o.frequency.value = hz;
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(peak, start + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, end);
    o.connect(g).connect(ctx.destination);
    o.start(start);
    o.stop(end + 0.02);
  }
}
