import { defineConfig, devices } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { existsSync, openSync, readFileSync, rmSync, writeSync, closeSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename } from 'node:path';

// One e2e run per machine. Every worktree uses the same ports (preview 4310, the emulators) and
// reuseExistingServer is on locally, so two runs at once share one build and one seed and fail
// at random. The main process takes /tmp/daylight-e2e.lock ("<worktree>\n<pid>") before the
// web servers start; workers re-load this file, so they skip it. A lock whose pid is gone is
// stale and taken over; one with no pid (written by hand) holds until it's deleted.
const LOCK = '/tmp/daylight-e2e.lock';
function takeE2eLock(): void {
  const me = basename(process.cwd());
  for (let tries = 0; tries < 2; tries++) {
    try {
      const fd = openSync(LOCK, 'wx'); // atomic: fails if another run holds it
      writeSync(fd, `${me}\n${process.pid}\n`);
      closeSync(fd);
      releaseOnExit();
      return;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
    }
    const [owner = '', pid] = readFileSync(LOCK, 'utf8').trim().split('\n');
    if (owner && me.startsWith(owner) && !pid) return; // this worktree's own hand-written lock
    const alive = pid ? isAlive(Number(pid)) : true;
    if (alive) {
      throw new Error(
        `Another e2e run holds ${LOCK} (${owner}${pid ? `, pid ${pid}` : ''}). Wait for it to finish; delete the file only if that run is gone.`,
      );
    }
    rmSync(LOCK, { force: true }); // stale: its run died without cleaning up
  }
  throw new Error(`Couldn't take ${LOCK}; try again.`);
}
function releaseLock(): void {
  try {
    if (readFileSync(LOCK, 'utf8').split('\n')[1] === String(process.pid)) rmSync(LOCK);
  } catch {
    // already gone
  }
}
// Node fires 'exit' only for process.exit and a natural end, and Playwright exits that way after
// a Ctrl-C it handles. A signal nobody handles kills the process with no 'exit' (SIGTERM, which
// stopping a background task sends; SIGHUP when a terminal closes; SIGINT in the moments
// Playwright has no handler), so release, then re-raise with the default action.
// SIGKILL can't be caught: the stale-pid takeover above covers it.
function releaseOnExit(): void {
  process.on('exit', releaseLock);
  for (const signal of ['SIGTERM', 'SIGHUP'] as const) {
    process.once(signal, () => {
      releaseLock();
      process.kill(process.pid, signal);
    });
  }
  const onInt = (): void => {
    // Playwright's own handler exits through process.exit ('exit' releases). Re-raising while
    // it listens would count as a second Ctrl-C, which force-kills, so only act when alone.
    if (process.listenerCount('SIGINT') > 1) return;
    releaseLock();
    process.off('SIGINT', onInt);
    process.kill(process.pid, 'SIGINT');
  };
  process.on('SIGINT', onInt);
}
function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM';
  }
}
if (!process.env['CI'] && process.env['TEST_WORKER_INDEX'] === undefined) takeE2eLock();

// Chromium 111 = the panel's frozen Android 10 WebView. scripts/get-chromium-111.sh
// caches it outside the repo; CHROMIUM_111_PATH overrides. Never drop this project.
function chromium111Path(): string {
  if (process.env['CHROMIUM_111_PATH']) return process.env['CHROMIUM_111_PATH'];
  try {
    // Prints the cached path without downloading when the build is already present.
    return execFileSync('bash', ['scripts/get-chromium-111.sh'], {
      env: { ...process.env, DAYLIGHT_OFFLINE: '1' },
      encoding: 'utf8',
    }).trim();
  } catch {
    return `${homedir()}/.cache/daylight/chromium-111 (missing: run scripts/get-chromium-111.sh)`;
  }
}

// The emulators need Java 21+. Use JAVA_HOME, else a JDK cached under ~/.cache/daylight/jdk-21.
function javaHome(): string | undefined {
  const cached = `${homedir()}/.cache/daylight/jdk-21/jdk-21.0.13+9/Contents/Home`;
  return process.env['JAVA_HOME'] ?? (existsSync(cached) ? cached : undefined);
}
const java = javaHome();

export default defineConfig({
  testDir: 'e2e',
  forbidOnly: !!process.env['CI'],
  workers: 1, // both projects share one emulator suite and its seed data
  reporter: process.env['CI'] ? 'github' : 'list',
  use: { baseURL: 'http://localhost:4310', trace: 'retain-on-failure' },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    {
      name: 'chromium-111',
      use: { ...devices['Desktop Chrome'], launchOptions: { executablePath: chromium111Path() } },
    },
  ],
  webServer: [
    {
      // Offline demo project only; nothing here can reach real GCP.
      command:
        'npm run build -w @daylight/shared -w functions && firebase emulators:start --only auth,firestore,functions,storage --project demo-daylight',
      url: 'http://127.0.0.1:5001/demo-daylight/us-central1/health',
      env: java ? { JAVA_HOME: java } : {},
      // SIGTERM lets firebase stop its Java emulators; a hard kill orphans them on the ports.
      gracefulShutdown: { signal: 'SIGTERM', timeout: 15_000 },
      reuseExistingServer: !process.env['CI'],
      timeout: 180_000,
    },
    {
      // The production build (Chrome 111 target), not the dev server: it is what the panel runs.
      command:
        'npm run build -w @daylight/shared -w @daylight/board && npm run preview -w @daylight/board -- --port 4310 --strictPort',
      url: 'http://localhost:4310',
      reuseExistingServer: !process.env['CI'],
      timeout: 120_000,
    },
    {
      // Only the pattern catalog uses development UI that is stripped from the production build.
      command: 'npm run start -w @daylight/board -- --port 4311 --strictPort',
      url: 'http://localhost:4311',
      reuseExistingServer: !process.env['CI'],
      timeout: 120_000,
    },
  ],
});
