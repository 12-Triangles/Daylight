// Phone web push (T-31). Loaded only by the phone layout (a dynamic import from PhoneToday), so
// the board never registers a service worker or touches FCM (docs/architecture.md §2).
// Flow: service worker → permission → FCM token → fcmTokens/{token}; the notifyToken
// function subscribes it to `family-adults` if the email is an adult's (T-18).
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { getMessaging, getToken, isSupported } from 'firebase/messaging';
import { app, auth, db, vapidKey } from './firebase';
import { isIos, isStandalone, type PushEnv } from './push-logic';

const DISMISSED = 'daylight.alerts.dismissed';

export async function pushEnv(): Promise<PushEnv> {
  let dismissed = false;
  try {
    dismissed = localStorage.getItem(DISMISSED) === '1';
  } catch {
    // private mode: show the card again next time
  }
  const nav = navigator as Navigator & { standalone?: boolean };
  return {
    hasKey: !!vapidKey,
    supported: 'Notification' in window && (await isSupported().catch(() => false)),
    ios: isIos(navigator.userAgent, navigator.platform, navigator.maxTouchPoints),
    standalone: isStandalone(nav.standalone, matchMedia('(display-mode: standalone)').matches),
    permission: 'Notification' in window ? Notification.permission : 'default',
    dismissed,
  };
}

export function dismissAlerts(): void {
  try {
    localStorage.setItem(DISMISSED, '1');
  } catch {
    // nothing to keep it in; it's only a convenience
  }
}

/**
 * Asks for permission (must run from a tap: iOS refuses otherwise) and registers this phone.
 * Also safe on every launch once granted: FCM tokens rotate, and a new one gets its own doc.
 */
export async function enablePush(ask: boolean): Promise<NotificationPermission> {
  const email = auth.currentUser?.email;
  if (!vapidKey || !email) return 'default';
  const permission = ask ? await Notification.requestPermission() : Notification.permission;
  if (permission !== 'granted') return permission;
  const sw = await navigator.serviceWorker.register('/push-sw.js');
  const token = await getToken(getMessaging(app), {
    vapidKey,
    serviceWorkerRegistration: sw,
  });
  // Rules allow create but not update, so only write a token we haven't stored yet.
  const ref = doc(db, 'fcmTokens', token);
  if (!(await getDoc(ref)).exists()) {
    await setDoc(ref, {
      email: email.toLowerCase(),
      platform: isIos(navigator.userAgent, navigator.platform, navigator.maxTouchPoints)
        ? 'ios'
        : 'web',
      createdAt: new Date().toISOString(),
    });
  }
  return permission;
}
