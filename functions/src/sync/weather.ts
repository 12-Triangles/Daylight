// syncWeather (T-17, docs/architecture.md §3.1): hourly Open-Meteo forecast (no key needed).
//   home (`settings/board.weatherLocation`) → `weather/current`, `weather/daily` (7 days)
//   each event with a location starting in the next 7 days → `events/*.weather` for its day
// Event locations are geocoded once and cached in `_geocode/{hash}`, misses included
// (shortcut: a miss is never retried; delete the doc to retry a fixed-up location).
// A location that doesn't geocode near home falls back to the home forecast: family events
// are almost always local, and a near forecast beats none.
// Every event weather is rewritten when its values change, because syncCalendars drops the
// field whenever the event itself changes.
import type { Firestore } from 'firebase-admin/firestore';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { runSync } from '../writeback/job.ts';
import { hashOf } from './sheets-model.ts';
import {
  coordKey,
  currentDoc,
  days,
  FORECAST_DAYS,
  forecastUrl,
  geocodeQueries,
  geocodeUrl,
  localDate,
  nearest,
  type Day,
  type Forecast,
  type Place,
  zipPlace,
  zipUrl,
} from './weather-model.ts';

export type Fetch = (
  url: string,
) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

async function getJson<T>(fetchFn: Fetch, url: string): Promise<T> {
  const res = await fetchFn(url);
  if (!res.ok) throw new Error(`Open-Meteo ${res.status} for ${url.split('?')[0]}`);
  return (await res.json()) as T;
}

/** Geocodes an event location near home, through the `_geocode` cache. */
async function placeFor(
  fetchFn: Fetch,
  db: Firestore,
  location: string,
  home: Place,
): Promise<Place | undefined> {
  const ref = db.collection('_geocode').doc(hashOf(location.trim().toLowerCase()));
  const cached = (await ref.get()).data();
  if (cached) return cached['miss'] ? undefined : (cached as Place);
  let hit: Place | undefined;
  for (const q of geocodeQueries(location)) {
    const r = await getJson<{
      results?: { latitude?: number; longitude?: number; name?: string }[];
    }>(fetchFn, geocodeUrl(q));
    hit = nearest(r.results ?? [], home);
    if (hit) break;
  }
  await ref.set(hit ? { ...hit, location } : { miss: true, location });
  return hit;
}

/** A 5-digit US zip → its place, or undefined when Open-Meteo doesn't know it. */
export async function geocodeZip(fetchFn: Fetch, zip: string): Promise<Place | undefined> {
  if (!/^\d{5}$/.test(zip)) return undefined;
  const r = await getJson<{ results?: Parameters<typeof zipPlace>[0] }>(fetchFn, zipUrl(zip));
  return zipPlace(r.results ?? [], zip);
}

export interface WeatherResult {
  events: number;
  written: number;
  forecasts: number;
}

export async function syncWeatherOnce(
  fetchFn: Fetch,
  db: Firestore,
  now = new Date(),
): Promise<WeatherResult> {
  const home = (await db.doc('settings/board').get()).get('weatherLocation') as Place | undefined;
  if (!home || !Number.isFinite(home.lat) || !Number.isFinite(home.lon))
    throw new Error('settings/board has no weatherLocation');
  const at = now.toISOString().replace(/\.\d{3}Z$/, 'Z');

  // One forecast per ~1 km cell; home first.
  const forecasts = new Map<string, Day[]>();
  const homeForecast = await getJson<Forecast>(fetchFn, forecastUrl(home));
  forecasts.set(coordKey(home), days(homeForecast));
  const current = currentDoc(homeForecast, at);
  if (current) await db.doc('weather/current').set(current);
  await db.doc('weather/daily').set({ days: forecasts.get(coordKey(home)) });

  const snap = await db
    .collection('events')
    .where('startMs', '>=', now.getTime() - 864e5) // today's events that already started
    .where('startMs', '<', now.getTime() + FORECAST_DAYS * 864e5)
    .get();
  const result: WeatherResult = { events: 0, written: 0, forecasts: 1 };
  const w = db.bulkWriter();
  for (const d of snap.docs) {
    const location = String(d.get('location') ?? '').trim();
    if (!location) continue;
    result.events++;
    const place = (await placeFor(fetchFn, db, location, home)) ?? home;
    const key = coordKey(place);
    if (!forecasts.has(key)) {
      forecasts.set(key, days(await getJson<Forecast>(fetchFn, forecastUrl(place))));
      result.forecasts++;
    }
    const date = localDate(String(d.get('start') ?? ''), Number(d.get('startMs')));
    const day = forecasts.get(key)?.find((x) => x.date === date);
    if (!day) continue;
    const weather = {
      tempHighF: day.highF,
      tempLowF: day.lowF,
      precipPct: day.precipPct,
      code: day.code,
    };
    const old = d.get('weather') as Record<string, unknown> | undefined;
    // Same forecast as last hour: skip the write (and the board's re-render).
    if (old && Object.entries(weather).every(([k, v]) => old[k] === v)) continue;
    void w.update(d.ref, { weather: { ...weather, at } });
    result.written++;
  }
  await w.close();
  return result;
}

export const syncWeather = onSchedule(
  { schedule: 'every 60 minutes', timeZone: 'America/Chicago', retryCount: 0 },
  () =>
    runSync(
      'weather',
      async (db) => {
        const r = await syncWeatherOnce(fetch, db);
        console.log(
          `syncWeather: ${r.events} events, ${r.written} written, ${r.forecasts} forecasts`,
        );
      },
      { authAware: false }, // Open-Meteo, not Google: a failure here is never a revoked grant
    ),
);
