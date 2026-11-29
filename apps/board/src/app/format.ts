// Pure display helpers for the app shell (tested in format.test.ts).

const formatters = new Map<string, Intl.DateTimeFormat>();
/** A shared `Intl.DateTimeFormat`: building one is slow on the Chrome 111 panel, and screens
 *  format per chip, per cell and every second. */
export function dtf(opts: Intl.DateTimeFormatOptions, locale = 'en-US'): Intl.DateTimeFormat {
  const id = locale + JSON.stringify(opts);
  let f = formatters.get(id);
  if (!f) formatters.set(id, (f = new Intl.DateTimeFormat(locale, opts)));
  return f;
}

/** "3:42": 12-hour clock without AM/PM, as on the mocks. */
export function clockText(now: Date, timeZone: string): string {
  return dtf({ hour: 'numeric', minute: '2-digit', timeZone })
    .formatToParts(now)
    .filter((p) => p.type === 'hour' || p.type === 'minute' || p.type === 'literal')
    .map((p) => p.value)
    .join('')
    .trim();
}

/** "Wed, Nov 18": the board top bar's date under the clock (T-53). */
export function shortDate(now: Date, timeZone: string): string {
  return dtf({
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone,
  }).format(now);
}

export type WeatherIcon =
  | 'sun'
  | 'cloud-sun'
  | 'cloud'
  | 'cloud-fog'
  | 'cloud-drizzle'
  | 'cloud-rain'
  | 'cloud-snow'
  | 'cloud-lightning';

/** Lucide icon for an Open-Meteo WMO weather code. */
export function weatherIcon(code: number): WeatherIcon {
  if (code === 0) return 'sun';
  if (code <= 2) return 'cloud-sun';
  if (code === 3) return 'cloud';
  if (code === 45 || code === 48) return 'cloud-fog';
  if (code >= 51 && code <= 57) return 'cloud-drizzle';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'cloud-snow';
  if (code >= 95) return 'cloud-lightning';
  if (code >= 61) return 'cloud-rain';
  return 'cloud';
}

/** Badge text ("18 min", "2 h") when the oldest sync is over 15 min old, else null. The
 *  badge shows it after a refresh icon; "Updated … ago" is screen-reader text. Shortened in
 *  T-25 so five tabs fit: "18 min ago" overflows the gutter beside a 12:58 clock and Lock. */
export function lagText(oldestSyncMs: number | null, nowMs: number): string | null {
  if (oldestSyncMs === null) return null;
  const min = Math.floor((nowMs - oldestSyncMs) / 60_000);
  if (min <= 15) return null;
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h`;
}

/** The 6-character code an adult types on the phone to pair this board (architecture §4). */
export function pairingCode(uid: string): string {
  return uid.slice(0, 6).toUpperCase();
}

/** True when home time is inside the sleep window [start, end), which may wrap midnight. */
export function inSleepWindow(
  nowMs: number,
  tz: string,
  window: { start: string; end: string },
): boolean {
  const hm = dtf({
    timeZone: tz,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(nowMs); // "21:45"
  const { start, end } = window;
  if (start === end) return false; // empty window: never dim
  return start < end ? hm >= start && hm < end : hm >= start || hm < end;
}
