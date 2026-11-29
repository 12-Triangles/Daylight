// Firebase client. The board reads Firestore only (no Google APIs, no FCM); phones add FCM
// web push through push.ts, which only the phone layout loads.
import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth } from 'firebase/auth';
import {
  connectFirestoreEmulator,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore';
import { connectFunctionsEmulator, getFunctions } from 'firebase/functions';

import { firebaseConfig } from './firebase-config.js';

const { config, useEmulators } = firebaseConfig(import.meta.env);
export const app = initializeApp(config);

// The public half of the project's Web Push certificate (Firebase console → Cloud Messaging).
// Public, like the apiKey. Null until it's generated (docs/blockers.md T-31); the phone then
// offers no alerts. The emulators have no FCM, so the demo project never has one.
export const vapidKey: string | null = null;

export const auth = getAuth(app);
// IndexedDB cache: the board keeps showing the last data through Wi-Fi drops and reloads.
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
});
export const fns = getFunctions(app, 'us-central1');

// demo-* projects only exist in the emulator. Use the page's host so a panel on the LAN
// reaches the emulators on the dev machine.
if (useEmulators) {
  const host = location.hostname;
  connectAuthEmulator(auth, `http://${host}:9099`, { disableWarnings: true });
  connectFirestoreEmulator(db, host, 8080);
  connectFunctionsEmulator(fns, host, 5001);
}
