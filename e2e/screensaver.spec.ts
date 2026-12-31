// Screensaver at 1440×2560 against the emulators. Photos (T-55): `photos/list` is
// Functions-only; here the admin SDK writes it with four inline SVG "photos" (no Storage, no
// network).
import { expect, test, type Page } from '@playwright/test';
import { db, openPairedBoard, seedEmulator } from './support.ts';

test.use({ viewport: { width: 1440, height: 2560 } });

const svg = (fill: string, w: number, h: number) =>
  `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="${fill}"/></svg>`,
  )}`;
// Two landscape photos share the first album page; the portrait ones show alone.
const PHOTOS = [
  { id: 'ph_a', url: svg('#7ccff2', 400, 300) },
  { id: 'ph_b', url: svg('#f5a3c2', 400, 300) },
  { id: 'ph_c', url: svg('#a6e39a', 300, 400) },
  { id: 'ph_d', url: svg('#c9b6ff', 300, 400) },
];
const url = (n: number) => PHOTOS[n]?.url ?? '';

test.beforeEach(async ({ page }) => {
  await seedEmulator();
  await db.doc('photos/list').set({ photos: PHOTOS });
  // No sleep window during the test, whatever the real time is.
  await db.doc('settings/board').update({
    sleepWindow: { start: '03:00', end: '03:01' },
  });
  await page.clock.install();
});

const saver = (page: Page) => page.locator('.saver');

/** The board, with its listeners connected, before the clock jumps. */
async function openBoard(page: Page): Promise<void> {
  await openPairedBoard(page);
  await expect(page.getByText('Swim').filter({ visible: true }).first()).toBeVisible();
}

test('album pages fade in after 10 idle minutes, turn, and a tap wakes without pressing', async ({
  page,
}) => {
  await openBoard(page);
  await page.clock.fastForward('09:00');
  await expect(saver(page)).toHaveCount(0);
  await page.clock.fastForward('01:05');
  await expect(saver(page)).toBeVisible();
  const shown = saver(page).locator('.saver-page.fade img');
  await expect(shown).toHaveCount(2);
  await expect(shown.nth(0)).toHaveAttribute('src', url(0));
  await expect(shown.nth(1)).toHaveAttribute('src', url(1));
  await expect(saver(page).locator('.saver-clock')).not.toBeEmpty();
  await expect(saver(page).locator('.rays.countdown')).toHaveCount(1);

  // The pair sits above the caption band, never under the clock, and keeps its shape.
  const band = await saver(page).locator('.saver-time').boundingBox();
  const lower = await shown.nth(1).boundingBox();
  if (!band || !lower) throw new Error('no band or photo');
  expect(lower.y + lower.height).toBeLessThanOrEqual(band.y);
  expect(lower.width / lower.height).toBeCloseTo(4 / 3, 1);

  await page.clock.fastForward('00:06');
  await expect(shown).toHaveCount(1);
  await expect(shown).toHaveAttribute('src', url(2));
  // The old page is let go once the fade is over.
  await page.clock.fastForward('00:02');
  await expect(saver(page).locator('.saver-page')).toHaveCount(1);

  // Tap where the Calendar tab sits: the screensaver eats the tap.
  const tab = await page.getByRole('link', { name: 'Calendar' }).boundingBox();
  if (!tab) throw new Error('no Calendar tab');
  await page.mouse.click(tab.x + tab.width / 2, tab.y + tab.height / 2);
  await expect(saver(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/home$/);

  // The next idle spell picks up after the last page, not at the newest photos again.
  await page.clock.fastForward('10:05');
  await expect(saver(page).locator('.saver-page.fade img')).toHaveAttribute('src', url(3));
});

test('touching the board keeps the photos away', async ({ page }) => {
  await openBoard(page);
  await page.clock.fastForward('08:00');
  await page.getByRole('link', { name: 'Chores' }).click();
  await page.clock.fastForward('08:00');
  await expect(saver(page)).toHaveCount(0);
});

test('off when set to 0 or when the list is empty', async ({ page }) => {
  await db.doc('settings/board').update({ screensaverMinutes: 0 });
  await openBoard(page);
  await page.clock.fastForward('30:00');
  await expect(saver(page)).toHaveCount(0);

  await db.doc('settings/board').update({ screensaverMinutes: 1 });
  await db.doc('photos/list').set({ photos: [] });
  await page.clock.fastForward('02:00');
  await expect(saver(page)).toHaveCount(0);

  // Control: the same setup with photos that work does show them.
  await db.doc('photos/list').set({ photos: PHOTOS });
  await page.clock.fastForward('00:02');
  await expect(saver(page)).toBeVisible();
});

test('Pause in Settings holds the screensaver off for 30 minutes, synced through the Sheet', async ({
  page,
}) => {
  await db.doc('settings/board').update({ screensaverMinutes: 2 });
  await openBoard(page);
  await page.getByRole('button', { name: 'Adult menu' }).click();
  for (const d of '2468') await page.getByRole('button', { name: d, exact: true }).click();
  await page.getByRole('button', { name: 'Settings' }).click();
  const before = Date.now();
  await page.getByRole('group', { name: 'Pause' }).getByRole('button', { name: '30 min' }).click();
  await expect(page.getByText(/^Paused until \d{1,2}:\d{2} [AP]M$/)).toBeVisible();
  await expect(page.getByText('Waiting to sync')).toBeVisible();
  // The board's write can land after its own UI shows it (latency compensation): wait for it.
  let until = NaN;
  await expect
    .poll(async () => {
      const q = await db
        .collection('settingsEdits')
        .where('key', '==', 'screensaver_paused_until')
        .get();
      until = Date.parse(q.docs[0]?.get('value') as string);
      return until;
    })
    .not.toBeNaN();
  expect(until - before).toBeGreaterThanOrEqual(30 * 60_000);
  expect(until - before).toBeLessThan(31 * 60_000);

  await page.clock.fastForward('29:00');
  await expect(saver(page)).toHaveCount(0);
  await page.clock.fastForward('01:30');
  await expect(saver(page).locator('.saver-page img').first()).toBeVisible();
});

test('the master switch turns it off; the overlay switch hides clock and weather', async ({
  page,
}) => {
  await db.doc('settings/board').update({
    screensaverMinutes: 2,
    screensaverEnabled: false,
  });
  await db.doc('weather/current').set({
    tempF: 41.6,
    code: 3,
    label: 'Cloudy',
    at: new Date().toISOString(),
  });
  await openBoard(page);
  await page.clock.fastForward('05:00');
  await expect(saver(page)).toHaveCount(0);

  await db.doc('settings/board').update({ screensaverEnabled: true });
  await page.clock.fastForward('02:05');
  await expect(saver(page).locator('.saver-weather')).toHaveText('42°');
  await page.mouse.click(10, 10);

  await db.doc('settings/board').update({ screensaverOverlay: false });
  await page.clock.fastForward('02:05');
  await expect(saver(page)).toBeVisible();
  await expect(saver(page).locator('.saver-time')).toHaveCount(0);
});

test('Shuffle shows every photo once a round, in random order, on across wakes', async ({
  page,
}) => {
  // All portrait, so each page is one photo.
  const photos = Array.from({ length: 6 }, (_, n) => ({
    id: `ph_${n}`,
    url: svg(`#00000${n}`, 300, 400),
  }));
  await db.doc('photos/list').set({ photos });
  await db.doc('settings/board').update({ screensaverMinutes: 1, screensaverShuffle: true });
  // A fixed Math.random: the last photo left is always the one drawn.
  await page.addInitScript(() => (Math.random = () => 0.999));
  await openBoard(page);
  await page.clock.fastForward('01:05');
  const shown = saver(page).locator('.saver-page.fade img');
  const seen: (string | null)[] = [];
  for (let n = 0; n < 6; n++) {
    if (n) await expect(shown).not.toHaveAttribute('src', seen[n - 1] ?? '');
    seen.push(await shown.getAttribute('src'));
    if (n === 2) {
      await page.mouse.click(10, 10); // a wake mid-round doesn't start it over
      await expect(saver(page)).toHaveCount(0);
      await page.clock.fastForward('01:05');
    } else await page.clock.fastForward('00:06');
  }
  expect(seen).toEqual([5, 4, 3, 2, 1, 0].map((n) => photos[n]?.url));
});
