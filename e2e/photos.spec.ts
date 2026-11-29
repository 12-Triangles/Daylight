// T-55: screensaver photos from phone Settings, on the emulators. The upload goes to the Storage
// emulator and addPhoto runs in the Functions emulator, which has no TinyPNG key and stores the
// file as it is (photos.ts shortcut), so nothing here reaches the network.
import { expect, test, type Page } from '@playwright/test';
import { db, expectGates, seedEmulator, signIn } from './support.ts';

test.use({ viewport: { width: 390, height: 844 } });
test.beforeEach(async () => {
  await seedEmulator();
  await db.doc('photos/list').set({ photos: [] });
});

async function openSettings(page: Page) {
  await page.goto('/');
  await signIn(page, 'alex@example.com');
  await page.getByRole('banner').getByRole('link', { name: 'Settings' }).click();
  const card = page.getByRole('region', { name: 'Screensaver photos' });
  await expect(card).toBeVisible();
  return card;
}

test('an adult adds a photo from the phone and deletes it @ui', async ({ page }) => {
  const card = await openSettings(page);
  await expect(card.getByText('0 of 200')).toBeVisible();
  await expectGates(page, 'phone');

  // A real JPEG: a screenshot of the page itself.
  const buffer = await page.screenshot({
    type: 'jpeg',
    clip: { x: 0, y: 0, width: 120, height: 90 },
  });
  await card
    .locator('input[type=file]')
    .setInputFiles({ name: 'a.jpg', mimeType: 'image/jpeg', buffer });
  await expect(card.getByRole('status')).toHaveText('Added 1 photo.', { timeout: 20_000 });
  await expect(card.getByText('1 of 200')).toBeVisible();
  await expect(card.locator('li img')).toHaveCount(1);
  const [photo] = (await db.doc('photos/list').get()).get('photos') as {
    id: string;
    url: string;
  }[];
  expect(photo?.url).toContain('token=');
  // The board can load what the list points at.
  expect((await page.request.get(photo?.url ?? '')).ok()).toBe(true);
  await expectGates(page, 'phone');

  // Two taps: the first arms the disc (no confirm dialog, DESIGN.md), the second deletes.
  await card.getByRole('button', { name: 'Delete photo' }).click();
  await expect(card.locator('li')).toHaveCount(1);
  await card.getByRole('button', { name: 'Tap again to delete' }).click();
  await expect(card.getByRole('status')).toHaveText('Deleted.');
  await expect(card.locator('li')).toHaveCount(0);
  await expect.poll(async () => (await db.doc('photos/list').get()).get('photos')).toEqual([]);
});

test('a full screensaver turns Add photos off', async ({ page }) => {
  const full = Array.from({ length: 200 }, (_, i) => ({
    id: `p${i}`,
    url: `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="4" height="3"/>')}`,
  }));
  await db.doc('photos/list').set({ photos: full });
  const card = await openSettings(page);
  await expect(card.getByText('200 of 200')).toBeVisible();
  await expect(card.getByRole('button', { name: 'Add photos' })).toBeDisabled();
});
