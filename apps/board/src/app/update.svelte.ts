// Update check: polls Remote Config `releases` (see docs/runbook.md "Releasing") and exposes
// the releases this device hasn't loaded yet. Update reloads: Hosting serves index.html with
// no-cache, so a reload picks up the new build.
import type { Release } from '@daylight/shared';
import { app } from './firebase';
import { parseReleases, pendingReleases } from './update-logic';

const SKIPPED = 'daylight.update.skipped';
/** Demo/e2e stand-in for Remote Config, which has no emulator. Read only on demo-* projects. */
const DEMO_RELEASES = 'daylight.update.releases';
const POLL_MS = 60 * 60 * 1000;
const demo = !!app.options.projectId?.startsWith('demo-');

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null; // private mode: no skip memory, the sheet just comes back
  }
}

const state = $state({ releases: [] as Release[], skipped: read(SKIPPED) });

async function fetchReleases(): Promise<string> {
  if (demo) return read(DEMO_RELEASES) ?? '[]';
  // Loaded on first use so the Remote Config SDK stays out of the boot chunks.
  const { fetchAndActivate, getRemoteConfig, getValue } = await import('firebase/remote-config');
  const rc = getRemoteConfig(app);
  rc.settings.minimumFetchIntervalMillis = POLL_MS;
  rc.defaultConfig = { releases: '[]' };
  await fetchAndActivate(rc);
  return getValue(rc, 'releases').asString();
}

async function check(): Promise<void> {
  try {
    state.releases = parseReleases(await fetchReleases());
  } catch {
    // Offline or RC unreachable: keep what we had; the next poll tries again.
  }
}

void check();
setInterval(() => void check(), POLL_MS);

export const update = {
  /** This build's version. */
  current: __APP_VERSION__,
  /** Every published release, newest first (empty until the first check lands). */
  get releases(): Release[] {
    return state.releases;
  },
  /** Releases newer than this build, newest first; empty when up to date or skipped. */
  get pending(): Release[] {
    return pendingReleases(state.releases, __APP_VERSION__, state.skipped);
  },
};

/** Hide the sheet until a version newer than the current latest ships. */
export function skipUpdate(): void {
  const latest = state.releases[0]?.version;
  if (!latest) return;
  state.skipped = latest;
  try {
    localStorage.setItem(SKIPPED, latest);
  } catch {
    // nothing to keep it in; the sheet returns on the next load
  }
}

export function applyUpdate(): void {
  location.reload();
}
