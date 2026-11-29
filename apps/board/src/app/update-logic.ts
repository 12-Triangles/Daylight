// Update check (Remote Config `releases`): which releases a device hasn't installed yet.
import { releases as releasesSchema, type Release } from '@daylight/shared';

/** Numeric dotted compare: <0, 0 or >0. Missing parts count as 0 ("1.2" == "1.2.0"). */
export function compareVersions(a: string, b: string): number {
  const x = a.split('.').map(Number);
  const y = b.split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d) return d;
  }
  return 0;
}

/** The RC JSON string, newest first. Anything malformed means no update (never a broken board). */
export function parseReleases(json: string): Release[] {
  try {
    const parsed = releasesSchema.safeParse(JSON.parse(json));
    return parsed.success
      ? [...parsed.data].sort((a, b) => compareVersions(b.version, a.version))
      : [];
  } catch {
    return [];
  }
}

/** Releases newer than the running build, newest first, unless the newest one was skipped. */
export function pendingReleases(
  releases: Release[],
  current: string,
  skipped: string | null,
): Release[] {
  const latest = releases[0];
  if (!latest || compareVersions(latest.version, current) <= 0) return [];
  if (skipped && compareVersions(latest.version, skipped) <= 0) return [];
  return releases.filter((r) => compareVersions(r.version, current) > 0);
}
