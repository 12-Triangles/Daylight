// Board shell (T-20) at the panel's portrait 1440×2560, against the emulators.
import { expect, test, type Page } from '@playwright/test';
import { Timestamp } from 'firebase-admin/firestore';
import { db, expectGates, openPairedBoard, seedEmulator } from './support.ts';

test.use({ viewport: { width: 1440, height: 2560 } });
test.beforeEach(() => seedEmulator()); // resets settings/board and weather between tests

async function enterPin(page: Page, pin: string): Promise<void> {
  for (const d of pin) await page.getByRole('button', { name: d, exact: true }).click();
}

test('unpaired board shows its pairing code and passes the gates @ui', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.pair-code')).toHaveText(/^Pairing code: [A-Z0-9]{6}$/);
  await expect(page.getByRole('navigation')).toHaveCount(0);
  await expectGates(page, 'board');
});

test('a paired board stays paired after a reload', async ({ page }) => {
  await openPairedBoard(page);
  await page.reload();
  await expect(page.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('heading', { name: 'Pair this board' })).toHaveCount(0);
});

test('paired board shows tabs, weather and clock, and passes the gates @ui', async ({ page }) => {
  await openPairedBoard(page);
  const bar = page.getByRole('banner');
  await expect(bar.getByText('48°')).toBeVisible();
  await expect(bar.locator('.clock-time')).toHaveText(/^\d{1,2}:\d{2}$/);
  await expect(bar.locator('.clock-date')).toHaveText(/^[A-Z][a-z]{2}, [A-Z][a-z]{2} \d{1,2}$/);
  await expect(bar.getByRole('button', { name: 'Adult menu' })).toBeVisible();
  await expectGates(page, 'board');

  await page.getByRole('link', { name: 'Calendar' }).click();
  await expect(page.getByRole('link', { name: 'Calendar' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expect(page.getByRole('group', { name: 'View' })).toBeVisible();
  await page.getByRole('link', { name: 'Chores' }).click();
  await expect(page.getByRole('link', { name: 'Chores' })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('heading', { name: 'This week' })).toBeVisible();
  await page.getByRole('link', { name: 'Lists' }).click();
  await expect(page.getByRole('link', { name: 'Lists' })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('heading', { name: 'Grocery', level: 1 })).toBeVisible();
  await page.getByRole('link', { name: 'Home' }).click();
  await expect(page.getByRole('region', { name: 'This week' })).toBeVisible();
});

test.describe('on the real panel (1080×1920 at density 200)', () => {
  test.use({ viewport: { width: 864, height: 1536 } });
  test('the 1440 layout scales to fit the viewport', async ({ page }) => {
    await openPairedBoard(page);
    const box = await page.locator('.board').boundingBox();
    expect([box?.x, box?.y, Math.round(box?.width ?? 0), Math.round(box?.height ?? 0)]).toEqual([
      0, 0, 864, 1536,
    ]);
    // Home's second row was pushed off-screen before the fit.
    await expect(page.getByRole('heading', { name: 'Grocery' })).toBeInViewport({ ratio: 0.99 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(864);
  });
});

test('lag badge appears only when sync is over 15 min old', async ({ page }) => {
  await db.doc('syncStatus/sheets').set({ lastSuccessAt: Timestamp.now(), state: 'ok' });
  await openPairedBoard(page);
  await expect(page.locator('.lag')).toHaveCount(0);
  await db
    .doc('syncStatus/sheets')
    .set({ lastSuccessAt: Timestamp.fromMillis(Date.now() - 18 * 60_000), state: 'lagging' });
  // Shows "18 min"; "Updated … ago" is screen-reader text around it.
  await expect(page.locator('.lag')).toHaveText('Updated 18 min ago');
  await expectGates(page, 'board');
  // Worst case for top-bar headroom: lag badge plus the unlocked Lock pill stay inside the gutter.
  await page.getByRole('button', { name: 'Adult menu' }).click();
  for (const d of '2468') await page.getByRole('button', { name: d, exact: true }).click();
  await expect(page.getByRole('button', { name: 'Adult mode on. Lock' })).toBeVisible();
  // Widest real clock text; measured before Svelte's next 1s tick redraws it.
  const right = await page.locator('.topbar-right').evaluate((el) => {
    const clock = el.querySelector('.clock-time');
    if (clock) clock.textContent = '12:58';
    return el.getBoundingClientRect().right;
  });
  expect(right).toBeLessThanOrEqual(1440 - 28);
  await db.doc('syncStatus/sheets').delete();
});

test('PIN sheet: wrong PIN, then the adult menu and Lock @ui', async ({ page }) => {
  await openPairedBoard(page);
  await page.getByRole('button', { name: 'Adult menu' }).click();
  const sheet = page.getByRole('dialog', { name: 'Enter PIN' });
  await expect(sheet).toBeVisible();
  await expect(page.locator('header[inert], main[inert]')).toHaveCount(2); // board is inert under the sheet

  await enterPin(page, '1111');
  await expect(sheet.getByRole('alert')).toHaveText('Wrong PIN. Try again.');
  await expectGates(page, 'board');

  await enterPin(page, '2468'); // demo PIN (functions/.secret.local)
  await expect(sheet).toHaveCount(0);
  await expect(page).toHaveURL(/\/adult\/review$/);
  await expect(page.getByRole('button', { name: 'Review' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByText(/^Locks in (9|10) min$/)).toBeVisible();
  await expectGates(page, 'board');

  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();

  await page.getByRole('button', { name: 'Adult mode on. Lock' }).click();
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByRole('button', { name: 'Adult menu' })).toBeVisible();
  await page.goto('/adult/review');
  await expect(page).toHaveURL(/\/home$/); // guarded once locked
});

test('Cancel and Escape close the PIN sheet', async ({ page }) => {
  await openPairedBoard(page);
  await page.getByRole('button', { name: 'Adult menu' }).click();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Adult menu' })).toBeFocused();
  await page.getByRole('button', { name: 'Adult menu' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('idle return: back to Home and locked after idleReturnSeconds', async ({ page }) => {
  await db.doc('settings/board').update({ idleReturnSeconds: 5 });
  await openPairedBoard(page);
  await page.getByRole('button', { name: 'Adult menu' }).click();
  await enterPin(page, '2468');
  await expect(page).toHaveURL(/\/adult\/review$/);
  await expect(page).toHaveURL(/\/home$/, { timeout: 10_000 });
  await expect(page.getByRole('button', { name: 'Adult menu' })).toBeVisible();

  await page.getByRole('link', { name: 'Calendar' }).click();
  await page.getByRole('button', { name: 'Adult menu' }).click();
  await expect(page).toHaveURL(/\/home$/, { timeout: 10_000 });
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('offline: a reload with Firestore unreachable still shows the cached board', async ({
  page,
}) => {
  await openPairedBoard(page);
  await expect(page.getByText('48°')).toBeVisible();
  await page.route(/:8080\//, (route) => route.abort());
  await page.reload();
  await expect(page.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByText('48°')).toBeVisible();
});
