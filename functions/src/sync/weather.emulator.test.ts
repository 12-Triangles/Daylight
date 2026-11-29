import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { syncWeatherOnce, type Fetch } from './weather.js';

// Runs under `firebase emulators:exec "npm test"`; skipped when no emulator is up.
describe.skipIf(!process.env['FIRESTORE_EMULATOR_HOST'])('syncWeather on the emulator', () => {
  // Own project: the sheets test runs in parallel and rewrites settings/board.
  const app = initializeApp({ projectId: 'demo-weather-test' }, 'weather-test');
  const db = getFirestore(app);
  afterAll(() => deleteApp(app));
  beforeAll(async () => {
    for (const c of ['events', 'weather', '_geocode', 'settings'])
      await db.recursiveDelete(db.collection(c));
  });

  const now = new Date('2026-11-16T18:00:00Z');
  const calls: string[] = [];
  // Mocked Open-Meteo: home is warm, the lake (geocoded) is cold; "Nowhere" has no results.
  const forecast = (high: number) => ({
    current: { temperature_2m: high - 5, weather_code: 2 },
    daily: {
      time: ['2026-11-16', '2026-11-17', '2026-11-18'],
      weather_code: [2, 61, 0],
      temperature_2m_max: [high, high - 2, high - 4],
      temperature_2m_min: [high - 15, high - 16, high - 18],
      precipitation_probability_max: [10, 70, 0],
    },
  });
  const fetchFn: Fetch = async (url) => {
    const u = new URL(url);
    calls.push(
      u.host.startsWith('geocoding')
        ? `geo:${u.searchParams.get('name')}`
        : `fc:${u.searchParams.get('latitude')}`,
    );
    const body = u.host.startsWith('geocoding')
      ? {
          results:
            u.searchParams.get('name') === 'Lake Springfield'
              ? [{ name: 'Lake Springfield', latitude: 39.72, longitude: -89.6 }]
              : [],
        }
      : forecast(u.searchParams.get('latitude') === '39.7200' ? 40 : 55);
    return { ok: true, status: 200, json: async () => body };
  };
  const event = (id: string, start: string, location?: string) =>
    db.doc(`events/${id}`).set({
      calendarId: 'fam',
      eventId: id,
      title: id,
      allDay: start.length === 10,
      start,
      end: start,
      startMs: Date.parse(start.length === 10 ? `${start}T06:00:00Z` : start),
      endMs: Date.parse(start.length === 10 ? `${start}T06:00:00Z` : start) + 3600e3,
      memberIds: [],
      countdown: false,
      status: 'confirmed',
      ...(location ? { location } : {}),
    });

  it('writes home weather and each located event its day, geocoding once', async () => {
    await db
      .doc('settings/board')
      .set({ weatherLocation: { lat: 39.78, lon: -89.65, label: 'Springfield' } });
    await event('lake', '2026-11-17T09:00:00-06:00', 'Lake Springfield');
    await event('nowhere', '2026-11-18', 'Nowhere, 12 Elm St');
    await event('home', '2026-11-17T12:00:00-06:00');
    await event('far', '2026-12-20T12:00:00-06:00', 'Lake Springfield');

    expect(await syncWeatherOnce(fetchFn, db, now)).toEqual({
      events: 2,
      written: 2,
      forecasts: 2,
    });
    expect((await db.doc('weather/current').get()).data()).toMatchObject({
      tempF: 50,
      label: 'Partly cloudy',
    });
    expect((await db.doc('weather/daily').get()).get('days')).toHaveLength(3);
    expect((await db.doc('events/lake').get()).get('weather')).toMatchObject({
      tempHighF: 38,
      tempLowF: 24,
      precipPct: 70,
      code: 61,
    });
    // No geocode near home → the home forecast for that day.
    expect((await db.doc('events/nowhere').get()).get('weather')).toMatchObject({
      tempHighF: 51,
      code: 0,
    });
    expect((await db.doc('events/home').get()).get('weather')).toBeUndefined();
    expect((await db.doc('events/far').get()).get('weather')).toBeUndefined();

    // Next hour, same forecast: cached geocodes, no rewrites.
    calls.length = 0;
    expect(await syncWeatherOnce(fetchFn, db, now)).toMatchObject({ written: 0 });
    expect(calls.filter((c) => c.startsWith('geo:'))).toEqual([]);

    // syncCalendars rewrote the event without weather: it comes back.
    await event('lake', '2026-11-17T09:00:00-06:00', 'Lake Springfield');
    expect(await syncWeatherOnce(fetchFn, db, now)).toMatchObject({ written: 1 });
  });

  it('fails loudly without a home location', async () => {
    await db.doc('settings/board').set({});
    await expect(syncWeatherOnce(fetchFn, db, now)).rejects.toThrow(/weatherLocation/);
  });
});
