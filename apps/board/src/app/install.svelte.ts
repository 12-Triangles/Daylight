// T-52: the phone's "add to Home Screen" offer. Imported from main.ts so the
// `beforeinstallprompt` listener is up before sign-in (Chrome fires it once, early). Only the
// phone layout reads this; the board (a WebView that never fires the event) shows nothing.
import { installMode, isIos, isStandalone, type InstallMode } from './push-logic';

/** Chrome's install event; not in the DOM lib types. */
interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const DISMISSED = 'daylight.install.dismissed';
const nav = navigator as Navigator & { standalone?: boolean };

function readDismissed(): boolean {
  try {
    return localStorage.getItem(DISMISSED) === '1';
  } catch {
    return false; // private mode: the banner comes back next time
  }
}

const state = $state({
  event: null as InstallPromptEvent | null,
  installed: isStandalone(nav.standalone, matchMedia('(display-mode: standalone)').matches),
  dismissed: readDismissed(),
});

addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault(); // no mini-infobar: our banner and Settings row offer it instead
  state.event = e as InstallPromptEvent;
});
addEventListener('appinstalled', () => {
  state.installed = true;
  state.event = null;
});

const ios = isIos(navigator.userAgent, navigator.platform, navigator.maxTouchPoints);

export const install = {
  /** What Settings shows (a permanent row). */
  get mode(): InstallMode {
    return installMode({ standalone: state.installed, ios, canPrompt: !!state.event });
  },
  /** Whether Today shows the dismissible banner. */
  get banner(): boolean {
    return !state.dismissed && this.mode !== 'none';
  },
};

/** Chrome's own install dialog. Must run from a tap; the event can be used only once. */
export async function promptInstall(): Promise<void> {
  const e = state.event;
  if (!e) return;
  state.event = null;
  await e.prompt();
  // A "Cancel" leaves no new event until reload; the iOS-less 'none' then hides both offers.
  if ((await e.userChoice).outcome === 'accepted') state.installed = true;
}

export function dismissInstall(): void {
  state.dismissed = true;
  try {
    localStorage.setItem(DISMISSED, '1');
  } catch {
    // nothing to keep it in; it's only a convenience
  }
}
