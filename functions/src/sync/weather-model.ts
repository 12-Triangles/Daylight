// Pure part of syncWeather (T-17): Open-Meteo responses → `weather/current`, `weather/daily`
// and per-event forecasts; and which geocoding queries to try for an event location.
// No I/O here, so it's unit-tested directly.
import { HOME_TIME_ZONE } from '@daylight/shared/time';

export const FORECAST_DAYS = 7;
/** A geocoding hit farther than this from home is taken as the wrong town of that name. */
export const NEAR_KM = 150;

export interface Place {
  lat: number;
  lon: number;
  label: string;
}

/** Open-Meteo forecast with `current` and `daily` blocks (fahrenheit, local dates). */
export interface Forecast {
  current?: { time?: string; temperature_2m?: number; weather_code?: number };
  daily?: {
    time?: string[];
    weather_code?: number[];
    temperature_2m_max?: number[];
    temperature_2m_min?: number[];
    precipitation_probability_max?: (number | null)[];
  };
}

export function forecastUrl(p: Pick<Place, 'lat' | 'lon'>, tz = HOME_TIME_ZONE): string {
  const q = new URLSearchParams({
    latitude: p.lat.toFixed(4),
    longitude: p.lon.toFixed(4),
    current: 'temperature_2m,weather_code',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
    temperature_unit: 'fahrenheit',
    timezone: tz,
    forecast_days: String(FORECAST_DAYS),
  });
  return `https://api.open-meteo.com/v1/forecast?${q}`;
}

export function geocodeUrl(name: string): string {
  const q = new URLSearchParams({ name, count: '10', language: 'en', format: 'json' });
  return `https://geocoding-api.open-meteo.com/v1/search?${q}`;
}

/**
 * A US zip → Open-Meteo geocoding (T-45). Open-Meteo matches zips against each place's
 * `postcodes` list; checked by hand across urban and rural zips (2026-11-18) and reliable,
 * so there's no fallback zip service.
 */
export function zipUrl(zip: string): string {
  const q = new URLSearchParams({
    name: zip,
    count: '10',
    language: 'en',
    format: 'json',
    countryCode: 'US',
  });
  return `https://geocoding-api.open-meteo.com/v1/search?${q}`;
}

const STATES: Record<string, string> = Object.fromEntries(
  (
    'AL Alabama,AK Alaska,AZ Arizona,AR Arkansas,CA California,CO Colorado,CT Connecticut,' +
    'DE Delaware,DC District of Columbia,FL Florida,GA Georgia,HI Hawaii,ID Idaho,IL Illinois,' +
    'IN Indiana,IA Iowa,KS Kansas,KY Kentucky,LA Louisiana,ME Maine,MD Maryland,' +
    'MA Massachusetts,MI Michigan,MN Minnesota,MS Mississippi,MO Missouri,MT Montana,' +
    'NE Nebraska,NV Nevada,NH New Hampshire,NJ New Jersey,NM New Mexico,NY New York,' +
    'NC North Carolina,ND North Dakota,OH Ohio,OK Oklahoma,OR Oregon,PA Pennsylvania,' +
    'RI Rhode Island,SC South Carolina,SD South Dakota,TN Tennessee,TX Texas,UT Utah,' +
    'VT Vermont,VA Virginia,WA Washington,WV West Virginia,WI Wisconsin,WY Wyoming,PR Puerto Rico'
  )
    .split(',')
    .map((s) => [s.slice(3), s.slice(0, 2)]),
);

/** The result that lists `zip` among its postcodes, labelled "Elkhorn, NE". */
export function zipPlace(
  results: {
    latitude?: number;
    longitude?: number;
    name?: string;
    admin1?: string;
    postcodes?: string[];
  }[],
  zip: string,
): Place | undefined {
  const r = results.find((x) => x.postcodes?.includes(zip));
  if (r?.latitude == null || r.longitude == null || !r.name) return undefined;
  const state = STATES[r.admin1 ?? ''];
  return { lat: r.latitude, lon: r.longitude, label: state ? `${r.name}, ${state}` : r.name };
}

/** WMO weather codes (Open-Meteo docs) → the short label screen readers hear in the top bar. */
export function codeLabel(code: number): string {
  if (code === 0) return 'Clear';
  if (code <= 2) return 'Partly cloudy';
  if (code === 3) return 'Cloudy';
  if (code === 45 || code === 48) return 'Fog';
  if (code >= 51 && code <= 57) return 'Drizzle';
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return 'Rain';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'Snow';
  if (code >= 95) return 'Thunderstorm';
  return 'Cloudy';
}

export interface Day {
  date: string;
  highF: number;
  lowF: number;
  code: number;
  precipPct: number;
}

export function days(f: Forecast): Day[] {
  const d = f.daily ?? {};
  return (d.time ?? []).flatMap((date, i) => {
    const highF = d.temperature_2m_max?.[i];
    const lowF = d.temperature_2m_min?.[i];
    const code = d.weather_code?.[i];
    if (highF == null || lowF == null || code == null) return [];
    return [{ date, highF, lowF, code, precipPct: d.precipitation_probability_max?.[i] ?? 0 }];
  });
}

export function currentDoc(f: Forecast, at: string) {
  const c = f.current;
  if (c?.temperature_2m == null || c.weather_code == null) return undefined;
  return { tempF: c.temperature_2m, code: c.weather_code, label: codeLabel(c.weather_code), at };
}

/**
 * Queries to try for a free-text location, best first: the whole string, then each comma
 * part that could be a place name (not a street number or a "IL 62701" state/zip part).
 * Open-Meteo geocodes place names, not street addresses.
 */
export function geocodeQueries(location: string): string[] {
  const whole = location.trim();
  const parts = whole
    .split(',')
    .map((p) => p.trim())
    .filter((p) => /[a-z]{3}/i.test(p) && !/^\d/.test(p) && !/^[A-Z]{2}\s*\d{5}/.test(p));
  return [...new Set([whole, ...parts])].filter(Boolean).slice(0, 4);
}

const rad = (d: number) => (d * Math.PI) / 180;
export function km(a: Pick<Place, 'lat' | 'lon'>, b: Pick<Place, 'lat' | 'lon'>): number {
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/** The geocoding result nearest home, if any is within NEAR_KM ("Springfield" has many). */
export function nearest(
  results: { latitude?: number; longitude?: number; name?: string }[],
  home: Place,
): Place | undefined {
  let best: Place | undefined;
  for (const r of results) {
    if (r.latitude == null || r.longitude == null) continue;
    const p = { lat: r.latitude, lon: r.longitude, label: r.name ?? '' };
    if (km(p, home) <= NEAR_KM && (!best || km(p, home) < km(best, home))) best = p;
  }
  return best;
}

/** The event's local start date: the date itself for all-day events. */
export function localDate(start: string, startMs: number, tz = HOME_TIME_ZONE): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(start)) return start;
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(startMs));
  const n = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return `${n('year')}-${n('month')}-${n('day')}`;
}

/** Key for one forecast call: coordinates rounded to ~1 km, so nearby places share it. */
export const coordKey = (p: Pick<Place, 'lat' | 'lon'>) =>
  `${p.lat.toFixed(2)},${p.lon.toFixed(2)}`;
