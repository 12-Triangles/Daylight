// T-52: Add to Home Screen on the phone (390×844). Chrome's `beforeinstallprompt` is faked, since
// headless Chromium never offers an install; iOS and standalone are faked through `navigator`.
import { expect, test, type Page } from '@playwright/test';
import { expectGates, seedEmulator, signIn } from './support.ts';

test.use({ viewport: { width: 390, height: 844 } });
test.beforeEach(() => seedEmulator());

async function openPhone(page: Page): Promise<void> {
  await page.goto('/');
  await signIn(page, 'alex@example.com');
  await expect(page.getByRole('navigation', { name: 'Screens' })).toBeVisible();
}

/** Fires a fake install event whose prompt() records the call and resolves as accepted. */
async function offerInstall(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as Window & { prompted?: number };
    const e = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt: async () => void (w.prompted = (w.prompted ?? 0) + 1),
      userChoice: Promise.resolve({ outcome: 'accepted' }),
    });
    dispatchEvent(e);
  });
}

const banner = (page: Page) => page.getByRole('region', { name: 'Add to Home Screen' });

test('Android: the banner installs through Chrome’s prompt, then hides @ui', async ({ page }) => {
  await openPhone(page);
  await expect(banner(page)).toHaveCount(0); // nothing until Chrome offers
  await offerInstall(page);
  await expect(banner(page)).toBeVisible();
  await expectGates(page, 'phone');
  await banner(page).getByRole('button', { name: 'Install' }).click();
  await expect.poll(() => page.evaluate(() => (window as { prompted?: number }).prompted)).toBe(1);
  await expect(banner(page)).toHaveCount(0); // accepted: installed
});

test('Android: a dismissed banner stays gone, the Settings row stays @ui', async ({ page }) => {
  await openPhone(page);
  await offerInstall(page);
  await banner(page).getByRole('button', { name: 'Dismiss' }).click();
  await expect(banner(page)).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('navigation', { name: 'Screens' })).toBeVisible();
  await offerInstall(page);
  await page.getByRole('banner').getByRole('link', { name: 'Settings' }).click();
  await expect(page.getByRole('heading', { name: 'This phone' })).toBeVisible();
  await page.getByRole('button', { name: 'Install' }).click();
  await expect.poll(() => page.evaluate(() => (window as { prompted?: number }).prompted)).toBe(1);
  await expect(page.getByRole('heading', { name: 'This phone' })).toHaveCount(0);
  await page
    .getByRole('navigation', { name: 'Screens' })
    .getByRole('link', { name: 'Today' })
    .click();
  await expect(banner(page)).toHaveCount(0);
});

test('iOS Safari: the Share steps, on Today and in Settings @ui', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'userAgent', {
      get: () => 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1',
    });
    Object.defineProperty(Navigator.prototype, 'standalone', { get: () => false });
  });
  await openPhone(page);
  await expect(banner(page)).toContainText('Add to Home Screen, and open Daylight');
  await expect(banner(page).getByRole('button', { name: 'Install' })).toHaveCount(0);
  await expectGates(page, 'phone');
  await page.getByRole('banner').getByRole('link', { name: 'Settings' }).click();
  await expect(page.getByText('in Safari, then Add to Home Screen.')).toBeVisible();
  await expectGates(page, 'phone');
});

test('running from the Home Screen shows neither', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'standalone', { get: () => true });
  });
  await openPhone(page);
  await offerInstall(page);
  await expect(page.getByRole('region', { name: 'Today' })).toBeVisible();
  await expect(banner(page)).toHaveCount(0);
  await expect(page.locator('.p-banner-slot')).toBeHidden(); // no empty gap above Today
  await page.getByRole('banner').getByRole('link', { name: 'Settings' }).click();
  await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'This phone' })).toHaveCount(0);
});

test('the board never shows it', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 2560 });
  await page.goto('/');
  await offerInstall(page);
  await expect(page.getByText('Add to Home Screen')).toHaveCount(0);
});
