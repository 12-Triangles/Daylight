// Kitchen timers from the top-bar clock (T-47) at 1440×2560 against the emulators. Board only,
// kept in localStorage; `page.clock` moves time so a 15-minute timer takes no real time.
import { expect, test, type Page } from '@playwright/test';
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
  await page.clock.install();
});

const strip = (page: Page) => page.getByRole('region', { name: 'Timers' });
const pin = async (page: Page) => {
  for (const d of '2468') await page.getByRole('button', { name: d, exact: true }).click();
};

/** Tap the clock, pick a preset, nudge it, label it, Start. */
async function startTimer(page: Page, preset: number, label = '', nudge = 0): Promise<void> {
  await page.getByRole('button', { name: /\. Timers$/ }).click();
  const sheet = page.getByRole('dialog', { name: 'New timer' });
  await sheet.getByRole('button', { name: `${preset} min`, exact: true }).click();
  for (let i = 0; i < nudge; i++)
    await sheet.getByRole('button', { name: 'One minute more' }).click();
  if (label) await sheet.getByRole('textbox', { name: 'Label' }).fill(label);
  await sheet.getByRole('button', { name: 'Start' }).click();
  await expect(page.locator('.timer-sheet')).toHaveCount(0); // gone, not just leaving
}

test('the clock opens the sheet; timers run under the top bar, pause, survive a reload @ui', async ({
  page,
}) => {
  await openPairedBoard(page);
  await page.getByRole('button', { name: /\. Timers$/ }).click();
  const sheet = page.getByRole('dialog', { name: 'New timer' });
  await expect(sheet.locator('.timer-minutes')).toHaveText('5 min'); // the default
  await sheet.getByRole('button', { name: '3 min', exact: true }).click();
  await sheet.getByRole('button', { name: 'One minute more' }).click();
  await expect(sheet.locator('.timer-minutes')).toHaveText('4 min');
  await expectGates(page, 'board');
  await sheet.getByRole('textbox', { name: 'Label' }).fill('Pasta');
  await sheet.getByRole('button', { name: 'Start' }).click();

  const pasta = strip(page).getByRole('timer', { name: /^Pasta, / });
  await expect(pasta).toHaveText(/^(4:00|3:5\d)$/);
  // It sits between the top bar and the screen, on every tab.
  await page.getByRole('link', { name: 'Calendar' }).click();
  await expect(pasta).toBeVisible();
  const [bar, timers, main] = await Promise.all(
    ['header.topbar', '.timers', 'main.board-main'].map(async (s) => {
      const box = await page.locator(s).boundingBox();
      if (!box) throw new Error(`no ${s}`);
      return box;
    }),
  );
  expect(timers.y).toBeGreaterThanOrEqual(bar.y + bar.height);
  expect(main.y).toBeGreaterThanOrEqual(timers.y + timers.height);

  await startTimer(page, 10, 'Eggs');
  await startTimer(page, 1);
  await expectGates(page, 'board');
  // Three is the most: the sheet says so and Start is off.
  await page.getByRole('button', { name: /\. Timers$/ }).click();
  await expect(page.getByRole('alert')).toHaveText(/Three timers are running/);
  await expect(page.getByRole('button', { name: 'Start' })).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(page.locator('.timer-sheet')).toHaveCount(0);

  await strip(page).getByRole('button', { name: 'Pause Pasta' }).click();
  await expect(strip(page).getByText('Pasta · Paused')).toBeVisible();
  const left = await pasta.textContent();
  await page.clock.fastForward('00:20'); // short of the 1-minute timer's end
  await expect(pasta).toHaveText(left ?? '');
  await strip(page).getByRole('button', { name: 'Cancel Timer' }).click();

  await page.reload();
  await expect(strip(page).getByRole('timer')).toHaveCount(2);
  await expect(pasta).toHaveText(left ?? '');
  await expect(strip(page).getByRole('timer', { name: /^Eggs, / })).toHaveText(/^\d:\d\d$/);

  await strip(page).getByRole('button', { name: 'Resume Pasta' }).click();
  await page.clock.fastForward('00:10');
  await expect(pasta).not.toHaveText(left ?? '');
  await strip(page).getByRole('button', { name: 'Cancel Pasta' }).click();
  await strip(page).getByRole('button', { name: 'Cancel Eggs' }).click();
  await expect(page.locator('.timers')).toBeHidden(); // empty: the screen moves back up
});

test('a running timer holds the screensaver; at zero it flashes until tapped', async ({ page }) => {
  await openPairedBoard(page);
  await startTimer(page, 15, 'Roast');
  await page.clock.fastForward('14:00'); // the seed's screensaver waits 10 idle minutes
  await expect(page.locator('.saver')).toHaveCount(0);

  await page.clock.fastForward('01:05');
  const done = strip(page).getByRole('button', { name: 'Roast is done. Tap to stop' });
  await expect(done).toBeVisible();
  await expect(page.locator('.timer.ringing')).toHaveCount(1);
  await page.clock.fastForward('05:00'); // still ringing, still no screensaver
  await expect(done).toBeVisible();
  await expect(page.locator('.saver')).toHaveCount(0);
  await done.click();
  await expect(page.locator('.timers')).toBeHidden();

  // With nothing running the screensaver comes back as usual.
  await page.clock.fastForward('10:05');
  await expect(page.locator('.saver')).toBeVisible();
});

test('a timer at zero takes down the test screensaver and shows in kid mode', async ({ page }) => {
  await openPairedBoard(page);
  await startTimer(page, 1, 'Tea', 1); // 2 minutes
  // Kid mode keeps its own timer: the running strip stays out of it.
  await page.getByRole('link', { name: 'Chores' }).click();
  await page.getByRole('button', { name: 'Kid mode for Mia' }).click();
  await pin(page);
  await expect(page).toHaveURL(/\/kid\/mem_mia$/);
  await expect(strip(page).getByRole('timer')).toHaveCount(0);
  await page.clock.fastForward('02:05');
  const done = strip(page).getByRole('button', { name: 'Tea is done. Tap to stop' });
  await expect(done).toBeVisible();
  await done.click();
  await expect(page.locator('.timers')).toBeHidden();

  // Settings' Test screensaver is up while a timer runs; the timer reaching zero ends it.
  await page.getByRole('button', { name: 'Exit kid mode' }).click();
  await pin(page);
  await startTimer(page, 1, 'Tea');
  await page.getByRole('button', { name: 'Adult menu' }).click();
  await pin(page);
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Test screensaver' }).click();
  await expect(page.locator('.saver')).toBeVisible();
  await page.clock.fastForward('01:05');
  await expect(page.locator('.saver')).toHaveCount(0);
  await expect(strip(page).getByRole('button', { name: 'Tea is done. Tap to stop' })).toBeVisible();
});
