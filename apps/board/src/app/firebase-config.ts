/** Browser configuration is public. Server credentials never belong in Vite env values. */
export function firebaseConfig(env: Record<string, unknown>) {
  const useEmulators = env['VITE_DAYLIGHT_USE_EMULATORS'] !== 'false';
  function required(name: string): string {
    const value = env[name];
    if (typeof value !== 'string' || !value.trim()) {
      throw new Error(`Missing ${name}. See apps/board/.env.example.`);
    }
    return value.trim();
  }
  const config = useEmulators
    ? {
        projectId: 'demo-daylight',
        apiKey: 'demo-key',
        authDomain: 'localhost',
        storageBucket: 'demo-daylight.appspot.com',
      }
    : {
        projectId: required('VITE_FIREBASE_PROJECT_ID'),
        appId: required('VITE_FIREBASE_APP_ID'),
        apiKey: required('VITE_FIREBASE_API_KEY'),
        authDomain: required('VITE_FIREBASE_AUTH_DOMAIN'),
        storageBucket: required('VITE_FIREBASE_STORAGE_BUCKET'),
        messagingSenderId: required('VITE_FIREBASE_MESSAGING_SENDER_ID'),
      };
  if (!useEmulators && config.projectId.startsWith('demo-')) {
    throw new Error('Production requires a real Firebase project ID.');
  }
  return { useEmulators, config };
}
