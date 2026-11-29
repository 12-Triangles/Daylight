// Phone alerts card (T-31): which prompt, if any, the phone's Today screen shows about push.
// Push is phones-only (docs/architecture.md §2); the board never reaches this.

export interface PushEnv {
  /** A public VAPID key is configured for this deployment (none on the emulators). */
  hasKey: boolean;
  /** The browser has service workers, PushManager and Notification. */
  supported: boolean;
  /** iPhone or iPad (iPadOS reports itself as a Mac with touch). */
  ios: boolean;
  /** Running from the Home Screen (iOS only allows web push there, iOS 16.4+). */
  standalone: boolean;
  permission: 'default' | 'granted' | 'denied';
  dismissed: boolean;
}

/** ask: offer the Turn on button. blocked: say where to allow it.
 *  none: nothing to show (on, dismissed, or not possible). */
export type AlertsCard = 'ask' | 'blocked' | 'none';

export function alertsCard(e: PushEnv): AlertsCard {
  if (e.dismissed || !e.hasKey) return 'none';
  // Safari tabs have no push at all; the install banner (T-52) sends them to the Home Screen.
  if (e.ios && !e.standalone) return 'none';
  if (!e.supported) return 'none';
  if (e.permission === 'denied') return 'blocked';
  return e.permission === 'granted' ? 'none' : 'ask';
}

export function isIos(ua: string, platform: string, touchPoints: number): boolean {
  return /iPhone|iPad|iPod/.test(ua) || (platform === 'MacIntel' && touchPoints > 1);
}

/** T-52 install offer. prompt: Chrome handed us `beforeinstallprompt`, so an Install button.
 *  ios: Share → Add to Home Screen steps (Safari has no prompt). none: installed, or no way to. */
export type InstallMode = 'prompt' | 'ios' | 'none';

export function installMode(e: {
  standalone: boolean;
  ios: boolean;
  canPrompt: boolean;
}): InstallMode {
  if (e.standalone) return 'none';
  if (e.canPrompt) return 'prompt';
  return e.ios ? 'ios' : 'none';
}

/** Running from the Home Screen: `navigator.standalone` on iOS, the display mode elsewhere. */
export function isStandalone(
  navStandalone: boolean | undefined,
  displayStandalone: boolean,
): boolean {
  return navStandalone === true || displayStandalone;
}
