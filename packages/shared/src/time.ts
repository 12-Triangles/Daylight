/** Default time zone for every date unless a calendar says otherwise. */
export const HOME_TIME_ZONE = 'America/Chicago';

// Building an Intl.DateTimeFormat is the slow part (~1 ms each on the panel), so one per zone.
const formats = new Map<string, Intl.DateTimeFormat>();
function formatFor(tz: string): Intl.DateTimeFormat {
  let f = formats.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    });
    formats.set(tz, f);
  }
  return f;
}

// Offset (ms) of `tz` from UTC at instant `at`, via Intl (works in Node and Chrome 111).
function offsetMs(at: number, tz: string): number {
  const parts = formatFor(tz).formatToParts(new Date(at));
  const n = (type: string): number => Number(parts.find((p) => p.type === type)?.value);
  const wall = Date.UTC(n('year'), n('month') - 1, n('day'), n('hour'), n('minute'), n('second'));
  return wall - Math.floor(at / 1000) * 1000;
}

/**
 * Instant for a wall-clock time without offset (`2026-11-14T09:00[:00]`) in `tz`.
 * Two passes settle the offset across DST changes; a time inside the spring-forward
 * gap resolves to the later offset.
 */
export function zonedToUtc(local: string, tz: string = HOME_TIME_ZONE): Date {
  const wall = Date.parse(`${local}Z`);
  if (Number.isNaN(wall)) throw new Error(`Not a local datetime: ${local}`);
  const first = wall - offsetMs(wall, tz);
  const second = wall - offsetMs(first, tz);
  return new Date(second);
}

/** Datetime with or without offset (no offset = `tz`) → UTC ISO without milliseconds. */
export function toUtcIso(datetime: string, tz: string = HOME_TIME_ZONE): string {
  const hasOffset = /(Z|[+-]\d{2}:?\d{2})$/i.test(datetime);
  const d = hasOffset ? new Date(datetime) : zonedToUtc(datetime, tz);
  if (Number.isNaN(d.getTime())) throw new Error(`Not a datetime: ${datetime}`);
  return d.toISOString().replace(/\.\d{3}Z$/, 'Z');
}
