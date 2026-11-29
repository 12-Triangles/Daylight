import { describe, expect, it } from 'vitest';
import { firebaseConfig } from './firebase-config.js';

const production = {
  VITE_DAYLIGHT_USE_EMULATORS: 'false',
  VITE_FIREBASE_PROJECT_ID: 'example-household',
  VITE_FIREBASE_APP_ID: 'example-app',
  VITE_FIREBASE_API_KEY: 'example-public-key',
  VITE_FIREBASE_AUTH_DOMAIN: 'example-household.firebaseapp.com',
  VITE_FIREBASE_STORAGE_BUCKET: 'example-household.firebasestorage.app',
  VITE_FIREBASE_MESSAGING_SENDER_ID: '123456789',
};

describe('household Firebase configuration', () => {
  it('uses only the synthetic emulator project by default', () => {
    expect(firebaseConfig({})).toEqual({
      useEmulators: true,
      config: {
        projectId: 'demo-daylight',
        apiKey: 'demo-key',
        authDomain: 'localhost',
        storageBucket: 'demo-daylight.appspot.com',
      },
    });
  });

  it('ignores production identifiers until production is explicitly enabled', () => {
    expect(
      firebaseConfig({ ...production, VITE_DAYLIGHT_USE_EMULATORS: 'true' }).config.projectId,
    ).toBe('demo-daylight');
  });

  it('requires every production value rather than falling back to another household', () => {
    for (const key of Object.keys(production).filter(
      (key) => key !== 'VITE_DAYLIGHT_USE_EMULATORS',
    )) {
      expect(() => firebaseConfig({ ...production, [key]: '' })).toThrow(`Missing ${key}`);
    }
  });

  it('uses the operator-supplied production project', () => {
    expect(firebaseConfig(production)).toMatchObject({
      useEmulators: false,
      config: {
        projectId: 'example-household',
        apiKey: 'example-public-key',
        storageBucket: 'example-household.firebasestorage.app',
      },
    });
  });

  it('rejects a demo project when production is enabled', () => {
    expect(() =>
      firebaseConfig({ ...production, VITE_FIREBASE_PROJECT_ID: 'demo-daylight' }),
    ).toThrow('Production requires a real Firebase project ID.');
  });
});
