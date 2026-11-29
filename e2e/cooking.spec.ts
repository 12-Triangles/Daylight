// Cooking view (T-48) at 1440×2560 against the emulators and the seed's demo week of meals.
// `page.clock` moves time so the seed's 10-minute screensaver needs no real waiting.
import { expect, test, type Page } from '@playwright/test';
import { zonedToUtc } from '@daylight/shared';
import { db, expectGates, openPairedBoard, seedEmulator } from './support.ts';

test.use({ viewport: { width: 1440, height: 2560 } });

test.beforeEach(async ({ page }) => {
  await seedEmulator();
  // No sleep window during the test, whatever the real time is.
  await db.doc('settings/board').update({
    sleepWindow: { start: '03:00', end: '03:01' },
  });
  await db.doc('photos/list').set({
    photos: [
      {
        id: 'ph_a',
        url: 'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%2230%22 height=%2240%22/%3E',
      },
    ],
  });
  // 10:00 today, home time: the tests fast-forward over an hour, and from a late-evening real
  // start that crossed midnight into a day whose dinner has no recipe (no Expand).
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(
    new Date(),
  );
  await page.clock.install({ time: zonedToUtc(`${today}T10:00:00`) });
});

const view = (page: Page) => page.locator('.cooking');
const saver = (page: Page) => page.locator('.saver');
const keep = (page: Page) => view(page).getByRole('switch', { name: 'Keep screen on' });

async function openCooking(page: Page): Promise<void> {
  await openPairedBoard(page);
  await page.getByRole('link', { name: 'Meals' }).click();
  await expect(
    page.locator('.recipe').getByRole('heading', { name: 'Black bean tacos' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Expand' }).click();
  await expect(
    view(page).getByRole('heading', { name: 'Black bean tacos', level: 1 }),
  ).toBeVisible();
}

test('Expand opens the recipe full screen; a tapped step marks your place @ui', async ({
  page,
}) => {
  await openCooking(page);
  await expect(page.locator('.topbar')).toBeHidden();
  await expect(page.locator('.board-main')).toBeHidden();
  await expect(keep(page)).toHaveAttribute('aria-checked', 'true');
  await expect(view(page).getByRole('heading', { name: 'Produce', level: 3 })).toBeVisible();

  const steps = view(page).locator('.cook-step');
  await expect(steps).toHaveCount(3);
  await steps.nth(1).click();
  await expect(steps.nth(1)).toHaveAttribute('aria-pressed', 'true');
  await expect(steps.nth(0)).toHaveClass(/past/);
  await expect(steps.nth(2)).not.toHaveClass(/past/);
  await expectGates(page, 'board');
  await expect(page.locator('.board')).toHaveJSProperty('scrollHeight', 2560);

  await steps.nth(1).click(); // again: the mark clears
  await expect(view(page).locator('.cook-step[aria-pressed="true"]')).toHaveCount(0);

  await view(page).getByRole('button', { name: 'Done' }).click();
  await expect(view(page)).toHaveCount(0);
  await expect(page.locator('.topbar')).toBeVisible();
  await expect(
    page.locator('.recipe').getByRole('heading', { name: 'Black bean tacos' }),
  ).toBeVisible();
});

test('timers started from the view show above it', async ({ page }) => {
  await openCooking(page);
  await view(page).getByRole('button', { name: 'Timer' }).click();
  const sheet = page.getByRole('dialog', { name: 'New timer' });
  await sheet.getByRole('button', { name: '10 min', exact: true }).click();
  await sheet.getByRole('button', { name: 'Start' }).click();
  const card = page.getByRole('region', { name: 'Timers' }).locator('.timer');
  await expect(card).toBeVisible();
  // The strip (not its card, which rises in) ends where the view starts; poll past the enters.
  const strip = page.getByRole('region', { name: 'Timers' });
  await expect
    .poll(async () => {
      const [a, b] = await Promise.all([strip.boundingBox(), view(page).boundingBox()]);
      return !!a && !!b && a.y + a.height <= b.y;
    })
    .toBe(true);
  await expect(view(page)).toBeVisible();
});

/** "HH:MM" in Chicago, `offsetMin` from now (wraps around midnight). */
test('in the sleep window, Keep screen on also holds off the night dim', async ({ page }) => {
  await openCooking(page); // the taps on the way in wake the board
  await db
    .doc('settings/board')
    .update({ sleepWindow: { start: '09:00', end: '11:00' }, idleReturnSeconds: 4 });
  const dim = page.locator('.night-dim');
  await page.clock.fastForward('00:30');
  await expect(dim).toHaveCount(0);
  await expect(view(page)).toBeVisible();

  await keep(page).click(); // off: the idle return dims as usual, the view stays
  await page.clock.fastForward('00:10');
  await expect(dim).toBeVisible();
  await expect(view(page)).toHaveCount(1);
});

test('Keep screen on holds the screensaver while open; off or closed, idle is normal', async ({
  page,
}) => {
  await openCooking(page);
  // Not a timed pause: an hour on, no screensaver and no idle return to Home.
  await page.clock.fastForward('01:00:00');
  await expect(saver(page)).toHaveCount(0);
  await expect(view(page)).toBeVisible();

  await keep(page).click();
  await expect(keep(page)).toHaveAttribute('aria-checked', 'false');
  await page.clock.fastForward('10:05');
  await expect(saver(page)).toBeVisible();
  await page.mouse.click(720, 1280); // wake: back in the Cooking view
  await expect(saver(page)).toHaveCount(0);
  await expect(view(page)).toBeVisible();

  // Closed: normal idle again (and Keep screen on starts on next time).
  await view(page).getByRole('button', { name: 'Done' }).click();
  await expect(view(page)).toHaveCount(0);
  await page.clock.fastForward('10:05');
  await expect(saver(page)).toBeVisible();
  await page.mouse.click(720, 1280);
  await page.getByRole('link', { name: 'Meals' }).click();
  await page.getByRole('button', { name: 'Expand' }).click();
  await expect(keep(page)).toHaveAttribute('aria-checked', 'true');
});
