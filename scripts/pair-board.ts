// Pairs a board in the EMULATOR by the 6-character code its pairing screen shows:
// writes devices/{uid} as an adult would from a phone (T-31 builds the real phone flow).
// Run: npm run pair -- ABC123   (emulators running; see README "Preview on the panel")
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

const code = (process.argv[2] ?? '').trim().toUpperCase();
if (!/^[A-Z0-9]{6}$/.test(code)) {
  console.error('Usage: npm run pair -- <6-character code from the board>');
  process.exit(1);
}
// Same guard as the seed: never touch a real project.
process.env['FIRESTORE_EMULATOR_HOST'] ??= '127.0.0.1:8080';
process.env['FIREBASE_AUTH_EMULATOR_HOST'] ??= '127.0.0.1:9099';
const app = initializeApp({ projectId: 'demo-daylight' });

const { users } = await getAuth(app).listUsers(1000);
const matches = users.filter((u) => u.uid.toUpperCase().startsWith(code));
if (matches.length !== 1) {
  console.error(`Expected one board with code ${code}, found ${matches.length}.`);
  process.exit(1);
}
const uid = matches[0]?.uid ?? '';
await getFirestore(app).doc(`devices/${uid}`).set({
  label: 'Panel (LAN preview)',
  pairedBy: 'preview-script',
  pairedAt: new Date().toISOString(),
});
console.log(`Paired board ${code} (${uid}).`);
