// Night dim (T-28a): the board dims in the sleep window; a tap wakes it until idle.
import { expect, test } from '@playwright/test';
import { db, expectGates, openPairedBoard, seedEmulator } from './support.ts';

test.use({ viewport: { width: 1440, height: 2560 } });

/** "HH:MM" in Chicago, `offsetMin` from now (wraps around midnight). */
function homeTime(offsetMin: number): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Chicago',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(Date.now() + offsetMin * 60_000);
}

test.beforeEach(async () => {
  await seedEmulator();
});

test('dims in the sleep window; a tap wakes it without pressing anything; idle re-dims @ui', async ({
  page,
}) => {
  await openPairedBoard(page);
  const dim = page.locator('.night-dim');
  await expect(dim).toHaveCount(0); // seed helper empties the window

  await db
    .doc('settings/board')
    .update({ sleepWindow: { start: homeTime(-60), end: homeTime(60) }, idleReturnSeconds: 4 });
  await expect(dim).toBeVisible();
  await expectGates(page, 'board');

  // Tap where the Calendar tab is: it wakes the board, and the tap doesn't navigate.
  const tab = await page.getByRole('link', { name: 'Calendar' }).boundingBox();
  if (!tab) throw new Error('Calendar tab not laid out');
  await page.mouse.click(tab.x + tab.width / 2, tab.y + tab.height / 2);
  await expect(dim).toHaveCount(0);
  await expect(page).toHaveURL(/\/home$/);

  // Awake boards work normally until the idle return puts them back to sleep.
  await page.getByRole('link', { name: 'Calendar' }).click();
  await expect(page).toHaveURL(/\/calendar$/);
  await expect(dim).toBeVisible({ timeout: 10_000 });
  await expect(page).toHaveURL(/\/home$/);
});

test('outside the sleep window the board stays bright', async ({ page }) => {
  await db
    .doc('settings/board')
    .update({ sleepWindow: { start: homeTime(60), end: homeTime(120) } });
  await openPairedBoard(page);
  await expect(page.getByRole('link', { name: 'Home' })).toBeVisible();
  await page.waitForTimeout(1500); // a settings snapshot and a clock tick
  await expect(page.locator('.night-dim')).toHaveCount(0);
});

test('the window starting mid-use waits for the idle return', async ({ page }) => {
  await db.doc('settings/board').update({ idleReturnSeconds: 4 });
  await openPairedBoard(page);
  await page.getByRole('link', { name: 'Calendar' }).click(); // someone is using it
  await db
    .doc('settings/board')
    .update({ sleepWindow: { start: homeTime(-60), end: homeTime(60) } });
  await page.waitForTimeout(1500);
  await expect(page.locator('.night-dim')).toHaveCount(0);
  await expect(page.locator('.night-dim')).toBeVisible({ timeout: 10_000 }); // after idle
});

// --- T-31b: night theme -------------------------------------------------------------------

/** Into the sleep window, then a tap to wake: the board is awake and in the night theme. */
async function wakeAtNight(page: import('@playwright/test').Page): Promise<void> {
  await db
    .doc('settings/board')
    .update({ sleepWindow: { start: homeTime(-60), end: homeTime(60) } });
  await expect(page.locator('.night-dim')).toBeVisible();
  await page.locator('.night-dim').click();
  await expect(page.locator('.night-dim')).toHaveCount(0);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'night');
}

test('woken in the sleep window, every screen is night themed and passes the gates @ui', async ({
  page,
}) => {
  await openPairedBoard(page);
  await expect(page.locator('html')).not.toHaveAttribute('data-theme', 'night');
  await wakeAtNight(page);
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(bg).toBe('rgb(18, 20, 23)'); // night ground
  for (const tab of ['Home', 'Calendar', 'Chores', 'Lists', 'Meals']) {
    await page.getByRole('link', { name: tab, exact: true }).click();
    await page.waitForTimeout(500); // data in
    await expectGates(page, 'board');
  }
  // Leaving the window turns the day theme back on.
  await db
    .doc('settings/board')
    .update({ sleepWindow: { start: homeTime(60), end: homeTime(120) } });
  await expect(page.locator('html')).not.toHaveAttribute('data-theme', 'night');
});
