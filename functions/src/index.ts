import { onRequest } from 'firebase-functions/v2/https';
import { HOME_TIME_ZONE } from '@daylight/shared/time';

// Placeholder so the emulator has something to load; real functions arrive in Stage 3.
export const health = onRequest((_req, res) => {
  res.json({ ok: true, timeZone: HOME_TIME_ZONE });
});

export { lockAdult, unlockAdult } from './adult.js';
export { notifyStatus, notifyToken, remindEvents } from './notify.js';
export { syncSheets } from './sync/sheets.js';
export { syncCalendars } from './sync/calendars.js';
export { syncTasks } from './sync/tasks.js';
export { syncWeather } from './sync/weather.js';
export {
  writebackCompletion,
  writebackListItem,
  writebackRedemption,
  writebackSettingsEdit,
} from './writeback/index.js';
export { writebackImportDecision, writebackProposedEvent } from './writeback/apply.js';
export { addPhoto, deletePhoto } from './photos.js';
export { pairBoard } from './pair.js';

export { householdSettings } from './household.js';
