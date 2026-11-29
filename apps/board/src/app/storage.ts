// Firebase Storage, for phone photo uploads only (T-55). Its own module, imported on demand by
// Settings, so the board's bundle never loads the Storage SDK.
import { connectStorageEmulator, getStorage } from 'firebase/storage';
import { app } from './firebase';

export const storage = getStorage(app);
if (app.options.projectId?.startsWith('demo-'))
  connectStorageEmulator(storage, location.hostname, 9199);
