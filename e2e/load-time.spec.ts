// T-44: time to first content on a relaunch (warm storage, cold page), board and phone.
// Numbers go to the test log; docs/test-results.md records them. The only assertion is that
// content shows, so a slow CI box can't fail the suite.
import { expect, test, type Page } from '@playwright/test';
import { openPairedBoard, seedEmulator, signIn } from './support.ts';

const RUNS = 5;
const RTT_MS = 300; // a slow home Wi-Fi round trip, applied to every request after warm-up

/** Records performance.now() the first time the page's text matches `pattern`. */
async function markFirstContent(page: Page, pattern: RegExp): Promise<void> {
  await page.addInitScript((source) => {
    const re = new RegExp(source);
    const check = (): void => {
      if (!re.test(document.body?.textContent ?? '')) return;
      (window as unknown as { ttfc: number }).ttfc = performance.now();
      observer.disconnect();
    };
    const observer = new MutationObserver(check);
    observer.observe(document, { childList: true, subtree: true, characterData: true });
  }, pattern.source);
}

async function measure(page: Page, pattern: RegExp, label: string): Promise<void> {
  await markFirstContent(page, pattern);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Network.enable');
  for (const rtt of [0, RTT_MS]) {
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: rtt,
      downloadThroughput: -1,
      uploadThroughput: -1,
    });
    const times: number[] = [];
    for (let i = 0; i < RUNS; i++) {
      await page.reload();
      await expect(page.locator('body')).toHaveText(pattern);
      times.push(await page.evaluate(() => (window as unknown as { ttfc: number }).ttfc));
    }
    times.sort((a, b) => a - b);
    const median = Math.round(times[Math.floor(RUNS / 2)] ?? 0);
    console.log(`[T-44] ${test.info().project.name} ${label} rtt=${rtt}ms median=${median}ms`);
  }
}

test.beforeEach(() => seedEmulator());

test.describe('board', () => {
  test.use({ viewport: { width: 1440, height: 2560 } });
  test('time to first content on Home', async ({ page }) => {
    await openPairedBoard(page);
    await expect(page.getByText('Soccer game')).toBeVisible();
    await measure(page, /Soccer game/, 'board');
  });
});

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test('time to first content on Today', async ({ page }) => {
    await page.goto('/');
    await signIn(page, 'alex@example.com');
    await expect(page.getByRole('region', { name: 'Grocery' }).getByRole('link')).toHaveText(
      /\d+ items?/,
    );
    await measure(page, /[1-9]\d* items?/, 'phone');
  });
});
