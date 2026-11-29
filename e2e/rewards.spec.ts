// Rewards inside Chores (T-26) at 1440×2560 against the emulators and the seed: Mia has 42
// stars, Leo 27; the catalog has shared rewards plus one only for each kid.
import { expect, test, type Page } from '@playwright/test';
import { db, expectGates, openPairedBoard, seedEmulator } from './support.ts';

test.use({ viewport: { width: 1440, height: 2560 } });

test.beforeEach(async () => {
  await seedEmulator();
  await db.recursiveDelete(db.collection('rewardRedemptions'));
});

const kid = (page: Page, name: string) => page.getByRole('region', { name });
const redemptions = async () =>
  (await db.collection('rewardRedemptions').get()).docs.map((d) => d.data());

async function openRewards(page: Page, name: string): Promise<void> {
  await openPairedBoard(page);
  await page.getByRole('link', { name: 'Chores' }).click();
  await kid(page, name).getByRole('button', { name: 'Rewards' }).click();
}

test('each kid sees their own catalog with what they can afford @ui', async ({ page }) => {
  await openRewards(page, 'Mia');
  const mia = kid(page, 'Mia');
  await expect(mia.getByRole('button', { name: 'Rewards' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(mia.getByText('Sleepover with a friend')).toBeVisible();
  await expect(mia.getByText('New Lego set')).toHaveCount(0); // Leo's only
  await expect(mia.getByText('8 more stars', { exact: true })).toBeVisible(); // 50 − 42
  await expect(mia.getByRole('button', { name: /^Redeem / })).toHaveCount(3);
  // Leo's column still shows chores.
  await expect(kid(page, 'Leo').getByText('New Lego set')).toHaveCount(0);
  await expectGates(page, 'board');
});

test('Redeem asks for the PIN, files the redemption and takes the stars off at once', async ({
  page,
}) => {
  await openRewards(page, 'Mia');
  const mia = kid(page, 'Mia');
  await mia.getByRole('button', { name: 'Redeem Ice cream trip for 30 stars' }).click();
  for (const d of '2468') await page.getByRole('button', { name: d, exact: true }).click();

  await expect(mia.locator('.summary')).toHaveText('Redeemed Ice cream trip');
  await expect(mia.getByRole('status')).toHaveText('Redeemed Ice cream trip');
  await expect(mia.locator('.stars')).toHaveText('12 stars');
  await expect(mia.getByText('8 more stars', { exact: true })).toBeVisible(); // Pick Friday movie, 20 − 12
  await expect.poll(redemptions).toHaveLength(1);
  expect((await redemptions())[0]).toMatchObject({
    memberId: 'mem_mia',
    rewardId: 'rwd_icecream',
    starCost: 30,
    by: 'board',
  });
  // The balance stays lowered on the Chores side too, until the sync recomputes it.
  await mia.getByRole('button', { name: 'Rewards' }).click();
  await expect(mia.locator('.stars')).toHaveText('12 stars');
});

test('a locked board can browse rewards without the PIN', async ({ page }) => {
  await openRewards(page, 'Leo');
  await expect(kid(page, 'Leo').getByText('New Lego set')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});
