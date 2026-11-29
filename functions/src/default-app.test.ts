import { getApps, initializeApp } from 'firebase-admin/app';
import { describe, expect, it } from 'vitest';
import { db } from './writeback/job.js';

// Production bug (T-41): a Firestore trigger made firebase-functions create its own named app
// first, so "any app exists?" skipped initializing the default one and getFirestore() threw.
describe('default admin app', () => {
  it('is created even when firebase-functions made a named app first', () => {
    initializeApp({ projectId: 'demo-x' }, '__FIREBASE_FUNCTIONS_SDK__');
    expect(() => db()).not.toThrow();
    expect(getApps().map((a) => a.name)).toContain('[DEFAULT]');
  });
});
