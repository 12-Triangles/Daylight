// Update sheet: a newer build listed in Remote Config `releases`. The emulators have no RC, so
// on demo-* projects update.svelte.ts reads the same JSON from localStorage instead.
import { expect, test, type Page } from '@playwright/test';
import { expectGates, openPairedBoard, seedEmulator, signIn } from './support.ts';

test.beforeEach(() => seedEmulator());

const rel = (version: string, note: string) => ({ version, notes: [note] });

/** Publish `releases` (newest first) and reload, as a board picks it up on its next check. */
async function publish(page: Page, releases: ReturnType<typeof rel>[]): Promise<void> {
  await page.evaluate(
    (json) => localStorage.setItem('daylight.update.releases', json),
    JSON.stringify(releases),
  );
  await page.reload();
}

const sheet = (page: Page) => page.getByRole('dialog', { name: 'Update available' });

test.describe('board', () => {
  test.use({ viewport: { width: 1440, height: 2560 } });

  test('lists new releases; Skip hides it until the next one, which carries the skipped notes @ui', async ({
    page,
  }) => {
    await openPairedBoard(page);
    await expect(sheet(page)).toHaveCount(0); // nothing published

    await publish(page, [rel('1.2.0', 'Chores on Home'), rel('1.1.0', 'Reduce motion')]);
    await expect(sheet(page).getByRole('heading', { level: 2 })).toHaveText([
      'Version 1.2.0',
      'Version 1.1.0',
    ]);
    await expectGates(page, 'board');
    await sheet(page).getByRole('button', { name: 'Skip' }).click();
    await expect(sheet(page)).toHaveCount(0);

    await page.reload(); // still skipped
    await expect(page.getByRole('link', { name: 'Home' })).toBeVisible();
    await expect(sheet(page)).toHaveCount(0);

    await publish(page, [
      rel('1.3.0', 'Update sheet'),
      rel('1.2.0', 'Chores on Home'),
      rel('1.1.0', 'Reduce motion'),
    ]);
    await expect(sheet(page)).toContainText('Update sheet');
    await expect(sheet(page)).toContainText('Chores on Home'); // the skipped notes come along
    await expect(sheet(page)).toContainText('Reduce motion');

    // Update reloads the page (Hosting serves the new build with no-cache).
    await page.evaluate(() => ((window as { stale?: boolean }).stale = true));
    await sheet(page).getByRole('button', { name: 'Update' }).click();
    await expect
      .poll(() => page.evaluate(() => (window as { stale?: boolean }).stale ?? false))
      .toBe(false);
  });
});

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('a long changelog fits the phone and scrolls @ui', async ({ page }) => {
    await page.goto('/');
    await signIn(page, 'alex@example.com');
    await expect(page.getByRole('navigation', { name: 'Screens' })).toBeVisible();
    const notes = Array.from({ length: 12 }, (_, i) => `Change number ${i + 1} to the board`);
    await publish(page, [{ version: '1.2.0', notes }, rel('1.1.0', 'Reduce motion')]);
    await expect(sheet(page)).toBeVisible();
    await expect(sheet(page).getByRole('button', { name: 'Update' })).toBeInViewport();
    await expectGates(page, 'phone');
    await sheet(page).getByRole('button', { name: 'Skip' }).click();
    await expect(sheet(page)).toHaveCount(0);
  });
});

test.describe('release notes', () => {
  test('board: the adult menu lists every release and marks this build', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 2560 });
    await openPairedBoard(page);
    await publish(page, [rel('99.0.0', 'Future thing'), rel('0.0.1', 'First board')]);
    await sheet(page).getByRole('button', { name: 'Skip' }).click();
    await page.getByRole('button', { name: 'Adult menu' }).click();
    for (const d of '2468') await page.getByRole('button', { name: d, exact: true }).click();
    await page.getByRole('button', { name: 'Release notes' }).click();
    await expect(page).toHaveURL(/\/adult\/releases$/);
    const card = page.getByRole('region', { name: 'Release notes' });
    await expect(card.getByRole('heading', { level: 2 })).toHaveText([
      'Version 99.0.0',
      'Version 0.0.1',
    ]);
    await expect(card).toContainText('First board');
    await expect(card).toContainText(/This board runs version \d/);
    await expectGates(page, 'board');
  });

  test('phone: Settings links to the release notes', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await signIn(page, 'alex@example.com');
    await publish(page, [rel('0.0.1', 'First board')]);
    await page.goto('/adult/settings');
    await page.getByRole('link', { name: 'Release notes' }).click();
    await expect(page).toHaveURL(/\/adult\/releases$/);
    await expect(page.getByRole('heading', { name: 'Release notes', level: 1 })).toBeVisible();
    await expect(page.getByText('First board')).toBeVisible();
    await expectGates(page, 'phone');
  });
});
